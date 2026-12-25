struct Uniforms {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    base_color: vec4<f32>,      // rgb = sRGB color, a = metalness
    pbr_params: vec4<f32>,      // x = roughness, y = exposure_ev, z = time, w = seed_norm
    mode_params: vec4<f32>,     // x = mode (0=std3d, 1=cyber), y = flow_speed, z = chromatic_shift, w = backdrop_mode
    rim_color: vec4<f32>,       // rgb = sRGB rim/accent color, a = rim intensity
    fluid_params: vec4<f32>,    // x = turbulence, y = viscosity, z = fresnel_exp, w = iridescence_shift
    light_params: vec4<f32>,    // x = key_angle_rad, y = fill_ratio, z = max_env_mip, w = reserved
    pbr_ext: vec4<f32>,         // x = clearcoat, y = clearcoat_roughness, z = anisotropy, w = sheen
    optics: vec4<f32>,          // x = ior, y = transmission, z = env_intensity, w = iridescence
    cap_color: vec4<f32>,       // rgb = cap override sRGB, a = cap metalness
    cap_pbr: vec4<f32>,         // x = cap roughness, y = cap emissive, z = active (>0.5), w = reserved
    bevel_color: vec4<f32>,     // rgb = bevel override sRGB, a = bevel metalness
    bevel_pbr: vec4<f32>,       // x = bevel roughness, y = bevel emissive, z = active (>0.5), w = reserved
    side_color: vec4<f32>,      // rgb = side override sRGB, a = side metalness
    side_pbr: vec4<f32>,        // x = side roughness, y = side emissive, z = active (>0.5), w = reserved
};

@group(0) @binding(0)
var<uniform> u: Uniforms;
@group(0) @binding(1)
var env_tex: texture_2d<f32>;
@group(0) @binding(2)
var env_sampler: sampler;

const PI: f32 = 3.14159265359;
const TAU: f32 = 6.28318530718;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) v_meta: vec4<f32>, // x = region_id (0=cap,1=bevel,2=side,3=back), y = glyph_norm, z = line_norm, w = depth_t
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_norm: vec3<f32>,
    @location(2) uv: vec2<f32>,
    @location(3) v_meta: vec4<f32>,
};

fn srgb_to_linear_ch(c: f32) -> f32 {
    let x = clamp(c, 0.0, 1.0);
    if (x <= 0.04045) {
        return x / 12.92;
    }
    return pow((x + 0.055) / 1.055, 2.4);
}

fn srgb_to_linear(c: vec3<f32>) -> vec3<f32> {
    return vec3<f32>(
        srgb_to_linear_ch(c.x),
        srgb_to_linear_ch(c.y),
        srgb_to_linear_ch(c.z),
    );
}

// Genuine Troy Sobotka AgX tone mapper (inset -> log2 -> 6th-order sigmoid -> Punchy look -> outset -> EOTF).
// Returns linear RGB so the sRGB hardware swapchain encodes the exact display AgX curve.
fn agx_default_contrast_approx(x: vec3<f32>) -> vec3<f32> {
    let x2 = x * x;
    let x4 = x2 * x2;
    return 15.5 * x4 * x2
        - 40.14 * x4 * x
        + 31.96 * x4
        - 6.868 * x2 * x
        + 0.4298 * x2
        + 0.1191 * x
        - 0.00232;
}

