use std::cell::{Cell, RefCell};

use setform_core::{format_seed_hex, migrate_scene_json, ChaCha8, SceneIr};
use setform_render::{
    build_backend_plan, CompositorConfig, GpuVertex, RegionMaterialParams,
    RenderBackendPreference, StudioEnvPreset, StudioRig, WgpuViewport,
};
use setform_type::{
    extrude_multiline_aligned, shape_multiline, validate_font_bytes, BevelConfig, BevelProfile,
    TextAlignment,
};
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

thread_local! {
    static VIEWPORT: RefCell<Option<WgpuViewport>> = const { RefCell::new(None) };
    static VIEWPORT_GEN: Cell<u64> = const { Cell::new(0) };
    static FONT_BYTES: RefCell<Option<Vec<u8>>> = const { RefCell::new(None) };
}

/// Return the default `SceneIr` serialized as JSON.
#[wasm_bindgen]
pub fn default_scene_json() -> String {
    serde_json::to_string(&SceneIr::default()).unwrap_or_else(|_| "{}".to_string())
}

/// Migrate a legacy `.anitxt.json` or `.setform.json` payload into a normalized `MigrationReport` JSON string.
#[wasm_bindgen]
pub fn migrate_legacy_json(input: &str) -> String {
    match migrate_scene_json(input) {
        Ok(report) => serde_json::to_string(&report).unwrap_or_else(|e| format!(r#"{{"error":"{}"}}"#, e)),
        Err(err) => format!(r#"{{"error":"{}"}}"#, err.replace('"', "'")),
    }
}

/// Evaluate a deterministic ChaCha8 sequence from a hex or decimal seed.
#[wasm_bindgen]
pub fn eval_seed_sequence(seed_u64: u64, count: usize) -> String {
    let mut rng = ChaCha8::from_seed(seed_u64);
    let n = count.min(64);
    let values: Vec<f32> = (0..n).map(|_| rng.next_f32()).collect();
    serde_json::json!({
        "seedHex": format_seed_hex(seed_u64),
        "values": values
    })
    .to_string()
}

/// Shape multi-line UTF-8 text using loaded font bytes when present.
#[wasm_bindgen]
pub fn shape_text_metrics(text: &str, font_size: f32, line_height: f32, tracking: f32) -> String {
    let layout = FONT_BYTES.with(|fb| {
        let guard = fb.borrow();
        shape_multiline(text, guard.as_deref(), font_size, line_height, tracking)
    });
    serde_json::to_string(&layout).unwrap_or_else(|_| "{}".to_string())
}

/// Return the default studio rig, compositor, and WebGPU/WebGL2 backend plan as JSON.
#[wasm_bindgen]
pub fn render_config_json() -> String {
    serde_json::json!({
        "backend": build_backend_plan(RenderBackendPreference::Auto),
        "rig": StudioRig::darkroom_default(),
        "compositor": CompositorConfig::default(),
    })
    .to_string()
}

fn load_font_bytes_inner(bytes: &[u8]) -> Result<u16, String> {
    let glyph_count = validate_font_bytes(bytes)?;
    FONT_BYTES.with(|fb| {
        *fb.borrow_mut() = Some(bytes.to_vec());
    });
    Ok(glyph_count)
}

/// Validate and store custom TTF/OTF font bytes for subsequent shaping and 3D extrusion (`E-32`).
/// Returns glyph count on success; rejects WOFF/WOFF2 and corrupt tables before mutating `FONT_BYTES`.
#[wasm_bindgen]
pub fn load_font_bytes(bytes: &[u8]) -> Result<u16, JsValue> {
    load_font_bytes_inner(bytes).map_err(|e| JsValue::from_str(&e))
}

/// Clear any mounted custom font bytes and restore procedural fallback geometry (`E-99`).
#[wasm_bindgen]
pub fn clear_font_bytes() {
    FONT_BYTES.with(|fb| {
        *fb.borrow_mut() = None;
    });
}

/// Explicitly release the active `wgpu` viewport, surface, and GPU buffers on unmount (`E-99`).
#[wasm_bindgen]
pub fn dispose_viewport() {
    VIEWPORT_GEN.with(|g| g.set(g.get().wrapping_add(1)));
    VIEWPORT.with(|slot| {
        slot.borrow_mut().take();
    });
}

/// Initialize the live `wgpu` viewport (WebGPU primary, true WebGL2 fallback) on an `HTMLCanvasElement`.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
pub async fn create_viewport(canvas: HtmlCanvasElement) -> Result<String, JsValue> {
    let my_gen = VIEWPORT_GEN.with(|g| {
        let next = g.get().wrapping_add(1);
        g.set(next);
        next
    });
    // Release any previous viewport before acquiring a new surface on the same canvas (`E-99`).
    VIEWPORT.with(|slot| {
        slot.borrow_mut().take();
    });
    let width = canvas.width().max(1);
    let height = canvas.height().max(1);

    // Probe WebGPU adapter *before* binding a canvas context.
    // On Linux Chrome/Firefox/Safari where `navigator.gpu` may exist without a usable adapter,
    // binding `canvas.getContext("webgpu")` first would lock the canvas and block WebGL2 fallback.
    let mut use_webgpu = false;
    let webgpu_inst = wgpu::Instance::new(&wgpu::InstanceDescriptor {
        backends: wgpu::Backends::BROWSER_WEBGPU,
        ..Default::default()
    });
    if let Some(probe_adapter) = webgpu_inst
        .request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: None,
            force_fallback_adapter: false,
        })
        .await
    {
        // Only lock the canvas to WebGPU when a real GPU adapter (or non-fallback) is available;
        // if WebGPU only exposes a CPU software adapter, prefer WebGL2.
        use_webgpu = probe_adapter.get_info().device_type != wgpu::DeviceType::Cpu;
    }

    let inst = if use_webgpu {
        webgpu_inst
    } else {
        wgpu::Instance::new(&wgpu::InstanceDescriptor {
            backends: wgpu::Backends::GL,
            ..Default::default()
        })
    };

    let surface = inst
        .create_surface(wgpu::SurfaceTarget::Canvas(canvas))
        .map_err(|e| JsValue::from_str(&format!("Surface creation failed: {e}")))?;

    let vp = WgpuViewport::create(inst, surface, width, height)
        .await
        .map_err(|e| JsValue::from_str(&e))?;

    // Guard against React StrictMode unmount/remount while adapter/device init was awaiting.
    if VIEWPORT_GEN.with(|g| g.get() != my_gen) {
        drop(vp);
        return Err(JsValue::from_str("Viewport initialization superseded or disposed"));
    }

    let backend = vp.backend_name.clone();
    VIEWPORT.with(|slot| {
        *slot.borrow_mut() = Some(vp);
    });
    Ok(backend)
}

#[cfg(not(target_arch = "wasm32"))]
#[wasm_bindgen]
pub async fn create_viewport(_canvas: HtmlCanvasElement) -> Result<String, JsValue> {
    Err(JsValue::from_str("Viewport creation is only available on wasm32"))
}

/// Rebuild and upload the extruded 3D text mesh into the active viewport.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn set_viewport_mesh(
    text: &str,
    font_size: f32,
    line_height: f32,
    tracking: f32,
    alignment: &str,
    depth: f32,
    bevel_size: f32,
    bevel_segments: u32,
    bevel_profile: &str,
) -> Result<usize, JsValue> {
    let mesh = FONT_BYTES.with(|fb| {
        let guard = fb.borrow();
        extrude_multiline_aligned(
            text,
            guard.as_deref(),
            font_size,
            line_height,
            tracking,
            TextAlignment::from_str_lossy(alignment),
            BevelConfig {
                depth: depth.clamp(0.02, 1.8),
                bevel_size: bevel_size.clamp(0.0, 0.25),
                bevel_segments: bevel_segments.clamp(1, 12),
                bevel_profile: BevelProfile::from_str_lossy(bevel_profile),
            },
        )
    });
    let verts: Vec<GpuVertex> = mesh
        .vertices
        .iter()
        .map(|v| GpuVertex {
            position: v.position,
            normal: v.normal,
            uv: v.uv,
            meta: v.meta,
        })
        .collect();
    let tri_count = mesh.indices.len() / 3;

    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.set_mesh(&verts, &mesh.indices);
        }
    });
    Ok(tri_count)
}

