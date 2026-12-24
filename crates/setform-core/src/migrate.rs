use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::ir::{AspectRatio, BackdropPreset, EffectKind, SceneIr};
use crate::prng::parse_seed_hex;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MigrationReport {
    pub scene: SceneIr,
    pub repairs: Vec<String>,
    pub source_format: String,
}

fn normalize_font_slug(slug: &str, repairs: &mut Vec<String>) -> String {
    let trimmed = slug.trim();
    if trimmed.is_empty() {
        repairs.push("fontSlug missing or empty -> defaulted to ibm-plex-sans".to_string());
        return "ibm-plex-sans".to_string();
    }
    match trimmed.to_ascii_lowercase().as_str() {
        "droid" | "droid_sans" | "droid-sans" | "droidsans" => {
            repairs.push(format!("fontSlug alias '{trimmed}' -> mapped to droid-sans"));
            "droid-sans".to_string()
        }
        other => other.replace(['_', ' '], "-"),
    }
}

fn read_f32(obj: &serde_json::Map<String, Value>, key: &str) -> Option<f32> {
    obj.get(key)
        .and_then(|v| v.as_f64())
        .map(|v| v as f32)
        .filter(|v| v.is_finite())
}

/// Forgivingly migrates legacy `.anitxt.json` (or partial `.setform.json`) into a valid `SceneIr`.
pub fn migrate_anitxt_json(raw: &str) -> Result<MigrationReport, String> {
    let parsed: Value = serde_json::from_str(raw)
        .map_err(|err| format!("Invalid JSON payload: {err}"))?;
    let Some(root) = parsed.as_object() else {
        return Err("Expected top-level JSON object".to_string());
    };

    let mut scene = SceneIr::default();
    let mut repairs = Vec::new();
    let source_format = if root.contains_key("schemaVersion") {
        "setform.json".to_string()
    } else {
        "anitxt.json".to_string()
    };

    // Text
    if let Some(text) = root
        .get("text")
        .or_else(|| root.get("type").and_then(|t| t.get("text")))
        .and_then(Value::as_str)
    {
        if text.trim().is_empty() {
            repairs.push("text was empty -> kept default 'SETFORM\\nNO. 01'".to_string());
        } else {
            scene.r#type.text = text.to_string();
        }
    } else {
        repairs.push("text missing -> defaulted to 'SETFORM\\nNO. 01'".to_string());
    }

    // Font slug with droid/droid_sans alias support
    if let Some(slug) = root
        .get("fontSlug")
        .or_else(|| root.get("font"))
        .or_else(|| root.get("type").and_then(|t| t.get("fontSlug")))
        .and_then(Value::as_str)
    {
        scene.r#type.font_slug = normalize_font_slug(slug, &mut repairs);
    } else {
        repairs.push("fontSlug missing -> defaulted to ibm-plex-sans".to_string());
    }

    // Seed (number or hex string)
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

    // Effect & preset aliases (including liquid-metal-chrome)
    if let Some(effect_raw) = root.get("effect").or_else(|| root.get("preset")).and_then(Value::as_str) {
        match effect_raw.trim().to_ascii_lowercase().as_str() {
            "standard-3d" | "standard" | "standard3d" => scene.effect = EffectKind::Standard3d,
            "cyber-fluid-3d" | "cyber-fluid" | "cyberfluid" => scene.effect = EffectKind::CyberFluid3d,
            "liquid-metal-chrome" | "chrome" => {
                scene.effect = EffectKind::Standard3d;
                scene.effect_params.standard.metalness = 1.0;
                scene.effect_params.standard.roughness = 0.08;
                repairs.push(format!(
                    "legacy preset '{effect_raw}' -> mapped to standard-3d with chrome defaults"
                ));
            }
            other => {
                repairs.push(format!("unknown effect '{other}' -> defaulted to standard-3d"));
                scene.effect = EffectKind::Standard3d;
            }
        }
    } else {
        repairs.push("effect missing -> defaulted to standard-3d".to_string());
    }

    // Partial effectParams repair (supports both flat legacy object and nested standard/cyberFluid)
    if let Some(params) = root.get("effectParams").and_then(Value::as_object) {
        let std_obj = params.get("standard").and_then(Value::as_object).unwrap_or(params);
        if let Some(v) = read_f32(std_obj, "depth") {
            scene.effect_params.standard.depth = v.clamp(0.02, 2.5);
        }
        if let Some(v) = read_f32(std_obj, "bevelSize") {
            scene.effect_params.standard.bevel_size = v.clamp(0.0, 0.4);
        }
        if let Some(v) = std_obj.get("bevelSegments").and_then(Value::as_u64) {
            scene.effect_params.standard.bevel_segments = (v as u32).clamp(1, 16);
        }
        if let Some(v) = read_f32(std_obj, "metalness") {
            scene.effect_params.standard.metalness = v.clamp(0.0, 1.0);
        }
        if let Some(v) = read_f32(std_obj, "roughness") {
            scene.effect_params.standard.roughness = v.clamp(0.02, 1.0);
        }
        if let Some(c) = std_obj.get("color").and_then(Value::as_str) {
            scene.effect_params.standard.color = c.to_string();
        }
        if params.get("standard").is_none() && params.get("cyberFluid").is_none() {
            repairs.push("effectParams used flat legacy shape -> merged missing fields from defaults".to_string());
        }

        if let Some(cf_obj) = params.get("cyberFluid").and_then(Value::as_object) {
            if let Some(v) = read_f32(cf_obj, "viscosity") {
                scene.effect_params.cyber_fluid.viscosity = v.clamp(0.0, 1.0);
            }
            if let Some(v) = read_f32(cf_obj, "chromaticShift") {
                scene.effect_params.cyber_fluid.chromatic_shift = v.clamp(0.0, 1.0);
            }
            if let Some(v) = read_f32(cf_obj, "rimBoost") {
                scene.effect_params.cyber_fluid.rim_boost = v.clamp(0.0, 1.5);
            }
            if let Some(v) = read_f32(cf_obj, "bloomStrength") {
                scene.effect_params.cyber_fluid.bloom_strength = v.clamp(0.0, 1.0);
            }
        }
    } else {
        repairs.push("effectParams missing -> populated schema defaults".to_string());
    }

    // Optional stage fields
    if let Some(stage) = root.get("stage").and_then(Value::as_object) {
        if let Some(b) = stage.get("backdrop").and_then(Value::as_str) {
            scene.stage.backdrop = match b {
                "studio-gray" => BackdropPreset::StudioGray,
                "matte-paper" => BackdropPreset::MattePaper,
                "checker" => BackdropPreset::Checker,
                _ => BackdropPreset::Darkroom,
            };
        }
        if let Some(a) = stage.get("aspect").and_then(Value::as_str) {
            scene.stage.aspect = match a {
                "9:16" => AspectRatio::Vertical9x16,
                "1:1" => AspectRatio::Square1x1,
                "4:5" => AspectRatio::Portrait4x5,
                _ => AspectRatio::Landscape16x9,
            };
        }
    }

    Ok(MigrationReport {
        scene,
        repairs,
        source_format,
    })
}
