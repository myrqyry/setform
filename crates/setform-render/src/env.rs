//! Procedural Studio Softbox IBL / PMREM environment generator (`E-44`).
//!
//! Generates deterministic, zero-asset equirectangular HDR environment maps packed in
//! `Rgba8Unorm` RGBM (`max_range = 16.0`) with a prefiltered roughness mip chain.
//! Uses zero compute shaders and standard `Rgba8Unorm` linear filtering for 100% WebGPU + WebGL2 parity.

use std::f32::consts::{PI, TAU};

pub const ENV_WIDTH: u32 = 128;
pub const ENV_HEIGHT: u32 = 64;
pub const ENV_MIP_COUNT: u32 = 5;
pub const ENV_RGBM_MAX_RANGE: f32 = 16.0;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default)]
#[repr(u32)]
pub enum StudioEnvPreset {
    #[default]
    DarkroomStripboxes = 0,
    ChromeCyclorama = 1,
    WarmEditorial = 2,
    NeonGrid = 3,
}

impl StudioEnvPreset {
    pub fn from_u32(v: u32) -> Self {
        match v {
            1 => Self::ChromeCyclorama,
            2 => Self::WarmEditorial,
            3 => Self::NeonGrid,
            _ => Self::DarkroomStripboxes,
        }
    }

    pub fn from_str_lossy(s: &str) -> Self {
        match s.trim().to_ascii_lowercase().as_str() {
            "chrome-cyclorama" | "chrome" => Self::ChromeCyclorama,
            "warm-editorial" | "warm" => Self::WarmEditorial,
            "neon-grid" | "neon" => Self::NeonGrid,
            _ => Self::DarkroomStripboxes,
        }
    }
}

#[derive(Debug, Clone)]
pub struct EnvMipLevel {
    pub width: u32,
    pub height: u32,
    pub rgba8_rgbm: Vec<u8>,
}

#[derive(Debug, Clone)]
pub struct BakedStudioEnv {
    pub preset: StudioEnvPreset,
    pub mips: Vec<EnvMipLevel>,
}

