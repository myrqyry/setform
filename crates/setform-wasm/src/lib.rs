use std::cell::RefCell;

use setform_core::{format_seed_hex, migrate_anitxt_json, ChaCha8, SceneIr};
use setform_render::{build_backend_plan, CompositorConfig, GpuVertex, RenderBackendPreference, StudioRig, WgpuViewport};
use setform_type::{extrude_multiline, shape_multiline, BevelConfig};
use wasm_bindgen::prelude::*;
use web_sys::HtmlCanvasElement;

thread_local! {
    static VIEWPORT: RefCell<Option<WgpuViewport>> = const { RefCell::new(None) };
    static FONT_BYTES: RefCell<Option<Vec<u8>>> = const { RefCell::new(None) };
}

/// Return the default `SceneIr` serialized as JSON.
#[wasm_bindgen]
pub fn default_scene_json() -> String {
    serde_json::to_string(&SceneIr::default()).unwrap_or_else(|_| "{}".to_string())
}

/// Migrate a legacy `.anitxt.json` payload into a normalized `MigrationReport` JSON string.
#[wasm_bindgen]
pub fn migrate_legacy_json(input: &str) -> String {
    match migrate_anitxt_json(input) {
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

/// Store custom TTF/OTF font bytes for subsequent shaping and 3D extrusion.
#[wasm_bindgen]
pub fn load_font_bytes(bytes: &[u8]) -> Result<(), JsValue> {
    if bytes.len() < 12 {
        return Err(JsValue::from_str("Font buffer is too small"));
    }
    FONT_BYTES.with(|fb| {
        *fb.borrow_mut() = Some(bytes.to_vec());
    });
    Ok(())
}

/// Initialize the live `wgpu` viewport (WebGPU primary, WebGL2 fallback) on an `HTMLCanvasElement`.
#[cfg(target_arch = "wasm32")]
#[wasm_bindgen]
pub async fn create_viewport(canvas: HtmlCanvasElement) -> Result<String, JsValue> {
    let width = canvas.width().max(1);
    let height = canvas.height().max(1);
    let instance = setform_render::wgpu_backends(RenderBackendPreference::Auto);
    let inst = wgpu::Instance::new(&wgpu::InstanceDescriptor {
        backends: instance,
        ..Default::default()
    });
    let surface = inst
        .create_surface(wgpu::SurfaceTarget::Canvas(canvas))
        .map_err(|e| JsValue::from_str(&format!("Surface creation failed: {e}")))?;

    let vp = WgpuViewport::create(inst, surface, width, height)
        .await
        .map_err(|e| JsValue::from_str(&e))?;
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
pub fn set_viewport_mesh(
    text: &str,
    font_size: f32,
    line_height: f32,
    tracking: f32,
    depth: f32,
    bevel_size: f32,
) -> Result<usize, JsValue> {
    let mesh = FONT_BYTES.with(|fb| {
        let guard = fb.borrow();
        extrude_multiline(
            text,
            guard.as_deref(),
            font_size,
            line_height,
            tracking,
            BevelConfig {
                depth: depth.clamp(0.02, 1.8),
                bevel_size: bevel_size.clamp(0.0, 0.25),
                bevel_segments: 4,
            },
        )
    });
    let verts: Vec<GpuVertex> = mesh
        .vertices
        .iter()
        .map(|v| GpuVertex { position: v.position, normal: v.normal })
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
            vp.params.roughness = roughness.clamp(0.05, 1.0);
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