/// Update shader, material, lighting, and backdrop parameters on the active viewport.
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn set_viewport_params(
    effect_mode: u32,
    r: f32,
    g: f32,
    b: f32,
    metalness: f32,
    roughness: f32,
    exposure_ev: f32,
    seed_u64: u64,
    flow_speed: f32,
    chromatic_shift: f32,
    backdrop_mode: u32,
    rim_r: f32,
    rim_g: f32,
    rim_b: f32,
    rim_intensity: f32,
    turbulence: f32,
    viscosity: f32,
    fresnel_exp: f32,
    iridescence_shift: f32,
    key_angle_deg: f32,
    fill_ratio: f32,
) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.params.effect_mode = if effect_mode > 0 { 1.0 } else { 0.0 };
            vp.params.color = [r.clamp(0.0, 1.0), g.clamp(0.0, 1.0), b.clamp(0.0, 1.0)];
            vp.params.metalness = metalness.clamp(0.0, 1.0);
            vp.params.roughness = roughness.clamp(0.045, 1.0);
            vp.params.exposure_ev = exposure_ev;
            vp.params.seed_norm = ((seed_u64 & 0xffff) as f32) / 65535.0;
            vp.params.flow_speed = flow_speed.max(0.0);
            vp.params.chromatic_shift = chromatic_shift.clamp(0.0, 1.0);
            vp.params.backdrop_mode = backdrop_mode as f32;
            vp.params.rim_color = [rim_r.clamp(0.0, 1.0), rim_g.clamp(0.0, 1.0), rim_b.clamp(0.0, 1.0)];
            vp.params.rim_intensity = rim_intensity.clamp(0.0, 4.0);
            vp.params.turbulence = turbulence.clamp(0.0, 1.0);
            vp.params.viscosity = viscosity.clamp(0.0, 1.0);
            vp.params.fresnel_exp = fresnel_exp.clamp(0.6, 8.0);
            vp.params.iridescence_shift = iridescence_shift.clamp(0.0, 10.0);
            vp.params.key_angle_deg = key_angle_deg.clamp(-180.0, 180.0);
            vp.params.fill_ratio = fill_ratio.clamp(0.0, 2.0);
        }
    });
}