fn dot3(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn norm3(a: [f32; 3]) -> [f32; 3] {
    let len = dot3(a, a).sqrt().max(1e-6);
    [a[0] / len, a[1] / len, a[2] / len]
}

fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn smoothstep(edge0: f32, edge1: f32, x: f32) -> f32 {
    let t = ((x - edge0) / (edge1 - edge0).max(1e-6)).clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}

fn mix3(a: [f32; 3], b: [f32; 3], t: f32) -> [f32; 3] {
    let k = t.clamp(0.0, 1.0);
    [
        a[0] + (b[0] - a[0]) * k,
        a[1] + (b[1] - a[1]) * k,
        a[2] + (b[2] - a[2]) * k,
    ]
}

fn add3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

fn scale3(a: [f32; 3], s: f32) -> [f32; 3] {
    [a[0] * s, a[1] * s, a[2] * s]
}

/// Evaluate a rectangular softbox lobe on the unit sphere, analytically convolved by `roughness`.
fn rect_softbox(
    dir: [f32; 3],
    center: [f32; 3],
    half_u: f32,
    half_v: f32,
    softness: f32,
    roughness: f32,
) -> f32 {
    let c = norm3(center);
    let d_dot_c = dot3(dir, c);
    let spread = roughness * roughness * 1.15;
    if d_dot_c < -0.25 - spread {
        return 0.0;
    }

    let ref_up = if c[1].abs() > 0.92 { [0.0, 0.0, 1.0] } else { [0.0, 1.0, 0.0] };
    let u_axis = norm3(cross3(ref_up, c));
    let v_axis = cross3(c, u_axis);

    let proj_u = dot3(dir, u_axis).abs();
    let proj_v = dot3(dir, v_axis).abs();

    let edge_blur = softness + spread * 0.85;
    let hu = half_u + spread * 0.45;
    let hv = half_v + spread * 0.45;

    let mask_u = 1.0 - smoothstep((hu - edge_blur).max(0.0), hu + edge_blur, proj_u);
    let mask_v = 1.0 - smoothstep((hv - edge_blur).max(0.0), hv + edge_blur, proj_v);
    let front = smoothstep(-0.1 - spread * 0.6, 0.25 + spread * 0.2, d_dot_c);

    // Conserve approximate lobe energy as roughness widens the softbox footprint.
    let area_ratio = ((half_u * half_v).max(0.015)) / ((hu + edge_blur) * (hv + edge_blur)).max(0.02);
    let energy = area_ratio.powf(0.45).clamp(0.18, 1.0);
    mask_u * mask_v * front * energy
}

/// Evaluate a latitude band reflector on the unit sphere (e.g., studio horizon strip or negative-fill flag).
fn horizon_band(y: f32, center_y: f32, half_h: f32, softness: f32, roughness: f32) -> f32 {
    let spread = roughness * roughness * 0.75;
    let hh = half_h + spread * 0.35;
    let blur = softness + spread * 0.55;
    let d = (y - center_y).abs();
    let band = 1.0 - smoothstep((hh - blur).max(0.0), hh + blur, d);
    let energy = (half_h / (hh + blur).max(0.02)).powf(0.35).clamp(0.28, 1.0);
    band * energy
}

fn eval_studio_radiance(preset: StudioEnvPreset, dir: [f32; 3], roughness: f32) -> [f32; 3] {
    let y = dir[1].clamp(-1.0, 1.0);
    let up_t = (y * 0.5 + 0.5).clamp(0.0, 1.0);

    match preset {
        StudioEnvPreset::DarkroomStripboxes => {
            // Deep obsidian studio dome with high-contrast narrow vertical stripboxes
            let base = mix3([0.015, 0.016, 0.024], [0.06, 0.068, 0.095], up_t);
            let floor_bounce = horizon_band(y, -0.38, 0.14, 0.10, roughness);
            let mut col = add3(base, scale3([0.14, 0.15, 0.22], floor_bounce));

            // Razor-crisp diagonal/vertical key stripbox angled across front-right
            let key = rect_softbox(dir, [0.46, 0.42, 0.78], 0.11, 0.48, 0.025, roughness);
            col = add3(col, scale3([8.5, 8.0, 7.2], key));

            // Secondary specular kicker near front-left for bevel edge glints
            let fill = rect_softbox(dir, [-0.62, 0.18, 0.76], 0.14, 0.40, 0.04, roughness);
            col = add3(col, scale3([3.2, 4.0, 5.4], fill));

            // Overhead darkroom kicker bar
            let top = rect_softbox(dir, [0.0, 0.92, 0.38], 0.58, 0.09, 0.03, roughness);
            col = add3(col, scale3([5.4, 5.0, 4.6], top));

            // Rear safelight rim tube
            let rim = rect_softbox(dir, [-0.25, 0.42, -0.87], 0.52, 0.14, 0.04, roughness);
            col = add3(col, scale3([6.8, 2.5, 0.9], rim));

            col
        }
        StudioEnvPreset::ChromeCyclorama => {
            // Iconic liquid-chrome studio: razor-sharp dark negative-fill flags alternating with bright lightboxes
            let sky = mix3([0.015, 0.02, 0.032], [0.16, 0.19, 0.26], up_t);
            let horizon_bright = horizon_band(y, -0.02, 0.075, 0.015, roughness);
            let upper_stripe = horizon_band(y, 0.46, 0.09, 0.018, roughness);
            let lower_bounce = horizon_band(y, -0.44, 0.14, 0.04, roughness);

            let mut col = sky;
            col = add3(col, scale3([7.2, 7.6, 8.6], horizon_bright));
            col = add3(col, scale3([9.5, 9.6, 10.2], upper_stripe));
            col = add3(col, scale3([1.8, 2.0, 2.5], lower_bounce));

            // Sharp dark studio negative-fill flags carving black bands across chrome faces
            let neg_mid = horizon_band(y, 0.18, 0.11, 0.015, roughness);
            let neg_low = horizon_band(y, -0.22, 0.09, 0.015, roughness);
            let neg_cut = (1.0 - neg_mid * (0.96 - roughness * 0.5).max(0.25))
                * (1.0 - neg_low * (0.92 - roughness * 0.45).max(0.25));
            col = scale3(col, neg_cut);

            // Front-hemisphere studio lightboxes positioned so 3/4 hero cameras catch sharp chrome sweeps
            let front_strip = rect_softbox(dir, [0.32, 0.34, 0.88], 0.08, 0.46, 0.015, roughness);
            let left_panel = rect_softbox(dir, [-0.68, 0.28, 0.68], 0.14, 0.56, 0.02, roughness);
            let right_panel = rect_softbox(dir, [0.76, 0.22, 0.61], 0.14, 0.52, 0.02, roughness);
            let zenith = rect_softbox(dir, [0.0, 0.96, 0.26], 0.62, 0.20, 0.03, roughness);
            col = add3(col, scale3([9.8, 10.2, 11.4], front_strip));
            col = add3(col, scale3([7.4, 8.2, 9.6], left_panel));
            col = add3(col, scale3([8.8, 8.4, 7.8], right_panel));
            col = add3(col, scale3([6.8, 7.1, 7.8], zenith));

            col
        }
        StudioEnvPreset::WarmEditorial => {
            // Directional warm architectural daylight + dark shadow side for sculptural relief
            let base = mix3([0.06, 0.05, 0.04], [0.34, 0.30, 0.25], up_t);
            let mut col = base;

            let key = rect_softbox(dir, [0.58, 0.56, 0.59], 0.24, 0.38, 0.08, roughness);
            col = add3(col, scale3([6.8, 5.9, 4.6], key));

            let warm_card = rect_softbox(dir, [-0.74, 0.10, 0.66], 0.28, 0.34, 0.10, roughness);
            col = add3(col, scale3([2.2, 1.85, 1.35], warm_card));

            let overhead = rect_softbox(dir, [0.0, 0.94, 0.32], 0.58, 0.32, 0.12, roughness);
            col = add3(col, scale3([3.8, 3.4, 2.9], overhead));

            let horizon_glow = horizon_band(y, -0.08, 0.12, 0.08, roughness);
            col = add3(col, scale3([1.4, 1.1, 0.78], horizon_glow));

            col
        }
        StudioEnvPreset::NeonGrid => {
            // Midnight dome with blazing cyan, violet, and magenta light tubes across front hemisphere
            let base = mix3([0.015, 0.012, 0.04], [0.07, 0.04, 0.16], up_t);
            let mut col = base;

            let horizon_cyan = horizon_band(y, -0.04, 0.06, 0.018, roughness);
            col = add3(col, scale3([0.5, 6.8, 9.2], horizon_cyan));

            let tube_cyan = rect_softbox(dir, [0.54, 0.38, 0.75], 0.11, 0.48, 0.025, roughness);
            col = add3(col, scale3([0.8, 8.8, 10.6], tube_cyan));

            let tube_violet = rect_softbox(dir, [-0.56, 0.32, 0.76], 0.14, 0.46, 0.03, roughness);
            col = add3(col, scale3([6.6, 1.8, 10.8], tube_violet));

            let tube_magenta = rect_softbox(dir, [0.05, 0.86, 0.50], 0.52, 0.10, 0.03, roughness);
            col = add3(col, scale3([9.8, 1.3, 6.2], tube_magenta));

            let floor_bounce = horizon_band(y, -0.45, 0.16, 0.08, roughness);
            col = add3(col, scale3([0.4, 0.7, 1.6], floor_bounce));

            col
        }
    }
}

pub fn encode_rgbm(hdr: [f32; 3]) -> [u8; 4] {
    let r = (hdr[0].max(0.0) / ENV_RGBM_MAX_RANGE).clamp(0.0, 1.0);
    let g = (hdr[1].max(0.0) / ENV_RGBM_MAX_RANGE).clamp(0.0, 1.0);
    let b = (hdr[2].max(0.0) / ENV_RGBM_MAX_RANGE).clamp(0.0, 1.0);
    let max_c = r.max(g).max(b).clamp(1.0 / 255.0, 1.0);
    let m_byte = (max_c * 255.0).ceil().clamp(1.0, 255.0);
    let m_q = m_byte / 255.0;
    [
        ((r / m_q).clamp(0.0, 1.0) * 255.0).round() as u8,
        ((g / m_q).clamp(0.0, 1.0) * 255.0).round() as u8,
        ((b / m_q).clamp(0.0, 1.0) * 255.0).round() as u8,
        m_byte as u8,
    ]
}

pub fn decode_rgbm(px: [u8; 4]) -> [f32; 3] {
    let m = (px[3] as f32 / 255.0) * ENV_RGBM_MAX_RANGE;
    [
        (px[0] as f32 / 255.0) * m,
        (px[1] as f32 / 255.0) * m,
        (px[2] as f32 / 255.0) * m,
    ]
}

/// Bake a complete equirectangular studio environment with `ENV_MIP_COUNT` prefiltered roughness levels.
pub fn bake_studio_env(preset: StudioEnvPreset) -> BakedStudioEnv {
    let mut mips = Vec::with_capacity(ENV_MIP_COUNT as usize);
    for mip in 0..ENV_MIP_COUNT {
        let width = (ENV_WIDTH >> mip).max(4);
        let height = (ENV_HEIGHT >> mip).max(2);
        let roughness = mip as f32 / (ENV_MIP_COUNT - 1).max(1) as f32;
        let mut data = Vec::with_capacity((width * height * 4) as usize);

        for y in 0..height {
            let v = (y as f32 + 0.5) / height as f32;
            let theta = v * PI; // 0 = +Y zenith, PI = -Y nadir
            let sin_t = theta.sin();
            let cos_t = theta.cos();
            for x in 0..width {
                let u = (x as f32 + 0.5) / width as f32;
                let phi = (u - 0.5) * TAU; // -PI..+PI, u=0.5 -> +Z
                let dir = [sin_t * phi.sin(), cos_t, sin_t * phi.cos()];
                let hdr = eval_studio_radiance(preset, dir, roughness);
                data.extend_from_slice(&encode_rgbm(hdr));
            }
        }

        mips.push(EnvMipLevel {
            width,
            height,
            rgba8_rgbm: data,
        });
    }

    BakedStudioEnv { preset, mips }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rgbm_round_trip_preserves_hdr_highlights() {
        let samples = [
            [0.02, 0.04, 0.08],
            [1.0, 0.5, 0.25],
            [7.5, 4.2, 1.8],
            [14.0, 12.0, 15.5],
        ];
        for s in samples {
            let enc = encode_rgbm(s);
            let dec = decode_rgbm(enc);
            for c in 0..3 {
                let err = (dec[c] - s[c]).abs();
                assert!(err < 0.12, "RGBM round-trip error too large for {s:?}: got {dec:?}");
            }
        }
    }

    #[test]
    fn bakes_all_studio_env_presets_with_expected_mip_chain() {
        for id in 0..4 {
            let preset = StudioEnvPreset::from_u32(id);
            let env = bake_studio_env(preset);
            assert_eq!(env.mips.len(), ENV_MIP_COUNT as usize);
            assert_eq!(env.mips[0].width, ENV_WIDTH);
            assert_eq!(env.mips[0].height, ENV_HEIGHT);
            assert_eq!(env.mips[0].rgba8_rgbm.len(), (ENV_WIDTH * ENV_HEIGHT * 4) as usize);
            // Verify HDR highlights exceed 1.0 in mip 0
            let max_hdr = env.mips[0]
                .rgba8_rgbm
                .chunks_exact(4)
                .map(|px| {
                    let d = decode_rgbm([px[0], px[1], px[2], px[3]]);
                    d[0].max(d[1]).max(d[2])
                })
                .fold(0.0f32, f32::max);
            assert!(max_hdr > 2.0, "Preset {preset:?} should have HDR softbox peaks > 2.0, got {max_hdr}");
        }
    }
}
