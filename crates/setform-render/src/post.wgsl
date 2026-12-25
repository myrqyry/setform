struct PostUniforms {
    texel_size: vec4<f32>,    // x = 1/src_w, y = 1/src_h, z = spread, w = hdr_decode_scale
    bloom_params: vec4<f32>,  // x = threshold, y = intensity, z = halation, w = bloom_enabled
    film_params: vec4<f32>,   // x = grain_strength, y = vignette, z = chromatic_aberration, w = time_s
    output_params: vec4<f32>, // x = output_is_srgb, y = transparent_bg, z = seed_norm, w = hdr_encode_scale
};

@group(0) @binding(0)
var<uniform> pu: PostUniforms;
@group(0) @binding(1)
var src_tex: texture_2d<f32>;
@group(0) @binding(2)
var aux_tex: texture_2d<f32>;
@group(0) @binding(3)
var post_sampler: sampler;

struct PostVertOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) uv: vec2<f32>,
};

@vertex
fn vs_post(@builtin(vertex_index) idx: u32) -> PostVertOut {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -3.0),
        vec2<f32>(-1.0, 1.0),
        vec2<f32>(3.0, 1.0),
    );
    let p = positions[idx];
    var out: PostVertOut;
    out.clip_pos = vec4<f32>(p, 0.0, 1.0);
    out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
    return out;
}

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

fn hash12(p: vec2<f32>) -> f32 {
    var p3 = fract(vec3<f32>(p.x, p.y, p.x) * 0.1031);
    p3 += vec3<f32>(dot(p3, p3.yzx + vec3<f32>(33.33)));
    return fract((p3.x + p3.y) * p3.z);
}

// Genuine Troy Sobotka AgX tone mapper returning display-referred sRGB [0..1]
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

fn agx_tonemap_display(color: vec3<f32>) -> vec3<f32> {
    let c = max(color, vec3<f32>(0.0));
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

    // Darkroom Punchy look
    let luma = dot(val, vec3<f32>(0.2126, 0.7152, 0.0722));
    val = pow(max(val, vec3<f32>(0.0)), vec3<f32>(1.16));
    val = clamp(vec3<f32>(luma) + (val - vec3<f32>(luma)) * 1.15, vec3<f32>(0.0), vec3<f32>(1.0));

    let outset = vec3<f32>(
        dot(vec3<f32>(1.19687901, -0.09802088, -0.09902974), val),
        dot(vec3<f32>(-0.05289685, 1.15190313, -0.09896118), val),
        dot(vec3<f32>(-0.05297164, -0.09804345, 1.15107367), val),
    );
    return clamp(outset, vec3<f32>(0.0), vec3<f32>(1.0));
}

fn soft_threshold(hdr: vec3<f32>, threshold: f32) -> vec3<f32> {
    let br = max(hdr.r, max(hdr.g, hdr.b));
    let knee = max(threshold * 0.45, 0.15);
    let soft = clamp(br - threshold + knee, 0.0, 2.0 * knee);
    let soft_contrib = (soft * soft) / max(4.0 * knee, 1e-5);
    let contrib = max(soft_contrib, br - threshold) / max(br, 1e-5);
    return hdr * max(contrib, 0.0);
}

// Pass A: Bright-pass extraction + 5-tap Kawase downsample
@fragment
fn fs_bright_down(in: PostVertOut) -> @location(0) vec4<f32> {
    let d = pu.texel_size.xy * pu.texel_size.z;
    let dec = pu.texel_size.w;
    let enc = pu.output_params.w;
    let th = pu.bloom_params.x;

    let c0 = textureSample(src_tex, post_sampler, in.uv);
    let c1 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x, -d.y));
    let c2 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x, -d.y));
    let c3 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x, d.y));
    let c4 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x, d.y));

    let b0 = soft_threshold(c0.rgb * dec * c0.a, th);
    let b1 = soft_threshold(c1.rgb * dec * c1.a, th);
    let b2 = soft_threshold(c2.rgb * dec * c2.a, th);
    let b3 = soft_threshold(c3.rgb * dec * c3.a, th);
    let b4 = soft_threshold(c4.rgb * dec * c4.a, th);

    let sum = b0 * 0.5 + (b1 + b2 + b3 + b4) * 0.125;
    return vec4<f32>(sum * enc, 1.0);
}

// Pass B: Dual-Kawase 5-tap downsample
@fragment
fn fs_kawase_down(in: PostVertOut) -> @location(0) vec4<f32> {
    let d = pu.texel_size.xy * pu.texel_size.z;
    let c0 = textureSample(src_tex, post_sampler, in.uv).rgb;
    let c1 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x, -d.y)).rgb;
    let c2 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x, -d.y)).rgb;
    let c3 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x, d.y)).rgb;
    let c4 = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x, d.y)).rgb;
    let sum = c0 * 0.5 + (c1 + c2 + c3 + c4) * 0.125;
    return vec4<f32>(sum, 1.0);
}