fn agx_tonemap_linear(color: vec3<f32>) -> vec3<f32> {
    let c = max(color, vec3<f32>(0.0));
    // AgX inset matrix (rows sum to ~1.0)
    let inset = vec3<f32>(
        dot(vec3<f32>(0.84247906, 0.07843360, 0.07922375), c),
        dot(vec3<f32>(0.04232824, 0.87846864, 0.07916613), c),
        dot(vec3<f32>(0.04237565, 0.07843360, 0.87914297), c),
    );
    let min_ev = -12.47393;
    let max_ev = 4.026069;
    let log_v = clamp(log2(max(inset, vec3<f32>(1e-10))), vec3<f32>(min_ev), vec3<f32>(max_ev));
    let norm_v = (log_v - min_ev) / (max_ev - min_ev);
    var val = clamp(agx_default_contrast_approx(norm_v), vec3<f32>(0.0), vec3<f32>(1.0));

    // Subtle darkroom Punchy look (preserves safelight orange & cobalt chroma)
    let luma = dot(val, vec3<f32>(0.2126, 0.7152, 0.0722));
    val = pow(max(val, vec3<f32>(0.0)), vec3<f32>(1.18));
    val = clamp(vec3<f32>(luma) + (val - vec3<f32>(luma)) * 1.16, vec3<f32>(0.0), vec3<f32>(1.0));

    // AgX outset matrix
    let outset = vec3<f32>(
        dot(vec3<f32>(1.19687901, -0.09802088, -0.09902974), val),
        dot(vec3<f32>(-0.05289685, 1.15190313, -0.09896118), val),
        dot(vec3<f32>(-0.05297164, -0.09804345, 1.15107367), val),
    );
    let display_srgb = clamp(outset, vec3<f32>(0.0), vec3<f32>(1.0));
    // Inverse EOTF -> linear for sRGB framebuffer write
    return pow(display_srgb, vec3<f32>(2.2));
}

fn rotate_y(v: vec3<f32>, ang: f32) -> vec3<f32> {
    let c = cos(ang);
    let s = sin(ang);
    return vec3<f32>(v.x * c + v.z * s, v.y, -v.x * s + v.z * c);
}

fn sample_studio_env(dir: vec3<f32>, roughness: f32) -> vec3<f32> {
    // Rotate environment by live key angle so studio reflections sweep smoothly across bevels
    let d = normalize(rotate_y(dir, -u.light_params.x));
    let u_coord = atan2(d.x, d.z) / TAU + 0.5;
    let v_coord = acos(clamp(d.y, -1.0, 1.0)) / PI;
    let max_mip = max(u.light_params.z, 1.0);
    let mip = clamp(roughness, 0.0, 1.0) * max_mip;
    let packed = textureSampleLevel(env_tex, env_sampler, vec2<f32>(u_coord, v_coord), mip);
    return packed.rgb * (packed.a * 16.0);
}

// Cook-Torrance GGX PBR primitives
fn d_ggx(ndoth: f32, alpha: f32) -> f32 {
    let a2 = alpha * alpha;
    let d = (ndoth * ndoth) * (a2 - 1.0) + 1.0;
    return a2 / max(PI * d * d, 1e-6);
}

fn d_ggx_aniso(tdoth: f32, bdoth: f32, ndoth: f32, at: f32, ab: f32) -> f32 {
    let a2 = at * ab;
    let v = vec3<f32>(ab * tdoth, at * bdoth, a2 * ndoth);
    let v2 = dot(v, v);
    let w2 = a2 / max(v2, 1e-6);
    return a2 * w2 * w2 / PI;
}

fn v_smith_ggx_correlated(ndotv: f32, ndotl: f32, alpha: f32) -> f32 {
    let a2 = alpha * alpha;
    let ggxv = ndotl * sqrt(ndotv * ndotv * (1.0 - a2) + a2);
    let ggxl = ndotv * sqrt(ndotl * ndotl * (1.0 - a2) + a2);
    return 0.5 / max(ggxv + ggxl, 1e-5);
}

fn f_schlick(vdoth: f32, f0: vec3<f32>) -> vec3<f32> {
    let f = pow(clamp(1.0 - vdoth, 0.0, 1.0), 5.0);
    return f0 + (vec3<f32>(1.0) - f0) * f;
}

fn f_schlick_roughness(ndotv: f32, f0: vec3<f32>, roughness: f32) -> vec3<f32> {
    let f = pow(clamp(1.0 - ndotv, 0.0, 1.0), 5.0);
    let max_f = max(vec3<f32>(1.0 - roughness), f0);
    return f0 + (max_f - f0) * f;
}

// Karis analytical split-sum BRDF LUT approximation (zero extra LUT texture required)
fn env_brdf_approx(roughness: f32, ndotv: f32) -> vec2<f32> {
    let c0 = vec4<f32>(-1.0, -0.0275, -0.572, 0.022);
    let c1 = vec4<f32>(1.0, 0.0425, 1.04, -0.04);
    let r = roughness * c0 + c1;
    let a004 = min(r.x * r.x, exp2(-9.28 * ndotv)) * r.x + r.y;
    return vec2<f32>(-1.04, 1.04) * a004 + r.zw;
}

