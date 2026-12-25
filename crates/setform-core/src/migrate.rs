use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

use crate::ir::{
    AspectRatio, BackdropPreset, BevelProfile, EchoRenderStyle, EffectKind, EnvPreset,
    MaterialSlotOverride, SceneIr, TextAlignment, VanishShape, SCHEMA_VERSION,
};
use crate::prng::parse_seed_hex;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationReport {
    pub scene: SceneIr,
    pub repairs: Vec<String>,
    pub warnings: Vec<String>,
    pub source_format: String,
}

fn normalize_font_slug(slug: &str, repairs: &mut Vec<String>) -> String {
    let trimmed = slug.trim();
    if trimmed.is_empty() {
        repairs.push("fontSlug missing or empty -> defaulted to inter-display-black".to_string());
        return "inter-display-black".to_string();
    }
    match trimmed.to_ascii_lowercase().as_str() {
        "droid" | "droid_sans" | "droid-sans" | "droidsans" => {
            repairs.push(format!("fontSlug alias '{trimmed}' -> mapped to droid-sans"));
            "droid-sans".to_string()
        }
        other => other.replace(['_', ' '], "-"),
    }
}

fn read_f32(obj: &Map<String, Value>, key: &str) -> Option<f32> {
    obj.get(key)
        .and_then(Value::as_f64)
        .map(|v| v as f32)
        .filter(|v| v.is_finite())
}

fn read_u32(obj: &Map<String, Value>, key: &str) -> Option<u32> {
    obj.get(key).and_then(Value::as_u64).map(|v| v as u32)
}

fn read_str<'a>(obj: &'a Map<String, Value>, key: &str) -> Option<&'a str> {
    obj.get(key).and_then(Value::as_str)
}

fn parse_backdrop(raw: &str) -> Option<BackdropPreset> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "void-black" | "void" => Some(BackdropPreset::VoidBlack),
        "darkroom" | "darkroom-slate" | "slate" => Some(BackdropPreset::DarkroomSlate),
        "matte-paper" | "warm-proof" | "warm" => Some(BackdropPreset::WarmProof),
        "studio-gray" | "studio-grid" | "grid" => Some(BackdropPreset::StudioGrid),
        "chroma-green" | "chroma" => Some(BackdropPreset::ChromaGreen),
        "checker" | "transparent" | "alpha" => Some(BackdropPreset::Transparent),
        _ => None,
    }
}

fn parse_aspect(raw: &str) -> Option<AspectRatio> {
    match raw.trim() {
        "16:9" => Some(AspectRatio::Landscape16x9),
        "4:5" => Some(AspectRatio::Portrait4x5),
        "1:1" => Some(AspectRatio::Square1x1),
        "9:16" => Some(AspectRatio::Vertical9x16),
        "21:9" => Some(AspectRatio::Ultrawide21x9),
        _ => None,
    }
}

fn parse_alignment(raw: &str) -> Option<TextAlignment> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "left" => Some(TextAlignment::Left),
        "center" => Some(TextAlignment::Center),
        "right" => Some(TextAlignment::Right),
        _ => None,
    }
}

fn parse_bevel_profile(raw: &str) -> Option<BevelProfile> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "sharp" => Some(BevelProfile::Sharp),
        "chamfer" => Some(BevelProfile::Chamfer),
        "round" => Some(BevelProfile::Round),
        "stepped" => Some(BevelProfile::Stepped),
        "cove" => Some(BevelProfile::Cove),
        "pillow" => Some(BevelProfile::Pillow),
        _ => None,
    }
}

fn parse_env_preset(raw: &str) -> Option<EnvPreset> {
    match raw.trim().to_ascii_lowercase().as_str() {
        "darkroom-stripboxes" => Some(EnvPreset::DarkroomStripboxes),
        "chrome-cyclorama" => Some(EnvPreset::ChromeCyclorama),
        "warm-editorial" => Some(EnvPreset::WarmEditorial),
        "neon-grid" => Some(EnvPreset::NeonGrid),
        _ => None,
    }
}

