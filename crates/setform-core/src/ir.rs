use serde::{Deserialize, Serialize};

pub const SCHEMA_VERSION: u32 = 2;
pub const DEFAULT_SEED: u64 = 0x5E7F_0F1A;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum EffectKind {
    #[default]
    #[serde(rename = "standard-3d")]
    Standard3d,
    #[serde(rename = "cyber-fluid-3d")]
    CyberFluid3d,
    #[serde(rename = "ripple-echo")]
    RippleEcho,
    #[serde(rename = "liquid-melt")]
    LiquidMelt,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum BackdropPreset {
    #[serde(rename = "void-black")]
    VoidBlack,
    #[default]
    #[serde(rename = "darkroom-slate")]
    DarkroomSlate,
    #[serde(rename = "warm-proof")]
    WarmProof,
    #[serde(rename = "studio-grid")]
    StudioGrid,
    #[serde(rename = "chroma-green")]
    ChromaGreen,
    #[serde(rename = "transparent")]
    Transparent,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum AspectRatio {
    #[default]
    #[serde(rename = "16:9")]
    Landscape16x9,
    #[serde(rename = "4:5")]
    Portrait4x5,
    #[serde(rename = "1:1")]
    Square1x1,
    #[serde(rename = "9:16")]
    Vertical9x16,
    #[serde(rename = "21:9")]
    Ultrawide21x9,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum TextAlignment {
    #[serde(rename = "left")]
    Left,
    #[default]
    #[serde(rename = "center")]
    Center,
    #[serde(rename = "right")]
    Right,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum BevelProfile {
    #[serde(rename = "sharp")]
    Sharp,
    #[default]
    #[serde(rename = "chamfer")]
    Chamfer,
    #[serde(rename = "round")]
    Round,
    #[serde(rename = "stepped")]
    Stepped,
    #[serde(rename = "cove")]
    Cove,
    #[serde(rename = "pillow")]
    Pillow,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum EnvPreset {
    #[default]
    #[serde(rename = "darkroom-stripboxes")]
    DarkroomStripboxes,
    #[serde(rename = "chrome-cyclorama")]
    ChromeCyclorama,
    #[serde(rename = "warm-editorial")]
    WarmEditorial,
    #[serde(rename = "neon-grid")]
    NeonGrid,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct MaterialSlotOverride {
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub metalness: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub roughness: Option<f32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub emissive: Option<f32>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CameraConfig {
    pub azimuth: f32,
    pub elevation: f32,
    pub distance: f32,
    pub fov_deg: f32,
    pub target_x: f32,
    pub target_y: f32,
}

impl Default for CameraConfig {
    fn default() -> Self {
        Self {
            azimuth: 0.44,
            elevation: 0.22,
            distance: 4.1,
            fov_deg: 38.0,
            target_x: 0.0,
            target_y: 0.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Standard3dParams {
    pub extrusion_depth: f32,
    pub bevel_size: f32,
    pub bevel_segments: u32,
    pub bevel_profile: BevelProfile,
    pub metalness: f32,
    pub roughness: f32,
    pub clearcoat: f32,
    pub clearcoat_roughness: f32,
    pub anisotropy: f32,
    pub sheen: f32,
    pub env_intensity: f32,
    pub color: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cap_override: Option<MaterialSlotOverride>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bevel_override: Option<MaterialSlotOverride>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub side_override: Option<MaterialSlotOverride>,
}

impl Default for Standard3dParams {
    fn default() -> Self {
        Self {
            extrusion_depth: 20.0,
            bevel_size: 0.08,
            bevel_segments: 6,
            bevel_profile: BevelProfile::Round,
            metalness: 1.0,
            roughness: 0.06,
            clearcoat: 0.3,
            clearcoat_roughness: 0.04,
            anisotropy: 0.0,
            sheen: 0.15,
            env_intensity: 1.25,
            color: "#ECEEF2".to_string(),
            cap_override: None,
            bevel_override: None,
            side_override: None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CyberFluid3dParams {
    pub flow_speed: f32,
    pub turbulence: f32,
    pub chromatic_shift: f32,
    pub viscosity: f32,
    pub ior: f32,
    pub iridescence: f32,
    pub fresnel_exp: f32,
    pub iridescence_shift: f32,
    pub rim_boost: f32,
    pub bloom_strength: f32,
    pub accent_color: String,
}

impl Default for CyberFluid3dParams {
    fn default() -> Self {
        Self {
            flow_speed: 1.0,
            turbulence: 0.55,
            chromatic_shift: 0.35,
            viscosity: 0.6,
            ior: 1.45,
            iridescence: 0.8,
            fresnel_exp: 2.8,
            iridescence_shift: 3.8,
            rim_boost: 0.74,
            bloom_strength: 0.28,
            accent_color: "#E85D2A".to_string(),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum VanishShape {
    #[default]
    #[serde(rename = "line")]
    Line,
    #[serde(rename = "point")]
    Point,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
pub enum EchoRenderStyle {
    #[default]
    #[serde(rename = "stack")]
    Stack,
    #[serde(rename = "wire")]
    Wire,
    #[serde(rename = "tunnel")]
    Tunnel,
    #[serde(rename = "blueprint")]
    Blueprint,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct RippleEchoParams {
    pub palette: String,
    pub colors: [String; 4],
    pub speed: f32,
    pub density: f32,
    pub wave: f32,
    pub line_width: f32,
    pub vanish_shape: VanishShape,
    pub render_style: EchoRenderStyle,
    pub cap_color: String,
    pub anchor_y: f32,
    pub vanish_y: f32,
    pub convergence: f32,
}

impl Default for RippleEchoParams {
    fn default() -> Self {
        Self {
            palette: "neon".to_string(),
            colors: [
                "#ff2e88".to_string(),
                "#00e5ff".to_string(),
                "#ffe600".to_string(),
                "#7a3cff".to_string(),
            ],
            speed: 70.0,
            density: 28.0,
            wave: 8.0,
            line_width: 14.0,
            vanish_shape: VanishShape::Line,
            render_style: EchoRenderStyle::Stack,
            cap_color: "#d4ab55".to_string(),
            anchor_y: 0.34,
            vanish_y: 0.78,
            convergence: 1.7,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct LiquidMeltParams {
    pub flow_substeps: u32,
    pub prewarm_steps: u32,
    pub drop_reach: f32,
    pub surface_tension: f32,
    pub neck_break: f32,
    pub dissolve: f32,
    pub glow: f32,
    pub fatness: f32,
    pub film_grain: f32,
    pub base_color: String,
    pub mid_color: String,
    pub hot_color: String,
    pub rot_x: f32,
    pub rot_y: f32,
    pub rot_z: f32,
    pub fov: f32,
}

impl Default for LiquidMeltParams {
    fn default() -> Self {
        Self {
            flow_substeps: 4,
            prewarm_steps: 90,
            drop_reach: 5.2,
            surface_tension: 0.16,
            neck_break: 0.035,
            dissolve: 0.23,
            glow: 0.35,
            fatness: 0.42,
            film_grain: 0.10,
            base_color: "#0D1747".to_string(),
            mid_color: "#0DB8EB".to_string(),
            hot_color: "#F53324".to_string(),
            rot_x: -1.29,
            rot_y: 0.04,
            rot_z: 0.92,
            fov: 50.0,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct TypeConfig {
    pub text: String,
    pub font_slug: String,
    pub font_size: f32,
    pub line_height: f32,
    pub tracking: f32,
    pub alignment: TextAlignment,
}

impl Default for TypeConfig {
    fn default() -> Self {
        Self {
            text: "SET\nFORM".to_string(),
            font_slug: "inter-display-black".to_string(),
            font_size: 96.0,
            line_height: 0.94,
            tracking: 0.04,
            alignment: TextAlignment::Center,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct StageConfig {
    pub backdrop: BackdropPreset,
    pub aspect_ratio: AspectRatio,
    pub show_crop_marks: bool,
    pub exposure_ev: f32,
    pub rim_color: String,
    pub rim_intensity: f32,
    pub key_angle_deg: f32,
    pub fill_ratio: f32,
    pub env_preset: EnvPreset,
    pub bloom_enabled: bool,
    pub bloom_threshold: f32,
    pub bloom_intensity: f32,
    pub halation: f32,
    pub grain_strength: f32,
    pub vignette: f32,
    pub chromatic_aberration: f32,
    pub tilt_x: f32,
    pub tilt_y: f32,
    pub duration_sec: f32,
    pub fps: u32,
    pub camera: CameraConfig,
}

impl Default for StageConfig {
    fn default() -> Self {
        Self {
            backdrop: BackdropPreset::VoidBlack,
            aspect_ratio: AspectRatio::Landscape16x9,
            show_crop_marks: true,
            exposure_ev: 0.15,
            rim_color: "#B8D4FF".to_string(),
            rim_intensity: 2.2,
            key_angle_deg: 32.0,
            fill_ratio: 0.35,
            env_preset: EnvPreset::ChromeCyclorama,
            bloom_enabled: true,
            bloom_threshold: 0.95,
            bloom_intensity: 0.34,
            halation: 0.08,
            grain_strength: 0.025,
            vignette: 0.24,
            chromatic_aberration: 0.06,
            tilt_x: -8.0,
            tilt_y: 12.0,
            duration_sec: 4.0,
            fps: 60,
            camera: CameraConfig::default(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct SceneIr {
    pub schema_version: u32,
    pub seed: u64,
    pub effect: EffectKind,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preset_id: Option<String>,
    pub r#type: TypeConfig,
    pub standard3d: Standard3dParams,
    pub cyber_fluid3d: CyberFluid3dParams,
    pub ripple_echo: RippleEchoParams,
    pub liquid_melt: LiquidMeltParams,
    pub stage: StageConfig,
}

impl Default for SceneIr {
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            seed: DEFAULT_SEED,
            effect: EffectKind::Standard3d,
            preset_id: Some("mercury-proof".to_string()),
            r#type: TypeConfig::default(),
            standard3d: Standard3dParams::default(),
            cyber_fluid3d: CyberFluid3dParams::default(),
            ripple_echo: RippleEchoParams::default(),
            liquid_melt: LiquidMeltParams::default(),
            stage: StageConfig::default(),
        }
    }
}