// Charlie / Ashikhmin grazing velvet sheen distribution
fn d_charlie(roughness: f32, ndoth: f32) -> f32 {
    let inv_r = 1.0 / max(roughness * roughness, 0.05);
    let cos2h = ndoth * ndoth;
    let sin2h = max(1.0 - cos2h, 0.0078125);
    return (2.0 + inv_r) * pow(sin2h, inv_r * 0.5) / TAU;
}

// Physical thin-film spectral interference approximation for Cyberslop / Dichroic Oil / Acid Foil
fn thin_film_spectrum(opd: f32) -> vec3<f32> {
    let wavelengths = vec3<f32>(650.0, 510.0, 475.0);
    let phase = (TAU * opd) / wavelengths;
    return 0.5 + 0.5 * cos(phase);
}

// Build stable orthonormal tangent frame aligned to UV/contour direction with screen-space derivative fallback
fn build_tangent_frame(N: vec3<f32>, world_pos: vec3<f32>, uv: vec2<f32>) -> mat3x3<f32> {
    let dp1 = dpdx(world_pos);
    let dp2 = dpdy(world_pos);
    let duv1 = dpdx(uv);
    let duv2 = dpdy(uv);
    let det = duv1.x * duv2.y - duv1.y * duv2.x;
    var T: vec3<f32>;
    if (abs(det) > 1e-6) {
        T = (dp1 * duv2.y - dp2 * duv1.y) / det;
    } else {
        let up = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(N.y) > 0.92);
        T = cross(up, N);
    }
    T = T - N * dot(N, T);
    let tlen = length(T);
    if (tlen < 1e-5) {
        let up = select(vec3<f32>(0.0, 1.0, 0.0), vec3<f32>(1.0, 0.0, 0.0), abs(N.y) > 0.92);
        T = normalize(cross(up, N));
    } else {
        T = T / tlen;
    }
    let B = normalize(cross(N, T));
    return mat3x3<f32>(T, B, N);
}

fn eval_direct_light(
    N: vec3<f32>,
    V: vec3<f32>,
    T: vec3<f32>,
    B: vec3<f32>,
    L: vec3<f32>,
    radiance: vec3<f32>,
    diffuse_albedo: vec3<f32>,
    f0: vec3<f32>,
    energy_comp: vec3<f32>,
    alpha: f32,
    anisotropy: f32,
    at: f32,
    ab: f32,
    clearcoat: f32,
    cc_alpha: f32,
    sheen: f32,
    sheen_color: vec3<f32>,
) -> vec3<f32> {
    let ndotl = max(dot(N, L), 0.0);
    if (ndotl <= 1e-5) {
        return vec3<f32>(0.0);
    }
    let ndotv = max(dot(N, V), 1e-4);
    let H = normalize(L + V);
    let ndoth = max(dot(N, H), 0.0);
    let vdoth = max(dot(V, H), 0.0);

    var D: f32;
    if (anisotropy > 0.01) {
        let tdoth = dot(T, H);
        let bdoth = dot(B, H);
        D = d_ggx_aniso(tdoth, bdoth, ndoth, at, ab);
    } else {
        D = d_ggx(ndoth, alpha);
    }
    let Vis = v_smith_ggx_correlated(ndotv, ndotl, alpha);
    let F = f_schlick(vdoth, f0);
    let spec = D * Vis * F * energy_comp;
    let kd = (vec3<f32>(1.0) - F);
    var base_brdf = kd * (diffuse_albedo / PI) + spec;

    if (sheen > 0.005) {
        let sheen_d = d_charlie(0.45, ndoth);
        base_brdf += sheen_color * sheen * sheen_d * 0.22;
    }

    var total = base_brdf;
    if (clearcoat > 0.005) {
        let d_cc = d_ggx(ndoth, cc_alpha);
        let v_cc = v_smith_ggx_correlated(ndotv, ndotl, cc_alpha);
        let f_cc = f_schlick(vdoth, vec3<f32>(0.04)).x;
        let cc_spec = vec3<f32>(d_cc * v_cc * f_cc * clearcoat);
        total = total * (1.0 - clearcoat * f_cc) + cc_spec;
    }

    return total * radiance * ndotl;
}