fn parse_slot_override(val: &Value) -> Option<MaterialSlotOverride> {
    let obj = val.as_object()?;
    let slot = MaterialSlotOverride {
        color: read_str(obj, "color").map(|s| s.to_string()),
        metalness: read_f32(obj, "metalness").map(|v| v.clamp(0.0, 1.0)),
        roughness: read_f32(obj, "roughness").map(|v| v.clamp(0.02, 1.0)),
        emissive: read_f32(obj, "emissive").map(|v| v.clamp(0.0, 8.0)),
    };
    if slot.color.is_none()
        && slot.metalness.is_none()
        && slot.roughness.is_none()
        && slot.emissive.is_none()
    {
        None
    } else {
        Some(slot)
    }
}

fn sanitize_scene(scene: &mut SceneIr) {
    scene.schema_version = SCHEMA_VERSION;
    if scene.r#type.text.trim().is_empty() {
        scene.r#type.text = "SET\nFORM".to_string();
    }
    scene.r#type.font_size = scene.r#type.font_size.clamp(28.0, 140.0);
    scene.r#type.line_height = scene.r#type.line_height.clamp(0.75, 1.6);
    scene.r#type.tracking = scene.r#type.tracking.clamp(-0.08, 0.3);

    scene.standard3d.extrusion_depth = scene.standard3d.extrusion_depth.clamp(0.0, 28.0);
    scene.standard3d.bevel_size = scene.standard3d.bevel_size.clamp(0.0, 0.25);
    scene.standard3d.bevel_segments = scene.standard3d.bevel_segments.clamp(1, 16);
    scene.standard3d.metalness = scene.standard3d.metalness.clamp(0.0, 1.0);
    scene.standard3d.roughness = scene.standard3d.roughness.clamp(0.02, 1.0);
    scene.standard3d.clearcoat = scene.standard3d.clearcoat.clamp(0.0, 1.0);
    scene.standard3d.clearcoat_roughness = scene.standard3d.clearcoat_roughness.clamp(0.02, 1.0);
    scene.standard3d.anisotropy = scene.standard3d.anisotropy.clamp(0.0, 1.0);
    scene.standard3d.sheen = scene.standard3d.sheen.clamp(0.0, 1.0);
    scene.standard3d.env_intensity = scene.standard3d.env_intensity.clamp(0.0, 4.0);

    scene.cyber_fluid3d.flow_speed = scene.cyber_fluid3d.flow_speed.clamp(0.0, 3.0);
    scene.cyber_fluid3d.turbulence = scene.cyber_fluid3d.turbulence.clamp(0.0, 1.0);
    scene.cyber_fluid3d.chromatic_shift = scene.cyber_fluid3d.chromatic_shift.clamp(0.0, 1.0);
    scene.cyber_fluid3d.viscosity = scene.cyber_fluid3d.viscosity.clamp(0.0, 1.0);
    scene.cyber_fluid3d.ior = scene.cyber_fluid3d.ior.clamp(1.0, 2.5);
    scene.cyber_fluid3d.iridescence = scene.cyber_fluid3d.iridescence.clamp(0.0, 2.0);
    scene.cyber_fluid3d.fresnel_exp = scene.cyber_fluid3d.fresnel_exp.clamp(0.6, 8.0);
    scene.cyber_fluid3d.iridescence_shift = scene.cyber_fluid3d.iridescence_shift.clamp(0.0, 10.0);
    scene.cyber_fluid3d.rim_boost = scene.cyber_fluid3d.rim_boost.clamp(0.0, 2.0);
    scene.cyber_fluid3d.bloom_strength = scene.cyber_fluid3d.bloom_strength.clamp(0.0, 1.0);

    scene.ripple_echo.speed = scene.ripple_echo.speed.clamp(0.0, 200.0);
    scene.ripple_echo.density = scene.ripple_echo.density.clamp(20.0, 140.0);
    scene.ripple_echo.wave = scene.ripple_echo.wave.clamp(0.0, 60.0);
    scene.ripple_echo.line_width = scene.ripple_echo.line_width.clamp(5.0, 70.0);
    scene.ripple_echo.anchor_y = scene.ripple_echo.anchor_y.clamp(0.1, 0.65);
    scene.ripple_echo.vanish_y = scene.ripple_echo.vanish_y.clamp(0.35, 0.98);
    scene.ripple_echo.convergence = scene.ripple_echo.convergence.clamp(0.6, 3.0);

    scene.liquid_melt.flow_substeps = scene.liquid_melt.flow_substeps.clamp(1, 6);
    scene.liquid_melt.prewarm_steps = scene.liquid_melt.prewarm_steps.clamp(0, 300);
    scene.liquid_melt.drop_reach = scene.liquid_melt.drop_reach.clamp(1.0, 10.0);
    scene.liquid_melt.surface_tension = scene.liquid_melt.surface_tension.clamp(0.0, 0.4);
    scene.liquid_melt.neck_break = scene.liquid_melt.neck_break.clamp(0.0, 0.08);
    scene.liquid_melt.dissolve = scene.liquid_melt.dissolve.clamp(0.0, 1.0);
    scene.liquid_melt.glow = scene.liquid_melt.glow.clamp(0.0, 1.0);
    scene.liquid_melt.fatness = scene.liquid_melt.fatness.clamp(0.0, 0.8);
    scene.liquid_melt.film_grain = scene.liquid_melt.film_grain.clamp(0.0, 0.25);
    scene.liquid_melt.rot_x = scene.liquid_melt.rot_x.clamp(-1.5, 0.6);
    scene.liquid_melt.rot_y = scene.liquid_melt.rot_y.clamp(-1.2, 1.2);
    scene.liquid_melt.rot_z = scene.liquid_melt.rot_z.clamp(-1.2, 1.2);
    scene.liquid_melt.fov = scene.liquid_melt.fov.clamp(22.0, 80.0);

    scene.stage.exposure_ev = scene.stage.exposure_ev.clamp(-2.0, 2.0);
    scene.stage.rim_intensity = scene.stage.rim_intensity.clamp(0.0, 4.0);
    scene.stage.key_angle_deg = scene.stage.key_angle_deg.clamp(-180.0, 180.0);
    scene.stage.fill_ratio = scene.stage.fill_ratio.clamp(0.0, 2.0);
    scene.stage.bloom_threshold = scene.stage.bloom_threshold.clamp(0.2, 4.0);
    scene.stage.bloom_intensity = scene.stage.bloom_intensity.clamp(0.0, 2.0);
    scene.stage.halation = scene.stage.halation.clamp(0.0, 1.0);
    scene.stage.grain_strength = scene.stage.grain_strength.clamp(0.0, 0.35);
    scene.stage.vignette = scene.stage.vignette.clamp(0.0, 1.0);
    scene.stage.chromatic_aberration = scene.stage.chromatic_aberration.clamp(0.0, 1.0);
    scene.stage.tilt_x = scene.stage.tilt_x.clamp(-30.0, 30.0);
    scene.stage.tilt_y = scene.stage.tilt_y.clamp(-40.0, 40.0);
    scene.stage.duration_sec = scene.stage.duration_sec.clamp(0.5, 60.0);
    scene.stage.fps = scene.stage.fps.clamp(12, 120);

    scene.stage.camera.elevation = scene.stage.camera.elevation.clamp(-1.396, 1.396);
    scene.stage.camera.distance = scene.stage.camera.distance.clamp(1.6, 18.0);
    scene.stage.camera.fov_deg = scene.stage.camera.fov_deg.clamp(20.0, 90.0);
    scene.stage.camera.target_x = scene.stage.camera.target_x.clamp(-6.0, 6.0);
    scene.stage.camera.target_y = scene.stage.camera.target_y.clamp(-4.0, 4.0);
}

