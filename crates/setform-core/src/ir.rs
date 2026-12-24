use serde::{Deserialize, Serialize};

pub const DEFAULT_SEED: u64 = 0x5E7F_0A11;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum EffectKind {
    #[default]
    #[serde(rename = "standard-3d")]
    Standard3d,
    #[serde(rename = "cyber-fluid-3d")]
    CyberFluid3d,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum BackdropPreset {
    #[default]
    #[serde(rename = "darkroom")]
    Darkroom,
    #[serde(rename = "studio-gray")]
    StudioGray,
    #[serde(rename = "matte-paper")]
    MattePaper,
    #[serde(rename = "checker")]
    Checker,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum AspectRatio {
    #[default]
    #[serde(rename = "16:9")]
    Landscape16x9,
    #[serde(rename = "9:16")]
    Vertical9x16,
    #[serde(rename = "1:1")]
    Square1x1,
    #[serde(rename = "4:5")]
    Portrait4x5,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Standard3dParams {
    pub depth: f32,
    pub bevel_size: f32,
    pub bevel_segments: u32,
    pub metalness: f32,
    pub roughness: f32,
    pub sheen: f32,
    pub env_intensity: f32,
    pub color: String,
}

impl Default for Standard3dParams {
    fn default() -> Self {
        Self {
            depth: 0.36,
            bevel_size: 0.04,
            bevel_segments: 5,
            metalness: 0.92,
            roughness: 0.16,
            sheen: 0.15,
            env_intensity: 1.25,
            color: "#EDEBE4".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CyberFluid3dParams {
    pub viscosity: f32,
    pub chromatic_shift: f32,
    pub rim_boost: f32,
    pub flow_speed: f32,
    pub distortion: f32,
    pub bloom_strength: f32,
    pub accent_color: String,
}

impl Default for CyberFluid3dParams {
    fn default() -> Self {
        Self {
            viscosity: 0.62,
            chromatic_shift: 0.38,
            rim_boost: 0.74,
            flow_speed: 1.0,
            distortion: 0.45,
            bloom_strength: 0.28,
            accent_color: "#E85D2A".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct EffectParams {
    pub standard: Standard3dParams,
    pub cyber_fluid: CyberFluid3dParams,
}

impl Default for EffectParams {
    fn default() -> Self {
        Self {
            standard: Standard3dParams::default(),
            cyber_fluid: CyberFluid3dParams::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TypeConfig {
    pub text: String,
    pub font_slug: String,
    pub size: f32,
    pub line_height: f32,
    pub tracking: f32,
}

impl Default for TypeConfig {
    fn default() -> Self {
        Self {
            text: "SETFORM\nNO. 01".to_string(),
            font_slug: "ibm-plex-sans".to_string(),
            size: 1.0,
            line_height: 1.08,
            tracking: 0.02,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StageConfig {
    pub backdrop: BackdropPreset,
    pub aspect: AspectRatio,
    pub exposure_ev: f32,
    pub softbox_angle_deg: f32,
    pub show_crop_marks: bool,
}

impl Default for StageConfig {
    fn default() -> Self {
        Self {
            backdrop: BackdropPreset::Darkroom,
            aspect: AspectRatio::Landscape16x9,
            exposure_ev: 0.0,
            softbox_angle_deg: 38.0,
            show_crop_marks: true,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SceneIr {
    pub schema_version: u32,
    pub seed: u64,
    pub effect: EffectKind,
    pub r#type: TypeConfig,
    pub effect_params: EffectParams,
    pub stage: StageConfig,
    pub duration_s: f32,
    pub fps: u32,
}

impl Default for SceneIr {
    fn default() -> Self {
        Self {
            schema_version: 1,
            seed: DEFAULT_SEED,
            effect: EffectKind::Standard3d,
            r#type: TypeConfig::default(),
            effect_params: EffectParams::default(),
            stage: StageConfig::default(),
            duration_s: 4.0,
            fps: 60,
        }
    }
}