@vertex
fn vs_main(in: VertexIn) -> VertexOut {
    var pos = in.position;
    var norm = normalize(in.normal);

    if (u.mode_params.x > 0.5) {
        let t = u.pbr_params.z * max(u.mode_params.y, 0.05);
        let seed_phase = u.pbr_params.w * TAU;
        let turb = clamp(u.fluid_params.x, 0.0, 1.0);
        let visc = clamp(u.fluid_params.y, 0.0, 1.0);
        let freq = mix(1.4, 5.2, turb);
        let damp = mix(1.35, 0.35, visc);
        let wave = sin(pos.x * freq + t * 1.8 * damp + seed_phase) * cos(pos.y * (freq * 0.87) - t * 1.3 * damp);
        let disp = wave * 0.055 * (0.2 + turb * 1.15) * (0.4 + u.mode_params.z * 0.8);
        pos += norm * disp;
        norm = normalize(norm + vec3<f32>(
            wave * 0.24 * (0.3 + turb),
            cos(pos.x * freq * 0.75 + t * damp) * 0.16 * (0.3 + turb),
            0.0,
        ));
    }

    var out: VertexOut;
    out.world_pos = pos;
    out.world_norm = norm;
    out.uv = in.uv;
    out.v_meta = in.v_meta;
    out.clip_pos = u.view_proj * vec4<f32>(pos, 1.0);
    return out;
}

fn hash31(p: vec3<f32>) -> f32 {
    var p3 = fract(p * 0.1031);
    p3 += vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
    return fract((p3.x + p3.y) * p3.z);
}

fn value_noise3(p: vec3<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (vec3<f32>(3.0) - 2.0 * f);

    let n000 = hash31(i + vec3<f32>(0.0, 0.0, 0.0));
    let n100 = hash31(i + vec3<f32>(1.0, 0.0, 0.0));
    let n010 = hash31(i + vec3<f32>(0.0, 1.0, 0.0));
    let n110 = hash31(i + vec3<f32>(1.0, 1.0, 0.0));
    let n001 = hash31(i + vec3<f32>(0.0, 0.0, 1.0));
    let n101 = hash31(i + vec3<f32>(1.0, 0.0, 1.0));
    let n011 = hash31(i + vec3<f32>(0.0, 1.0, 1.0));
    let n111 = hash31(i + vec3<f32>(1.0, 1.0, 1.0));

    let nx00 = mix(n000, n100, u.x);
    let nx10 = mix(n010, n110, u.x);
    let nx01 = mix(n001, n101, u.x);
    let nx11 = mix(n011, n111, u.x);
    let nxy0 = mix(nx00, nx10, u.y);
    let nxy1 = mix(nx01, nx11, u.y);
    return mix(nxy0, nxy1, u.z);
}