/// Configure per-region material overrides (`region`: `0 = cap`, `1 = bevel`, `2 = side`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn set_region_material(
    region: u32,
    enabled: bool,
    r: f32,
    g: f32,
    b: f32,
    metalness: f32,
    roughness: f32,
    emissive: f32,
) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            let mat = RegionMaterialParams {
                enabled,
                color: [r.clamp(0.0, 1.0), g.clamp(0.0, 1.0), b.clamp(0.0, 1.0)],
                metalness: metalness.clamp(0.0, 1.0),
                roughness: roughness.clamp(0.045, 1.0),
                emissive: emissive.clamp(0.0, 8.0),
            };
            match region {
                0 => vp.params.cap_material = mat,
                1 => vp.params.bevel_material = mat,
                2 => vp.params.side_material = mat,
                _ => {}
            }
        }
    });
}

/// Configure extended PBR material optics (`E-43`) and procedural studio IBL preset (`E-44`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn set_pbr_optics(
    clearcoat: f32,
    clearcoat_roughness: f32,
    anisotropy: f32,
    sheen: f32,
    env_intensity: f32,
    ior: f32,
    iridescence: f32,
    transmission: f32,
    env_preset: &str,
) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.params.clearcoat = clearcoat.clamp(0.0, 1.0);
            vp.params.clearcoat_roughness = clearcoat_roughness.clamp(0.03, 1.0);
            vp.params.anisotropy = anisotropy.clamp(0.0, 1.0);
            vp.params.sheen = sheen.clamp(0.0, 1.0);
            vp.params.env_intensity = env_intensity.clamp(0.0, 4.0);
            vp.params.ior = ior.clamp(1.0, 2.5);
            vp.params.iridescence = iridescence.clamp(0.0, 2.0);
            vp.params.transmission = transmission.clamp(0.0, 0.95);
            vp.set_env_preset(StudioEnvPreset::from_str_lossy(env_preset));
        }
    });
}