fn apply_standard3d_map(scene: &mut SceneIr, obj: &Map<String, Value>) {
    if let Some(v) = read_f32(obj, "extrusionDepth") {
        scene.standard3d.extrusion_depth = v;
    } else if let Some(v) = read_f32(obj, "depth") {
        // Legacy Rust v1 stored normalized depth (~0.02..2.5); scale to UI extrusion units (0..28)
        scene.standard3d.extrusion_depth = if v <= 2.5 { v * 36.0 } else { v };
    }
    if let Some(v) = read_f32(obj, "bevelSize") {
        scene.standard3d.bevel_size = v;
    }
    if let Some(v) = read_u32(obj, "bevelSegments") {
        scene.standard3d.bevel_segments = v;
    }
    if let Some(p) = read_str(obj, "bevelProfile").and_then(parse_bevel_profile) {
        scene.standard3d.bevel_profile = p;
    }
    if let Some(v) = read_f32(obj, "metalness") {
        scene.standard3d.metalness = v;
    }
    if let Some(v) = read_f32(obj, "roughness") {
        scene.standard3d.roughness = v;
    }
    if let Some(v) = read_f32(obj, "clearcoat") {
        scene.standard3d.clearcoat = v;
    }
    if let Some(v) = read_f32(obj, "clearcoatRoughness") {
        scene.standard3d.clearcoat_roughness = v;
    }
    if let Some(v) = read_f32(obj, "anisotropy") {
        scene.standard3d.anisotropy = v;
    }
    if let Some(v) = read_f32(obj, "sheen") {
        scene.standard3d.sheen = v;
    }
    if let Some(v) = read_f32(obj, "envIntensity") {
        scene.standard3d.env_intensity = v;
    }
    if let Some(c) = read_str(obj, "color") {
        scene.standard3d.color = c.to_string();
    }
    if let Some(v) = obj.get("capOverride") {
        scene.standard3d.cap_override = parse_slot_override(v);
    }
    if let Some(v) = obj.get("bevelOverride") {
        scene.standard3d.bevel_override = parse_slot_override(v);
    }
    if let Some(v) = obj.get("sideOverride") {
        scene.standard3d.side_override = parse_slot_override(v);
    }
}