// Pass C: Dual-Kawase tent upsample blended with higher-resolution `aux_tex`
@fragment
fn fs_kawase_up(in: PostVertOut) -> @location(0) vec4<f32> {
    let d = pu.texel_size.xy * pu.texel_size.z;
    let a = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x * 2.0, 0.0)).rgb;
    let b = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x, d.y)).rgb * 2.0;
    let c = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(0.0, d.y * 2.0)).rgb;
    let e = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x, d.y)).rgb * 2.0;
    let f = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x * 2.0, 0.0)).rgb;
    let g = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(d.x, -d.y)).rgb * 2.0;
    let h = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(0.0, -d.y * 2.0)).rgb;
    let i = textureSample(src_tex, post_sampler, in.uv + vec2<f32>(-d.x, -d.y)).rgb * 2.0;

    let up = (a + b + c + e + f + g + h + i) / 12.0;
    let base = textureSample(aux_tex, post_sampler, in.uv).rgb;
    return vec4<f32>(base * 0.55 + up * 0.72, 1.0);
}

// Pass D: Final Darkroom HDR Composite (Bloom + Halation + Chromatic Fringe + AgX + Vignette + Grain)
@fragment
fn fs_composite(in: PostVertOut) -> @location(0) vec4<f32> {
    let dec = pu.texel_size.w;
    let bloom_int = pu.bloom_params.y;
    let halation = pu.bloom_params.z;
    let bloom_on = pu.bloom_params.w > 0.5;

    let grain_amt = pu.film_params.x;
    let vig_amt = pu.film_params.y;
    let ca_amt = pu.film_params.z;
    let time_s = pu.film_params.w;

    let out_srgb = pu.output_params.x > 0.5;
    let trans_bg = pu.output_params.y > 0.5;
    let seed_n = pu.output_params.z;

    let centered = in.uv - vec2<f32>(0.5);
    let r2 = dot(centered, centered) * 4.0;
    let ca_offset = centered * (ca_amt * 0.0085 * r2);

    // Sample scene HDR with optional subtle radial RGB chromatic fringe (uniform control flow)
    let scene_center = textureSample(src_tex, post_sampler, in.uv);
    let scene_r = textureSample(src_tex, post_sampler, clamp(in.uv + ca_offset, vec2<f32>(0.0), vec2<f32>(1.0)));
    let scene_b = textureSample(src_tex, post_sampler, clamp(in.uv - ca_offset, vec2<f32>(0.0), vec2<f32>(1.0)));
    let scene_rgb = select(
        scene_center.rgb,
        vec3<f32>(scene_r.r, scene_center.g, scene_b.b),
        ca_amt > 0.001 && !trans_bg,
    ) * dec;
    let scene_a = clamp(scene_center.a, 0.0, 1.0);

    // Sample Kawase bloom & shifted halation
    let bloom_raw = textureSample(aux_tex, post_sampler, in.uv).rgb * dec;
    let hal_raw = textureSample(aux_tex, post_sampler, clamp(in.uv + vec2<f32>(pu.texel_size.x * 3.0, 0.0), vec2<f32>(0.0), vec2<f32>(1.0))).rgb * dec;
    let bloom_rgb = select(vec3<f32>(0.0), bloom_raw, bloom_on);
    let hal_rgb = select(
        vec3<f32>(0.0),
        max(hal_raw - vec3<f32>(0.08), vec3<f32>(0.0)) * vec3<f32>(1.0, 0.26, 0.05) * (halation * 1.45),
        bloom_on && halation > 0.001,
    );

    var hdr = scene_rgb + bloom_rgb * bloom_int + hal_rgb;
    var out_a = 1.0;

    if (trans_bg) {
        let glow_energy = max(
            max(bloom_rgb.r, max(bloom_rgb.g, bloom_rgb.b)) * bloom_int,
            max(hal_rgb.r, max(hal_rgb.g, hal_rgb.b)),
        );
        let halo_a = clamp(glow_energy * 0.85, 0.0, 1.0);
        out_a = clamp(max(scene_a, halo_a), 0.0, 1.0);
        if (out_a < 1e-4) {
            return vec4<f32>(0.0, 0.0, 0.0, 0.0);
        }
        // Keep straight-alpha bloom halos vivid instead of darkening against empty black
        if (scene_a < 0.99) {
            hdr = hdr / max(out_a, 0.08);
        }
    }

    var display = agx_tonemap_display(hdr);

    if (!trans_bg) {
        // Darkroom optical vignette
        let vig = 1.0 - vig_amt * smoothstep(0.32, 1.38, r2);
        display = display * clamp(vig, 0.15, 1.0);
    }

    // Subtle deterministic darkroom film grain
    let g_noise = hash12(in.clip_pos.xy + vec2<f32>(fract(time_s * 13.7 + seed_n * 97.3) * 251.0, seed_n * 419.0)) - 0.5;
    let grain_mask = select(1.0, scene_a, trans_bg);
    display = clamp(display + vec3<f32>(g_noise * grain_amt * 0.42 * grain_mask), vec3<f32>(0.0), vec3<f32>(1.0));

    let final_rgb = select(display, srgb_to_linear(display), out_srgb);
    return vec4<f32>(final_rgb, out_a);
}