/// Update orbit camera spherical angles and distance independently (no snap on zoom).
#[wasm_bindgen]
pub fn set_orbit_camera(azimuth: f32, elevation: f32, distance: f32) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.camera.azimuth = azimuth;
            vp.camera.elevation = elevation.clamp(-1.396, 1.396);
            vp.camera.distance = distance.clamp(1.6, 18.0);
        }
    });
}

/// Update camera lens FOV (degrees) and pan target offset without disturbing orbit angles.
#[wasm_bindgen]
pub fn set_camera_lens_pan(fov_deg: f32, target_x: f32, target_y: f32) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.camera.fov_deg = fov_deg.clamp(20.0, 90.0);
            vp.camera.target_x = target_x.clamp(-6.0, 6.0);
            vp.camera.target_y = target_y.clamp(-4.0, 4.0);
        }
    });
}

/// Resize the active viewport surface and depth buffer.
#[wasm_bindgen]
pub fn resize_viewport(width: u32, height: u32) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.resize(width, height);
        }
    });
}

/// Configure HDR post-processing compositor parameters (`E-45`).
#[wasm_bindgen]
#[allow(clippy::too_many_arguments)]
pub fn set_compositor_params(
    bloom_enabled: bool,
    bloom_threshold: f32,
    bloom_intensity: f32,
    halation: f32,
    grain_strength: f32,
    vignette: f32,
    chromatic_aberration: f32,
) {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.params.bloom_enabled = bloom_enabled;
            vp.params.bloom_threshold = bloom_threshold.clamp(0.2, 4.0);
            vp.params.bloom_intensity = bloom_intensity.clamp(0.0, 2.0);
            vp.params.halation = halation.clamp(0.0, 1.0);
            vp.params.grain_strength = grain_strength.clamp(0.0, 0.35);
            vp.params.vignette = vignette.clamp(0.0, 1.0);
            vp.params.chromatic_aberration = chromatic_aberration.clamp(0.0, 1.0);
        }
    });
}

/// Return the maximum safe offscreen export dimension supported by the active GPU adapter.
#[wasm_bindgen]
pub fn max_export_dimension() -> u32 {
    VIEWPORT.with(|slot| {
        slot.borrow()
            .as_ref()
            .map(|vp| vp.max_export_dimension())
            .unwrap_or(2048)
    })
}

/// Render an offscreen high-resolution RGBA8 still (`E-03`) with optional true transparent alpha.
#[wasm_bindgen]
pub async fn export_frame_rgba(
    width: u32,
    height: u32,
    time_s: f32,
    transparent_bg: bool,
) -> Result<Vec<u8>, JsValue> {
    let maybe_vp = VIEWPORT.with(|slot| slot.borrow_mut().take());
    let Some(mut vp) = maybe_vp else {
        return Err(JsValue::from_str("Viewport is not initialized"));
    };

    let res = vp
        .export_frame_rgba(width, height, time_s, transparent_bg)
        .await;

    VIEWPORT.with(|slot| {
        *slot.borrow_mut() = Some(vp);
    });

    res.map_err(|e| JsValue::from_str(&e))
}

/// Render a single deterministic frame at `time_s`.
#[wasm_bindgen]
pub fn render_frame(time_s: f32) -> Result<(), JsValue> {
    VIEWPORT.with(|slot| {
        if let Some(vp) = slot.borrow_mut().as_mut() {
            vp.render_frame(time_s).map_err(|e| JsValue::from_str(&e))
        } else {
            Ok(())
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn load_font_bytes_inner_rejects_woff_without_mutating_state() {
        clear_font_bytes();
        let err = load_font_bytes_inner(b"wOF2\x00\x01\x00\x00\x00\x00\x00\x00\x00\x00").unwrap_err();
        assert!(err.contains("WOFF2"));
        FONT_BYTES.with(|fb| assert!(fb.borrow().is_none()));
    }

    #[test]
    fn dispose_viewport_and_clear_font_bytes_are_idempotent() {
        dispose_viewport();
        dispose_viewport();
        clear_font_bytes();
        clear_font_bytes();
        VIEWPORT.with(|slot| assert!(slot.borrow().is_none()));
        FONT_BYTES.with(|fb| assert!(fb.borrow().is_none()));
    }
}