fn apply_cyber_fluid_map(scene: &mut SceneIr, obj: &Map<String, Value>) {
    if let Some(v) = read_f32(obj, "flowSpeed") {
        scene.cyber_fluid3d.flow_speed = v;
    }
    if let Some(v) = read_f32(obj, "turbulence").or_else(|| read_f32(obj, "distortion")) {
        scene.cyber_fluid3d.turbulence = v;
    }
    if let Some(v) = read_f32(obj, "chromaticShift") {
        scene.cyber_fluid3d.chromatic_shift = v;
    }
    if let Some(v) = read_f32(obj, "viscosity") {
        scene.cyber_fluid3d.viscosity = v;
    }
    if let Some(v) = read_f32(obj, "ior") {
        scene.cyber_fluid3d.ior = v;
    }
    if let Some(v) = read_f32(obj, "iridescence") {
        scene.cyber_fluid3d.iridescence = v;
    }
    if let Some(v) = read_f32(obj, "fresnelExp") {
        scene.cyber_fluid3d.fresnel_exp = v;
    }
    if let Some(v) = read_f32(obj, "iridescenceShift") {
        scene.cyber_fluid3d.iridescence_shift = v;
    }
    if let Some(v) = read_f32(obj, "rimBoost") {
        scene.cyber_fluid3d.rim_boost = v;
    }
    if let Some(v) = read_f32(obj, "bloomStrength") {
        scene.cyber_fluid3d.bloom_strength = v;
    }
    if let Some(c) = read_str(obj, "accentColor") {
        scene.cyber_fluid3d.accent_color = c.to_string();
    }
}