// Per-pixel analytic liquid ripple normal gradient for Cyberslop / Dichroic Oil / Acid Foil / Smoked Quartz
fn fluid_ripple_grad(p: vec3<f32>, t: f32, seed_phase: f32, turb: f32, visc: f32) -> vec2<f32> {
    let freq = mix(2.2, 6.8, turb);
    let speed = mix(1.4, 0.45, visc);
    let w1x = p.x * freq + t * 1.1 * speed + seed_phase;
    let w1y = p.y * (freq * 0.92) - t * 0.85 * speed + seed_phase * 0.7;
    let w2x = (p.x * 0.72 + p.y * 0.68) * (freq * 1.75) - t * 1.45 * speed + seed_phase * 1.3;
    let w2y = (p.y * 0.75 - p.x * 0.65) * (freq * 1.65) + t * 1.2 * speed;

    let gx = cos(w1x) * cos(w1y) * 0.68 + cos(w2x) * sin(w2y) * 0.45;
    let gy = -sin(w1x) * sin(w1y) * 0.68 + sin(w2x) * cos(w2y) * 0.45;
    let amp = mix(0.22, 0.62, turb) * mix(1.15, 0.62, visc * 0.6);
    return vec2<f32>(gx, gy) * amp;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    var N = normalize(in.world_norm);
    let V = normalize(u.camera_pos.xyz - in.world_pos);
    let exposure = pow(2.0, u.pbr_params.y);

    // Resolve per-region material overrides (0=front_cap, 1=bevel, 2=side_wall, 3=back_cap)
    let region_id = u32(round(in.v_meta.x));
    var albedo_srgb = u.base_color.rgb;
    var metalness = clamp(u.base_color.a, 0.0, 1.0);
    var roughness = clamp(u.pbr_params.x, 0.045, 1.0);
    var emissive = 0.0;

    if ((region_id == 0u || region_id == 3u) && u.cap_pbr.z > 0.5) {
        albedo_srgb = u.cap_color.rgb;
        metalness = clamp(u.cap_color.a, 0.0, 1.0);
        roughness = clamp(u.cap_pbr.x, 0.045, 1.0);
        emissive = max(u.cap_pbr.y, 0.0);
    } else if (region_id == 1u && u.bevel_pbr.z > 0.5) {
        albedo_srgb = u.bevel_color.rgb;
        metalness = clamp(u.bevel_color.a, 0.0, 1.0);
        roughness = clamp(u.bevel_pbr.x, 0.045, 1.0);
        emissive = max(u.bevel_pbr.y, 0.0);
    } else if (region_id == 2u && u.side_pbr.z > 0.5) {
        albedo_srgb = u.side_color.rgb;
        metalness = clamp(u.side_color.a, 0.0, 1.0);
        roughness = clamp(u.side_pbr.x, 0.045, 1.0);
        emissive = max(u.side_pbr.y, 0.0);
    }

    var albedo = srgb_to_linear(albedo_srgb);
    let rim_lin = srgb_to_linear(u.rim_color.rgb);
    let rim_intensity = max(u.rim_color.a, 0.0);

    let clearcoat = clamp(u.pbr_ext.x, 0.0, 1.0);
    let cc_roughness = clamp(u.pbr_ext.y, 0.03, 1.0);
    let anisotropy = clamp(u.pbr_ext.z, 0.0, 1.0);
    let sheen = clamp(u.pbr_ext.w, 0.0, 1.0);

    let ior = clamp(u.optics.x, 1.0, 2.5);
    let env_intensity = max(u.optics.z, 0.0);
    let irid_strength = clamp(u.optics.w, 0.0, 2.0);
    let is_cyber = u.mode_params.x > 0.5;

    let base_tbn = build_tangent_frame(N, in.world_pos, in.uv);
    let T_base = base_tbn[0];
    let B_base = base_tbn[1];

    // Surface micro-sculpture per material regime so every preset has distinct tactile identity
    if (is_cyber) {
        let t = u.pbr_params.z * max(u.mode_params.y, 0.05);
        let turb = clamp(u.fluid_params.x, 0.0, 1.0);
        let visc = clamp(u.fluid_params.y, 0.0, 1.0);
        let grad = fluid_ripple_grad(in.world_pos, t, u.pbr_params.w * TAU, turb, visc);
        N = normalize(N + T_base * grad.x + B_base * grad.y);
    } else {
        // Subtle macro pillow crown on mirror-chrome & high-gloss caps so studio horizon bands sweep across letters
        if (region_id == 0u && ((metalness > 0.85 && roughness < 0.16) || clearcoat > 0.7)) {
            let crown_uv = (in.uv - vec2<f32>(0.5)) * 2.0;
            let crown_amt = select(0.14, 0.24, metalness > 0.85 && roughness < 0.16);
            N = normalize(N + vec3<f32>(crown_uv.x * crown_amt, crown_uv.y * crown_amt, 0.0));
        }

        // Visible brushed-metal grain grooves when anisotropy is active (e.g., Monolith Brass)
        if (anisotropy > 0.05) {
            let gy = in.world_pos.y * 85.0 + in.v_meta.y * 19.0;
            let gx = in.world_pos.x * 11.0;
            let brush1 = sin(gy + sin(gx) * 0.4);
            let brush2 = sin(gy * 2.35 + gx * 1.7);
            let groove = (brush1 * 0.65 + brush2 * 0.35);
            roughness = clamp(roughness + groove * 0.09 * anisotropy, 0.045, 1.0);
            N = normalize(N + B_base * (groove * 0.14 * anisotropy));
            albedo = albedo * (1.0 + groove * 0.07 * anisotropy);
        }

        // Tactile cast-concrete / cotton-paper grain on matte dielectrics (Brutalist Cast, Vellum Emboss)
        if (metalness < 0.15 && roughness > 0.58) {
            let grain_scale = select(28.0, 52.0, sheen > 0.2);
            let n_hi = value_noise3(in.world_pos * grain_scale);
            let n_lo = value_noise3(in.world_pos * (grain_scale * 0.35) + vec3<f32>(4.7, 1.9, 8.3));
            let bump = (n_hi * 0.6 + n_lo * 0.4) - 0.5;
            let bump_amp = (roughness - 0.55) * 0.32;
            N = normalize(N + (T_base * bump + B_base * (n_lo - 0.5)) * bump_amp);
            albedo = albedo * (1.0 + bump * 0.14);
        }
    }

    let ndotv = max(dot(N, V), 1e-4);

    // Physical dielectric F0 from IOR
    let ior_ratio = (ior - 1.0) / (ior + 1.0);
    let dielectric_f0 = clamp(ior_ratio * ior_ratio, 0.02, 0.16);
    var f0 = mix(vec3<f32>(dielectric_f0), albedo, metalness);

    // Physical thin-film spectral iridescence in Cyberslop mode
    if (is_cyber) {
        let t = u.pbr_params.z * max(u.mode_params.y, 0.05);
        let shift = u.mode_params.z;
        let irid_shift = u.fluid_params.w;
        let cos_theta_t = sqrt(max(1.0 - (1.0 - ndotv * ndotv) / (ior * ior), 0.01));
        let ripple_phase = sin(in.world_pos.x * 2.1 + in.world_pos.y * 1.7 + in.v_meta.y * 2.3 + t * 1.1 + u.pbr_params.w * TAU);
        let thickness = 280.0 + irid_shift * 115.0 + ripple_phase * (190.0 + shift * 260.0);
        let opd = 2.0 * ior * thickness * cos_theta_t;
        let film = thin_film_spectrum(opd);
        let irid_tint = mix(film, mix(film, rim_lin * 1.5, 0.38), shift);
        let irid_mix = clamp(irid_strength * 0.85, 0.0, 1.0);
        albedo = mix(albedo, mix(albedo * 0.35, irid_tint, 0.88), irid_mix * (0.45 + 0.55 * (1.0 - ndotv)));
        f0 = mix(f0, clamp(irid_tint * 1.05, vec3<f32>(0.04), vec3<f32>(1.0)), irid_mix * 0.78);
    }

    let diffuse_albedo = albedo * (1.0 - metalness);
    let alpha = max(roughness * roughness, 0.002);
    let cc_alpha = max(cc_roughness * cc_roughness, 0.001);
    let at = max(alpha * (1.0 + anisotropy * 0.92), 0.002);
    let ab = max(alpha * (1.0 - anisotropy * 0.78), 0.002);

    let T = normalize(T_base - N * dot(N, T_base));
    let B = normalize(cross(N, T));

    // Fdez-Aguera multiscatter energy compensation
    let dfg = env_brdf_approx(roughness, ndotv);
    let energy_comp = vec3<f32>(1.0) + f0 * (1.0 / max(dfg.x + dfg.y, 0.12) - 1.0);
    let sheen_color = mix(vec3<f32>(1.0), albedo, 0.35);

    // 3-softbox studio rig direct lights (key, fill, rim)
    let key_ang = u.light_params.x;
    let fill_ratio = clamp(u.light_params.y, 0.0, 2.0);
    let l1_dir = normalize(vec3<f32>(sin(key_ang) * 5.5, 4.2, cos(key_ang) * 5.2));
    let l2_dir = normalize(vec3<f32>(-sin(key_ang) * 4.8, 1.5, cos(key_ang) * 3.8));
    let l3_dir = normalize(vec3<f32>(0.0, 3.0, -3.5));

    let l1_rad = vec3<f32>(1.0, 0.95, 0.88) * 3.1;
    let l2_rad = vec3<f32>(0.68, 0.80, 1.0) * (2.2 * fill_ratio);
    let l3_rad = rim_lin * (rim_intensity * 2.1);

    var direct = eval_direct_light(N, V, T, B, l1_dir, l1_rad, diffuse_albedo, f0, energy_comp, alpha, anisotropy, at, ab, clearcoat, cc_alpha, sheen, sheen_color);
    direct += eval_direct_light(N, V, T, B, l2_dir, l2_rad, diffuse_albedo, f0, energy_comp, alpha, anisotropy, at, ab, clearcoat, cc_alpha, sheen, sheen_color);
    direct += eval_direct_light(N, V, T, B, l3_dir, l3_rad, diffuse_albedo, f0, energy_comp, alpha, anisotropy, at, ab, clearcoat, cc_alpha, sheen, sheen_color);

    // Procedural Studio Softbox IBL (E-44)
    var bent_n = N;
    if (anisotropy > 0.01) {
        let aniso_t = cross(B, V);
        let aniso_n = normalize(cross(aniso_t, B));
        bent_n = normalize(mix(N, aniso_n, anisotropy * clamp(roughness * 1.6, 0.0, 0.78)));
    }
    let R = reflect(-V, bent_n);
    let env_spec = sample_studio_env(R, roughness);
    let env_diff = sample_studio_env(N, 0.96);

    let f_ibl = f_schlick_roughness(ndotv, f0, roughness);
    let ibl_spec = env_spec * (f0 * dfg.x + vec3<f32>(dfg.y)) * energy_comp;
    let ibl_diff = env_diff * diffuse_albedo * (vec3<f32>(1.0) - f_ibl) * 0.62;
    var ibl = (ibl_diff + ibl_spec) * env_intensity;

    if (clearcoat > 0.005) {
        let R_cc = reflect(-V, N);
        let env_cc = sample_studio_env(R_cc, cc_roughness);
        let f_cc_ibl = f_schlick_roughness(ndotv, vec3<f32>(0.04), cc_roughness).x;
        ibl = ibl * (1.0 - clearcoat * f_cc_ibl) + env_cc * (clearcoat * f_cc_ibl * env_intensity * 1.35);
    }

    // Sculptural depth AO along extruded side walls so 3D slabs separate crisply from front caps
    let depth_t = clamp(in.v_meta.w, 0.0, 1.0);
    var cavity_ao = 1.0;
    if (region_id == 2u) {
        cavity_ao = mix(0.92, 0.56, depth_t);
    } else if (region_id == 1u) {
        cavity_ao = mix(1.06, 0.88, depth_t);
    }

    // Stylized refractive crystal/glass transmission (for Smoked Quartz & high-IOR low-metalness optics)
    let auto_glass = select(0.0, clamp((ior - 1.49) * 12.0, 0.0, 0.90) * (1.0 - metalness), is_cyber);
    let transmission = clamp(max(u.optics.y, auto_glass), 0.0, 0.95);
    var color_hdr = (direct + ibl) * cavity_ao;
    if (transmission > 0.01) {
        let eta_r = 1.0 / max(ior - 0.055, 1.01);
        let eta_g = 1.0 / max(ior, 1.01);
        let eta_b = 1.0 / max(ior + 0.055, 1.01);
        let refr_r = refract(-V, N, eta_r);
        let refr_g = refract(-V, N, eta_g);
        let refr_b = refract(-V, N, eta_b);
        let t_r = sample_studio_env(select(R, refr_r, dot(refr_r, refr_r) > 0.01), roughness * 0.25).r;
        let t_g = sample_studio_env(select(R, refr_g, dot(refr_g, refr_g) > 0.01), roughness * 0.25).g;
        let t_b = sample_studio_env(select(R, refr_b, dot(refr_b, refr_b) > 0.01), roughness * 0.25).b;
        let refr_env = vec3<f32>(t_r, t_g, t_b) * (env_intensity * 1.45);
        // Beer-Lambert thickness absorption + internal edge caustic boost
        let thickness = 0.55 + (1.0 - abs(depth_t * 2.0 - 1.0)) * 0.95;
        let absorption = exp(-(vec3<f32>(1.0) - clamp(albedo * 1.35, vec3<f32>(0.08), vec3<f32>(0.98))) * thickness * 1.15);
        let glass_f = f_schlick(ndotv, vec3<f32>(max(dielectric_f0, 0.06)));
        let internal_caustic = pow(1.0 - ndotv, 2.2) * rim_lin * 0.95;
        let glass_col = refr_env * absorption * (vec3<f32>(1.0) - glass_f)
            + env_spec * glass_f * (env_intensity * 1.8)
            + direct * 1.15
            + internal_caustic;
        color_hdr = mix(color_hdr, glass_col, transmission);
    }

    // Grazing studio rim kicker & per-region emissive accent
    let fresnel_exp = clamp(u.fluid_params.z, 0.6, 8.0);
    let rim_fresnel = pow(1.0 - ndotv, fresnel_exp);
    let rim_kicker = rim_lin * rim_intensity * rim_fresnel * (0.34 + select(0.0, 0.65, is_cyber));
    let emit = albedo * emissive * 3.4;

    let hdr = (color_hdr + rim_kicker + emit) * exposure;
    let hdr_enc = max(u.light_params.w, 0.01);
    return vec4<f32>(max(hdr, vec3<f32>(0.0)) * hdr_enc, 1.0);
}

