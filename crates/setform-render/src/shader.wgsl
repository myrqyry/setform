struct Uniforms {
    view_proj: mat4x4<f32>,
    camera_pos: vec4<f32>,
    base_color: vec4<f32>,      // rgb = color, a = metalness
    pbr_params: vec4<f32>,      // x = roughness, y = exposure_ev, z = time, w = seed_norm
    mode_params: vec4<f32>,     // x = mode (0=std3d, 1=cyber), y = flow_speed, z = chromatic_shift, w = backdrop_mode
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
        let wave = sin(pos.x * 3.1 + t * 1.8 + seed_phase) * cos(pos.y * 2.7 - t * 1.3);
        let disp = wave * 0.045 * (0.4 + u.mode_params.z);
        pos += norm * disp;
        norm = normalize(norm + vec3<f32>(wave * 0.18, cos(pos.x * 2.3 + t) * 0.12, 0.0));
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

    // 3-softbox studio rig
    let l1_dir = normalize(vec3<f32>(3.2, 4.0, 4.5));
    let l2_dir = normalize(vec3<f32>(-3.8, 1.5, 3.0));
    let l3_dir = normalize(vec3<f32>(0.0, 3.0, -3.5));

    let l1_col = vec3<f32>(1.0, 0.96, 0.92) * 2.4;
    let l2_col = vec3<f32>(0.76, 0.84, 1.0) * 1.0;
    let l3_col = vec3<f32>(1.0, 0.45, 0.22) * 1.8;

    let shininess = mix(96.0, 10.0, roughness);
    let ndl1 = max(dot(N, l1_dir), 0.0);
    let ndl2 = max(dot(N, l2_dir), 0.0);
    let ndl3 = max(dot(N, l3_dir), 0.0);

    let spec1 = pow(max(dot(N, normalize(l1_dir + V)), 0.0), shininess);
    let spec2 = pow(max(dot(N, normalize(l2_dir + V)), 0.0), shininess * 0.6);
    let spec3 = pow(max(dot(N, normalize(l3_dir + V)), 0.0), shininess * 0.4);

    let fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

    var albedo = u.base_color.rgb;
    if (u.mode_params.x > 0.5) {
        let t = u.pbr_params.z * max(u.mode_params.y, 0.05);
        let shift = u.mode_params.z * 2.2;
        let phase = fresnel * 4.5 + in.world_pos.x * 0.7 + in.world_pos.y * 0.5 + t * 0.9 + u.pbr_params.w * 6.283;
        let irid = 0.5 + 0.5 * cos(phase + vec3<f32>(0.0, 2.094 + shift * 0.35, 4.188 - shift * 0.35));
        albedo = mix(vec3<f32>(0.18, 0.19, 0.24), irid, 0.68 + fresnel * 0.32);
    }

    let diffuse = albedo * (1.0 - metalness * 0.75) * (ndl1 * l1_col + ndl2 * l2_col + ndl3 * l3_col * 0.5);
    let spec_tint = mix(vec3<f32>(0.95), albedo, metalness);
    let specular = spec_tint * (spec1 * l1_col + spec2 * l2_col * 0.65 + spec3 * l3_col * 0.9) * (0.35 + (1.0 - roughness) * 0.9);
    let ambient = albedo * vec3<f32>(0.12, 0.12, 0.15) * 0.65;
    let rim = l3_col * fresnel * (0.28 + u.mode_params.x * 0.55);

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