fn apply_ripple_echo_map(scene: &mut SceneIr, obj: &Map<String, Value>) {
    if let Some(p) = read_str(obj, "palette") {
        scene.ripple_echo.palette = p.to_string();
    }
    if let Some(arr) = obj.get("colors").and_then(Value::as_array) {
        if arr.len() == 4 {
            let parsed: Vec<String> = arr
                .iter()
                .filter_map(Value::as_str)
                .map(|s| s.to_string())
                .collect();
            if parsed.len() == 4 {
                scene.ripple_echo.colors = [
                    parsed[0].clone(),
                    parsed[1].clone(),
                    parsed[2].clone(),
                    parsed[3].clone(),
                ];
            }
        }
    }
    if let Some(v) = read_f32(obj, "speed") {
        scene.ripple_echo.speed = v;
    }
    if let Some(v) = read_f32(obj, "density") {
        scene.ripple_echo.density = v;
    }
    if let Some(v) = read_f32(obj, "wave") {
        scene.ripple_echo.wave = v;
    }
    if let Some(v) = read_f32(obj, "lineWidth") {
        scene.ripple_echo.line_width = v;
    }
    if let Some(s) = read_str(obj, "vanishShape") {
        scene.ripple_echo.vanish_shape = match s.trim().to_ascii_lowercase().as_str() {
            "point" => VanishShape::Point,
            _ => VanishShape::Line,
        };
    }
    if let Some(s) = read_str(obj, "renderStyle") {
        scene.ripple_echo.render_style = match s.trim().to_ascii_lowercase().as_str() {
            "wire" => EchoRenderStyle::Wire,
            "tunnel" => EchoRenderStyle::Tunnel,
            "blueprint" => EchoRenderStyle::Blueprint,
            _ => EchoRenderStyle::Stack,
        };
    }
    if let Some(c) = read_str(obj, "capColor") {
        scene.ripple_echo.cap_color = c.to_string();
    }
    if let Some(v) = read_f32(obj, "anchorY") {
        scene.ripple_echo.anchor_y = v;
    }
    if let Some(v) = read_f32(obj, "vanishY") {
        scene.ripple_echo.vanish_y = v;
    }
    if let Some(v) = read_f32(obj, "convergence") {
        scene.ripple_echo.convergence = v;
    }
}

fn apply_liquid_melt_map(scene: &mut SceneIr, obj: &Map<String, Value>) {
    if let Some(v) = read_u32(obj, "flowSubsteps") {
        scene.liquid_melt.flow_substeps = v;
    }
    if let Some(v) = read_u32(obj, "prewarmSteps") {
        scene.liquid_melt.prewarm_steps = v;
    }
    if let Some(v) = read_f32(obj, "dropReach") {
        scene.liquid_melt.drop_reach = v;
    }
    if let Some(v) = read_f32(obj, "surfaceTension") {
        scene.liquid_melt.surface_tension = v;
    }
    if let Some(v) = read_f32(obj, "neckBreak") {
        scene.liquid_melt.neck_break = v;
    }
    if let Some(v) = read_f32(obj, "dissolve") {
        scene.liquid_melt.dissolve = v;
    }
    if let Some(v) = read_f32(obj, "glow") {
        scene.liquid_melt.glow = v;
    }
    if let Some(v) = read_f32(obj, "fatness") {
        scene.liquid_melt.fatness = v;
    }
    if let Some(v) = read_f32(obj, "filmGrain") {
        scene.liquid_melt.film_grain = v;
    }
    if let Some(c) = read_str(obj, "baseColor") {
        scene.liquid_melt.base_color = c.to_string();
    }
    if let Some(c) = read_str(obj, "midColor") {
        scene.liquid_melt.mid_color = c.to_string();
    }
    if let Some(c) = read_str(obj, "hotColor") {
        scene.liquid_melt.hot_color = c.to_string();
    }
    if let Some(v) = read_f32(obj, "rotX") {
        scene.liquid_melt.rot_x = v;
    }
    if let Some(v) = read_f32(obj, "rotY") {
        scene.liquid_melt.rot_y = v;
    }
    if let Some(v) = read_f32(obj, "rotZ") {
        scene.liquid_melt.rot_z = v;
    }
    if let Some(v) = read_f32(obj, "fov") {
        scene.liquid_melt.fov = v;
    }
}