struct BgVertOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_bg(@builtin(vertex_index) idx: u32) -> BgVertOut {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -3.0),
        vec2<f32>(-1.0, 1.0),
        vec2<f32>(3.0, 1.0),
    );
    let p = positions[idx];
    var out: BgVertOut;
    out.clip_pos = vec4<f32>(p, 0.9999, 1.0);
    out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

@fragment
fn fs_bg(in: BgVertOut) -> @location(0) vec4<f32> {
    let mode = u32(round(u.mode_params.w));
    let hdr_enc = max(u.light_params.w, 0.01);
    let centered = in.uv - vec2<f32>(0.5);
    let radial = clamp(1.0 - dot(centered, centered) * 2.2, 0.0, 1.0);
    let shadow_pool = exp(-dot((in.uv - vec2<f32>(0.52, 0.56)) * vec2<f32>(1.5, 2.3), (in.uv - vec2<f32>(0.52, 0.56)) * vec2<f32>(1.5, 2.3)));

    // Darkroom Slate with subtle studio cyclorama key pool
    let slate_base = vec3<f32>(0.058, 0.060, 0.075);
    let slate_lit = vec3<f32>(0.112, 0.115, 0.142);
    var lin = srgb_to_linear(mix(slate_base, slate_lit, radial * 0.72));

    if (mode == 2u) {
        // Warm Proof #F2F0EA with soft studio paper lighting & gentle cast shadow under specimen
        let paper = mix(vec3<f32>(0.885, 0.872, 0.842), vec3<f32>(0.962, 0.953, 0.928), radial);
        let cast_sh = mix(paper, paper * vec3<f32>(0.83, 0.815, 0.79), shadow_pool * 0.42);
        lin = srgb_to_linear(cast_sh);
    } else if (mode == 4u) {
        // Chroma Green #00B140 (flat for clean keying)
        lin = srgb_to_linear(vec3<f32>(0.0, 0.694, 0.251));
    } else if (mode == 3u) {
        // Studio Grid #0E0E12 with crisp darkroom registration lines
        let gx = fract(in.clip_pos.x / 40.0);
        let gy = fract(in.clip_pos.y / 40.0);
        let line = select(0.0, 1.0, gx < 0.025 || gy < 0.025);
        let base = mix(vec3<f32>(0.045, 0.047, 0.062), vec3<f32>(0.078, 0.082, 0.104), radial);
        let grid = vec3<f32>(0.165, 0.175, 0.205);
        lin = srgb_to_linear(mix(base, grid, line * 0.65));
    } else if (mode == 5u) {
        // Void Black #0B0B0D with faint atmospheric studio lift behind the silhouette
        let void_c = mix(vec3<f32>(0.032, 0.033, 0.040), vec3<f32>(0.068, 0.070, 0.086), radial * 0.65);
        lin = srgb_to_linear(void_c);
    } else if (mode == 0u) {
        // Checkerboard alpha preview
        let cx = u32(floor(in.clip_pos.x / 16.0));
        let cy = u32(floor(in.clip_pos.y / 16.0));
        let even = ((cx + cy) & 1u) == 0u;
        let c = select(0.11, 0.16, even);
        lin = srgb_to_linear(vec3<f32>(c, c, c + 0.015));
    }
    return vec4<f32>(lin * hdr_enc, 1.0);
}
