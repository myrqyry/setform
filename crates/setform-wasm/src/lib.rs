use setform_core::{format_seed_hex, migrate_anitxt_json, ChaCha8, SceneIr};
use setform_render::{build_backend_plan, CompositorConfig, RenderBackendPreference, StudioRig};
use setform_type::shape_multiline;
use wasm_bindgen::prelude::*;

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

/// Shape multi-line UTF-8 text and return fallback layout metrics as JSON.
#[wasm_bindgen]
pub fn shape_text_metrics(text: &str, font_size: f32, line_height: f32, tracking: f32) -> String {
    let layout = shape_multiline(text, None, font_size, line_height, tracking);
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
