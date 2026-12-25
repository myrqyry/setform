use serde::{Deserialize, Serialize};

pub mod env;
pub mod viewport;
pub use env::{bake_studio_env, BakedStudioEnv, StudioEnvPreset};
pub use viewport::{GpuVertex, OrbitCamera, RegionMaterialParams, ViewportParams, WgpuViewport};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum RenderBackendPreference {
    WebGpuPrimary,
    WebGl2Fallback,
    #[default]
    Auto,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BackendPlan {
    pub preferred: RenderBackendPreference,
    pub backends: Vec<String>,
    pub compute_shaders_enabled: bool,
    pub required_features: Vec<String>,
}

/// Build a wgpu backend plan keeping compute shaders optional/off for WebGL2 parity.
pub fn build_backend_plan(pref: RenderBackendPreference) -> BackendPlan {
    match pref {
        RenderBackendPreference::WebGpuPrimary => BackendPlan {
            preferred: pref,
            backends: vec!["BROWSER_WEBGPU".to_string(), "GL".to_string()],
            compute_shaders_enabled: true,
            required_features: vec![],
        },
        RenderBackendPreference::WebGl2Fallback => BackendPlan {
            preferred: pref,
            backends: vec!["GL".to_string()],
            compute_shaders_enabled: false,
            required_features: vec![],
        },
        RenderBackendPreference::Auto => BackendPlan {
            preferred: pref,
            backends: vec!["BROWSER_WEBGPU".to_string(), "GL".to_string()],
            compute_shaders_enabled: false,
            required_features: vec![],
        },
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SoftboxLight {
    pub id: String,
    pub position: [f32; 3],
    pub color: [f32; 3],
    pub intensity: f32,
    pub size: [f32; 2],
    pub softness: f32,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StudioRig {
    pub name: String,
    pub ambient_color: [f32; 3],
    pub ambient_intensity: f32,
    pub lights: Vec<SoftboxLight>,
}

impl StudioRig {
    pub fn darkroom_default() -> Self {
        Self {
            name: "Darkroom Proof Rig".to_string(),
            ambient_color: [0.12, 0.12, 0.14],
            ambient_intensity: 0.35,
            lights: vec![
                SoftboxLight {
                    id: "key".to_string(),
                    position: [3.2, 4.0, 4.5],
                    color: [1.0, 0.96, 0.92],
                    intensity: 3.2,
                    size: [2.8, 1.8],
                    softness: 0.65,
                },
                SoftboxLight {
                    id: "fill".to_string(),
                    position: [-3.8, 1.5, 3.0],
                    color: [0.76, 0.84, 1.0],
                    intensity: 1.15,
                    size: [3.4, 2.6],
                    softness: 0.85,
                },
                SoftboxLight {
                    id: "rim".to_string(),
                    position: [0.0, 3.0, -3.5],
                    color: [1.0, 0.45, 0.22],
                    intensity: 2.1,
                    size: [4.2, 0.9],
                    softness: 0.4,
                },
            ],
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "kebab-case")]
pub enum ToneMapper {
    #[default]
    AgX,
    AcesFilmic,
    None,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CompositorConfig {
    pub tone_mapper: ToneMapper,
    pub exposure_ev: f32,
    pub bloom_enabled: bool,
    pub bloom_threshold: f32,
    pub bloom_intensity: f32,
    pub grain_strength: f32,
    pub vignette: f32,
}

impl Default for CompositorConfig {
    fn default() -> Self {
        Self {
            tone_mapper: ToneMapper::AgX,
            exposure_ev: 0.0,
            bloom_enabled: true,
            bloom_threshold: 1.05,
            bloom_intensity: 0.18,
            grain_strength: 0.04,
            vignette: 0.22,
        }
    }
}

/// Convert `RenderBackendPreference` into `wgpu::Backends` mask.
pub fn wgpu_backends(pref: RenderBackendPreference) -> wgpu::Backends {
    match pref {
        RenderBackendPreference::WebGpuPrimary => wgpu::Backends::BROWSER_WEBGPU | wgpu::Backends::GL,
        RenderBackendPreference::WebGl2Fallback => wgpu::Backends::GL,
        RenderBackendPreference::Auto => wgpu::Backends::BROWSER_WEBGPU | wgpu::Backends::GL,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auto_and_webgl2_disable_compute_for_parity() {
        let auto_plan = build_backend_plan(RenderBackendPreference::Auto);
        assert!(!auto_plan.compute_shaders_enabled);
        let gl_plan = build_backend_plan(RenderBackendPreference::WebGl2Fallback);
        assert!(!gl_plan.compute_shaders_enabled);
        assert_eq!(gl_plan.backends, vec!["GL"]);
    }

    #[test]
    fn studio_rig_has_three_softboxes() {
        let rig = StudioRig::darkroom_default();
        assert_eq!(rig.lights.len(), 3);
        let comp = CompositorConfig::default();
        assert_eq!(comp.tone_mapper, ToneMapper::AgX);
    }

    #[test]
    fn wgsl_shaders_parse_and_validate_with_naga() {
        for (name, src) in [
            ("shader.wgsl", include_str!("shader.wgsl")),
            ("post.wgsl", include_str!("post.wgsl")),
        ] {
            let parsed = naga::front::wgsl::parse_str(src);
            assert!(
                parsed.is_ok(),
                "{name} failed WGSL parse:\n{}",
                parsed.as_ref().err().map(|e| e.emit_to_string(src)).unwrap_or_default()
            );
            let module = parsed.expect("validated above");
            let mut validator = naga::valid::Validator::new(
                naga::valid::ValidationFlags::all(),
                naga::valid::Capabilities::empty(),
            );
            let validated = validator.validate(&module);
            assert!(
                validated.is_ok(),
                "{name} failed naga validation: {:?}",
                validated.err()
            );
        }
    }
}