/// Forgivingly migrates `.setform.json` (v1 or v2) or legacy `.anitxt.json` into canonical `SceneIr` v2.
pub fn migrate_scene_json(raw: &str) -> Result<MigrationReport, String> {
    let parsed: Value =
        serde_json::from_str(raw).map_err(|err| format!("Invalid JSON payload: {err}"))?;
    let Some(root) = parsed.as_object() else {
        return Err("Expected top-level JSON object".to_string());
    };

    // Fast path for canonical v2 setform.json
    if root.get("schemaVersion").and_then(Value::as_u64) == Some(SCHEMA_VERSION as u64) {
        if let Ok(mut scene) = serde_json::from_value::<SceneIr>(parsed.clone()) {
            sanitize_scene(&mut scene);
            return Ok(MigrationReport {
                scene,
                repairs: Vec::new(),
                warnings: Vec::new(),
                source_format: "setform.json".to_string(),
            });
        }
    }

    let mut scene = SceneIr::default();
    let mut repairs = Vec::new();
    let mut warnings = Vec::new();
    let is_setform = root.contains_key("schemaVersion");
    let source_format = if is_setform {
        "setform.json".to_string()
    } else {
        "anitxt.json".to_string()
    };

    if let Some(v) = root.get("schemaVersion").and_then(Value::as_u64) {
        if v < SCHEMA_VERSION as u64 {
            repairs.push(format!("schemaVersion {v} -> upgraded to {SCHEMA_VERSION}"));
        }
    }

    if let Some(preset_id) = read_str(root, "presetId") {
        if !preset_id.trim().is_empty() {
            scene.preset_id = Some(preset_id.trim().to_string());
        }
    }

    // Type block (supports nested `type` or legacy top-level `text`/`font`/`fontSlug`)
    let type_obj = root.get("type").and_then(Value::as_object);
    if let Some(text) = type_obj
        .and_then(|t| read_str(t, "text"))
        .or_else(|| read_str(root, "text"))
    {
        if text.trim().is_empty() {
            repairs.push("text was empty -> kept default 'SET\\nFORM'".to_string());
        } else {
            scene.r#type.text = text.to_string();
        }
    } else {
        repairs.push("text missing -> defaulted to 'SET\\nFORM'".to_string());
    }

    if let Some(slug) = type_obj
        .and_then(|t| read_str(t, "fontSlug"))
        .or_else(|| read_str(root, "fontSlug"))
        .or_else(|| read_str(root, "font"))
    {
        scene.r#type.font_slug = normalize_font_slug(slug, &mut repairs);
    } else {
        repairs.push("fontSlug missing -> defaulted to inter-display-black".to_string());
    }

    if let Some(t) = type_obj {
        if let Some(fs) = read_f32(t, "fontSize") {
            scene.r#type.font_size = fs;
        } else if let Some(s) = read_f32(t, "size") {
            scene.r#type.font_size = if s <= 4.0 { s * 96.0 } else { s };
        }
        if let Some(lh) = read_f32(t, "lineHeight") {
            scene.r#type.line_height = lh;
        }
        if let Some(tr) = read_f32(t, "tracking") {
            scene.r#type.tracking = tr;
        }
        if let Some(al) = read_str(t, "alignment").and_then(parse_alignment) {
            scene.r#type.alignment = al;
        }
    }

    // Seed (u64 or hex string)
    if let Some(seed_val) = root.get("seed") {
        if let Some(num) = seed_val.as_u64() {
            scene.seed = num;
        } else if let Some(s) = seed_val.as_str() {
            if let Some(parsed_seed) = parse_seed_hex(s) {
                scene.seed = parsed_seed;
            } else {
                repairs.push(format!("seed '{s}' invalid -> defaulted to 0x{:08X}", scene.seed));
            }
        } else {
            repairs.push(format!("seed type invalid -> defaulted to 0x{:08X}", scene.seed));
        }
    } else {
        repairs.push(format!("seed missing -> defaulted to 0x{:08X}", scene.seed));
    }

    // Effect & preset aliases
    if let Some(effect_raw) = read_str(root, "effect").or_else(|| read_str(root, "preset")) {
        match effect_raw.trim().to_ascii_lowercase().as_str() {
            "standard-3d" | "standard" | "standard3d" => scene.effect = EffectKind::Standard3d,
            "cyber-fluid-3d" | "cyber-fluid" | "cyberfluid" => scene.effect = EffectKind::CyberFluid3d,
            "ripple-echo" | "rippleecho" | "echo" => scene.effect = EffectKind::RippleEcho,
            "liquid-melt" | "liquidmelt" | "melt" => scene.effect = EffectKind::LiquidMelt,
            "liquid-metal-chrome" | "chrome" => {
                scene.effect = EffectKind::Standard3d;
                scene.standard3d.metalness = 1.0;
                scene.standard3d.roughness = 0.08;
                repairs.push(format!(
                    "legacy preset '{effect_raw}' -> mapped to standard-3d with chrome defaults"
                ));
            }
            other => {
                warnings.push(format!("Unknown effect '{other}', defaulted to standard-3d"));
                repairs.push(format!("unknown effect '{other}' -> defaulted to standard-3d"));
                scene.effect = EffectKind::Standard3d;
            }
        }
    } else {
        repairs.push("effect missing -> defaulted to standard-3d".to_string());
    }

    // Engine parameter blocks: support v1 TS keys (`standard3d`, `cyberFluid3d`, `rippleEcho`, `liquidMelt`)
    // AND legacy v1 Rust/anitxt `effectParams`
    let mut had_params = false;
    if let Some(std_obj) = root.get("standard3d").and_then(Value::as_object) {
        apply_standard3d_map(&mut scene, std_obj);
        had_params = true;
    }
    if let Some(cyb_obj) = root.get("cyberFluid3d").and_then(Value::as_object) {
        apply_cyber_fluid_map(&mut scene, cyb_obj);
        had_params = true;
    }
    if let Some(rip_obj) = root.get("rippleEcho").and_then(Value::as_object) {
        apply_ripple_echo_map(&mut scene, rip_obj);
        had_params = true;
    }
    if let Some(melt_obj) = root.get("liquidMelt").and_then(Value::as_object) {
        apply_liquid_melt_map(&mut scene, melt_obj);
        had_params = true;
    }

    if let Some(params) = root.get("effectParams").and_then(Value::as_object) {
        had_params = true;
        let has_nested = params.get("standard").is_some() || params.get("cyberFluid").is_some();
        let std_obj = params
            .get("standard")
            .and_then(Value::as_object)
            .unwrap_or(params);
        apply_standard3d_map(&mut scene, std_obj);
        if !has_nested {
            // Flat legacy effectParams might also carry cyberFluid keys
            apply_cyber_fluid_map(&mut scene, params);
            repairs.push(
                "effectParams used flat legacy shape -> merged missing fields from defaults"
                    .to_string(),
            );
        }
        if let Some(cf_obj) = params.get("cyberFluid").and_then(Value::as_object) {
            apply_cyber_fluid_map(&mut scene, cf_obj);
        }
    }

    if !had_params {
        repairs.push("effectParams missing -> populated schema defaults".to_string());
    }

    // Top-level legacy timing fields (`durationS`, `fps`)
    if let Some(d) = read_f32(root, "durationS") {
        scene.stage.duration_sec = d;
    }
    if let Some(fps) = read_u32(root, "fps") {
        scene.stage.fps = fps;
    }

    // Stage block
    if let Some(stage) = root.get("stage").and_then(Value::as_object) {
        if let Some(b) = read_str(stage, "backdrop").and_then(parse_backdrop) {
            scene.stage.backdrop = b;
        }
        if let Some(a) = read_str(stage, "aspectRatio")
            .or_else(|| read_str(stage, "aspect"))
            .and_then(parse_aspect)
        {
            scene.stage.aspect_ratio = a;
        }
        if let Some(show) = stage.get("showCropMarks").and_then(Value::as_bool) {
            scene.stage.show_crop_marks = show;
        }
        if let Some(ev) = read_f32(stage, "exposureEv") {
            scene.stage.exposure_ev = ev;
        }
        if let Some(c) = read_str(stage, "rimColor") {
            scene.stage.rim_color = c.to_string();
        }
        if let Some(v) = read_f32(stage, "rimIntensity") {
            scene.stage.rim_intensity = v;
        }
        if let Some(v) = read_f32(stage, "keyAngleDeg").or_else(|| read_f32(stage, "softboxAngleDeg")) {
            scene.stage.key_angle_deg = v;
        }
        if let Some(v) = read_f32(stage, "fillRatio") {
            scene.stage.fill_ratio = v;
        }
        if let Some(ep) = read_str(stage, "envPreset").and_then(parse_env_preset) {
            scene.stage.env_preset = ep;
        }
        if let Some(b) = stage.get("bloomEnabled").and_then(Value::as_bool) {
            scene.stage.bloom_enabled = b;
        }
        if let Some(v) = read_f32(stage, "bloomThreshold") {
            scene.stage.bloom_threshold = v;
        }
        if let Some(v) = read_f32(stage, "bloomIntensity") {
            scene.stage.bloom_intensity = v;
        }
        if let Some(v) = read_f32(stage, "halation") {
            scene.stage.halation = v;
        }
        if let Some(v) = read_f32(stage, "grainStrength") {
            scene.stage.grain_strength = v;
        }
        if let Some(v) = read_f32(stage, "vignette") {
            scene.stage.vignette = v;
        }
        if let Some(v) = read_f32(stage, "chromaticAberration") {
            scene.stage.chromatic_aberration = v;
        }
        if let Some(v) = read_f32(stage, "tiltX") {
            scene.stage.tilt_x = v;
        }
        if let Some(v) = read_f32(stage, "tiltY") {
            scene.stage.tilt_y = v;
        }
        if let Some(v) = read_f32(stage, "durationSec") {
            scene.stage.duration_sec = v;
        }
        if let Some(v) = read_u32(stage, "fps") {
            scene.stage.fps = v;
        }
        if let Some(cam) = stage.get("camera").and_then(Value::as_object) {
            if let Some(v) = read_f32(cam, "azimuth") {
                scene.stage.camera.azimuth = v;
            }
            if let Some(v) = read_f32(cam, "elevation") {
                scene.stage.camera.elevation = v;
            }
            if let Some(v) = read_f32(cam, "distance") {
                scene.stage.camera.distance = v;
            }
            if let Some(v) = read_f32(cam, "fovDeg") {
                scene.stage.camera.fov_deg = v;
            }
            if let Some(v) = read_f32(cam, "targetX") {
                scene.stage.camera.target_x = v;
            }
            if let Some(v) = read_f32(cam, "targetY") {
                scene.stage.camera.target_y = v;
            }
        }
    }

    sanitize_scene(&mut scene);

    Ok(MigrationReport {
        scene,
        repairs,
        warnings,
        source_format,
    })
}

/// Backward-compatible alias for `migrate_scene_json`.
pub fn migrate_anitxt_json(raw: &str) -> Result<MigrationReport, String> {
    migrate_scene_json(raw)
}
