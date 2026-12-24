struct Uniforms {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    base_color: vec4<f32>,      // rgb = color, a = metalness
    pbr_params: vec4<f32>,      // x = roughness, y = exposure_ev, z = time, w = seed_norm
    mode_params: vec4<f32>,     // x = mode (0=std3d, 1=cyber), y = flow_speed, z = chromatic_shift, w = backdrop_mode
    rim_color: vec4<f32>,       // rgb = custom rim/accent color, a = rim intensity
    fluid_params: vec4<f32>,    // x = turbulence, y = viscosity, z = fresnel_exp, w = iridescence_shift
    light_params: vec4<f32>,    // x = key_angle_rad, y = fill_ratio, z/w = reserved
};

@group(0) @binding(0)
var<uniform> u: Uniforms;

struct VertexIn {
    @location(0) position: vec3<f32>,
    @location(1) normal: vec3<f32>,
};

struct VertexOut {
    @builtin(position) clip_pos: vec4<f32>,
    @location(0) world_pos: vec3<f32>,
    @location(1) world_norm: vec3<f32>,
};

fn agx_tonemap(color: vec3<f32>) -> vec3<f32> {
    let x = max(color, vec3<f32>(0.0));
    let m = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    return clamp(m, vec3<f32>(0.0), vec3<f32>(1.0));
}

@vertex
fn vs_main(in: VertexIn) -> VertexOut {
    var pos = in.position;
    var norm = normalize(in.normal);

    if (u.mode_params.x > 0.5) {
        let t = u.pbr_params.z * max(u.mode_params.y, 0.05);
        let seed_phase = u.pbr_params.w * 6.283185;
        let turb = clamp(u.fluid_params.x, 0.0, 1.0);
        let visc = clamp(u.fluid_params.y, 0.0, 1.0);
        let freq = mix(1.4, 5.2, turb);
        let damp = mix(1.35, 0.35, visc);
        let wave = sin(pos.x * freq + t * 1.8 * damp + seed_phase) * cos(pos.y * (freq * 0.87) - t * 1.3 * damp);
        let disp = wave * 0.055 * (0.2 + turb * 1.15) * (0.4 + u.mode_params.z * 0.8);
        pos += norm * disp;
        norm = normalize(norm + vec3<f32>(wave * 0.24 * (0.3 + turb), cos(pos.x * freq * 0.75 + t * damp) * 0.16 * (0.3 + turb), 0.0));
    }

    var out: VertexOut;
    out.world_pos = pos;
    out.world_norm = norm;
    out.clip_pos = u.view_proj * vec4<f32>(pos, 1.0);
    return out;
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4<f32> {
    let N = normalize(in.world_norm);
    let V = normalize(u.camera_pos.xyz - in.world_pos);
    let metalness = clamp(u.base_color.a, 0.0, 1.0);
    let roughness = clamp(u.pbr_params.x, 0.05, 1.0);
    let exposure = pow(2.0, u.pbr_params.y * 0.5);

    // 3-softbox studio rig with live key angle & fill ratio
    let key_ang = u.light_params.x;
    let fill_ratio = clamp(u.light_params.y, 0.0, 2.0);
    let l1_dir = normalize(vec3<f32>(sin(key_ang) * 5.5, 4.0, cos(key_ang) * 5.5));
    let l2_dir = normalize(vec3<f32>(-sin(key_ang) * 4.8, 1.5, cos(key_ang) * 3.8));
    let l3_dir = normalize(vec3<f32>(0.0, 3.0, -3.5));

    let l1_col = vec3<f32>(1.0, 0.96, 0.92) * 2.35;
    let l2_col = vec3<f32>(0.76, 0.84, 1.0) * (2.35 * fill_ratio);
    let rim_col = u.rim_color.rgb * max(u.rim_color.a, 0.0);

    let shininess = mix(112.0, 8.0, roughness);
    let ndl1 = max(dot(N, l1_dir), 0.0);
    let ndl2 = max(dot(N, l2_dir), 0.0);
    let ndl3 = max(dot(N, l3_dir), 0.0);

    let spec1 = pow(max(dot(N, normalize(l1_dir + V)), 0.0), shininess);
    let spec2 = pow(max(dot(N, normalize(l2_dir + V)), 0.0), shininess * 0.65);
    let spec3 = pow(max(dot(N, normalize(l3_dir + V)), 0.0), shininess * 0.45);

    let fresnel_exp = clamp(u.fluid_params.z, 0.6, 8.0);
    let fresnel = pow(1.0 - max(dot(N, V), 0.0), fresnel_exp);

    var albedo = u.base_color.rgb;
    if (u.mode_params.x > 0.5) {
        let t = u.pbr_params.z * max(u.mode_params.y, 0.05);
        let shift = u.mode_params.z;
        let irid_shift = u.fluid_params.w;
        let phase = fresnel * irid_shift + in.world_pos.x * 0.65 + in.world_pos.y * 0.45 + t * 0.85 + u.pbr_params.w * 6.283;
        let irid = mix(u.base_color.rgb, u.rim_color.rgb, 0.5 + 0.5 * cos(phase + shift * 2.2));
        albedo = mix(u.base_color.rgb * 0.72, irid, 0.58 + fresnel * 0.42);
    }

    let diffuse = albedo * (1.0 - metalness * 0.78) * (ndl1 * l1_col + ndl2 * l2_col + ndl3 * rim_col * 0.45);
    let spec_tint = mix(vec3<f32>(0.96), albedo, metalness);
    let specular = spec_tint * (spec1 * l1_col + spec2 * l2_col * 0.65 + spec3 * rim_col * 0.85) * (0.3 + (1.0 - roughness) * 0.95);
    let ambient = albedo * vec3<f32>(0.16, 0.16, 0.19) * 0.75;
    let rim = rim_col * fresnel * (0.35 + u.mode_params.x * 0.5);

    let hdr = (ambient + diffuse + specular + rim) * exposure;
    let mapped = agx_tonemap(hdr);
    return vec4<f32>(mapped, 1.0);
}

@vertex
fn vs_bg(@builtin(vertex_index) idx: u32) -> @builtin(position) vec4<f32> {
    var positions = array<vec2<f32>, 3>(
        vec2<f32>(-1.0, -3.0),
        vec2<f32>(-1.0, 1.0),
        vec2<f32>(3.0, 1.0),
    );
    return vec4<f32>(positions[idx], 0.9999, 1.0);
}

@fragment
fn fs_bg(@builtin(position) frag_coord: vec4<f32>) -> @location(0) vec4<f32> {
    let mode = u32(round(u.mode_params.w));
    if (mode == 2u) {
        // Paper White #F2F0EA
        return vec4<f32>(0.949, 0.941, 0.918, 1.0);
    }
    if (mode == 3u) {
        // Chroma Green #00B140
        return vec4<f32>(0.0, 0.694, 0.251, 1.0);
    }
    if (mode == 0u) {
        // Checkerboard alpha
        let cx = u32(floor(frag_coord.x / 16.0));
        let cy = u32(floor(frag_coord.y / 16.0));
        let even = ((cx + cy) & 1u) == 0u;
        let c = select(0.11, 0.16, even);
        return vec4<f32>(c, c, c + 0.015, 1.0);
    }
    // Matte dark studio
    return vec4<f32>(0.062, 0.062, 0.078, 1.0);
}
