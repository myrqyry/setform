use std::future::Future;
use std::pin::Pin;
use std::sync::{Arc, Mutex};
use std::task::{Context, Poll, Waker};

use bytemuck::{Pod, Zeroable};
use wgpu::util::DeviceExt;

use crate::env::{bake_studio_env, StudioEnvPreset, ENV_HEIGHT, ENV_MIP_COUNT, ENV_WIDTH};

#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct GpuVertex {
    pub position: [f32; 3],
    pub normal: [f32; 3],
    pub uv: [f32; 2],
    pub meta: [f32; 4],
}

#[derive(Debug, Clone, Copy)]
pub struct RegionMaterialParams {
    pub enabled: bool,
    pub color: [f32; 3],
    pub metalness: f32,
    pub roughness: f32,
    pub emissive: f32,
}

impl Default for RegionMaterialParams {
    fn default() -> Self {
        Self {
            enabled: false,
            color: [0.929, 0.922, 0.894],
            metalness: 0.72,
            roughness: 0.24,
            emissive: 0.0,
        }
    }
}

#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct ViewportUniforms {
    pub view_proj: [[f32; 4]; 4],
    pub camera_pos: [f32; 4],
    pub base_color: [f32; 4],
    pub pbr_params: [f32; 4],
    pub mode_params: [f32; 4],
    pub rim_color: [f32; 4],
    pub fluid_params: [f32; 4],
    pub light_params: [f32; 4], // x = key_angle_rad, y = fill_ratio, z = max_env_mip, w = hdr_encode_scale
    pub pbr_ext: [f32; 4],      // clearcoat, clearcoat_roughness, anisotropy, sheen
    pub optics: [f32; 4],       // ior, transmission, env_intensity, iridescence
    pub cap_color: [f32; 4],
    pub cap_pbr: [f32; 4],
    pub bevel_color: [f32; 4],
    pub bevel_pbr: [f32; 4],
    pub side_color: [f32; 4],
    pub side_pbr: [f32; 4],
}

#[repr(C)]
#[derive(Debug, Clone, Copy, Pod, Zeroable)]
pub struct PostUniforms {
    pub texel_size: [f32; 4],    // 1/src_w, 1/src_h, spread, hdr_decode_scale
    pub bloom_params: [f32; 4],  // threshold, intensity, halation, bloom_enabled
    pub film_params: [f32; 4],   // grain_strength, vignette, chromatic_aberration, time_s
    pub output_params: [f32; 4], // output_is_srgb, transparent_bg, seed_norm, hdr_encode_scale
}

#[derive(Debug, Clone, Copy)]
pub struct OrbitCamera {
    pub azimuth: f32,
    pub elevation: f32,
    pub distance: f32,
    pub fov_deg: f32,
    pub target_x: f32,
    pub target_y: f32,
}

impl Default for OrbitCamera {
    fn default() -> Self {
        Self {
            azimuth: 0.24,
            elevation: 0.14,
            distance: 4.8,
            fov_deg: 40.0,
            target_x: 0.0,
            target_y: 0.0,
        }
    }
}

impl OrbitCamera {
    pub fn eye_position(&self) -> [f32; 3] {
        let el = self.elevation.clamp(-1.396, 1.396);
        let d = self.distance.clamp(1.6, 18.0);
        let ce = el.cos();
        [
            self.target_x + d * ce * self.azimuth.sin(),
            self.target_y + d * el.sin(),
            d * ce * self.azimuth.cos(),
        ]
    }

    pub fn view_proj(&self, aspect: f32) -> [[f32; 4]; 4] {
        let eye = self.eye_position();
        let target = [self.target_x, self.target_y, 0.0];
        let up = [0.0f32, 1.0, 0.0];
        let view = look_at_rh(eye, target, up);
        let proj = perspective_rh(
            self.fov_deg.clamp(20.0, 90.0).to_radians(),
            aspect.max(0.1),
            0.1,
            100.0,
        );
        mul_mat4(proj, view)
    }
}

fn sub3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
}

fn cross3(a: [f32; 3], b: [f32; 3]) -> [f32; 3] {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

fn dot3(a: [f32; 3], b: [f32; 3]) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn norm3(a: [f32; 3]) -> [f32; 3] {
    let l = dot3(a, a).sqrt().max(1e-6);
    [a[0] / l, a[1] / l, a[2] / l]
}

fn look_at_rh(eye: [f32; 3], center: [f32; 3], up: [f32; 3]) -> [[f32; 4]; 4] {
    let f = norm3(sub3(center, eye));
    let s = norm3(cross3(f, up));
    let u = cross3(s, f);
    [
        [s[0], u[0], -f[0], 0.0],
        [s[1], u[1], -f[1], 0.0],
        [s[2], u[2], -f[2], 0.0],
        [-dot3(s, eye), -dot3(u, eye), dot3(f, eye), 1.0],
    ]
}

fn perspective_rh(fov_y: f32, aspect: f32, z_near: f32, z_far: f32) -> [[f32; 4]; 4] {
    let f = 1.0 / (fov_y * 0.5).tan();
    let nf = 1.0 / (z_near - z_far);
    [
        [f / aspect, 0.0, 0.0, 0.0],
        [0.0, f, 0.0, 0.0],
        [0.0, 0.0, z_far * nf, -1.0],
        [0.0, 0.0, (z_far * z_near) * nf, 0.0],
    ]
}

fn mul_mat4(a: [[f32; 4]; 4], b: [[f32; 4]; 4]) -> [[f32; 4]; 4] {
    let mut out = [[0.0f32; 4]; 4];
    for c in 0..4 {
        for r in 0..4 {
            out[c][r] = (0..4).map(|k| a[k][r] * b[c][k]).sum();
        }
    }
    out
}

#[derive(Debug, Clone, Copy)]
pub struct ViewportParams {
    pub color: [f32; 3],
    pub metalness: f32,
    pub roughness: f32,
    pub clearcoat: f32,
    pub clearcoat_roughness: f32,
    pub anisotropy: f32,
    pub sheen: f32,
    pub env_intensity: f32,
    pub ior: f32,
    pub iridescence: f32,
    pub transmission: f32,
    pub exposure_ev: f32,
    pub seed_norm: f32,
    pub effect_mode: f32,
    pub flow_speed: f32,
    pub chromatic_shift: f32,
    pub backdrop_mode: f32,
    pub rim_color: [f32; 3],
    pub rim_intensity: f32,
    pub turbulence: f32,
    pub viscosity: f32,
    pub fresnel_exp: f32,
    pub iridescence_shift: f32,
    pub key_angle_deg: f32,
    pub fill_ratio: f32,
    pub bloom_enabled: bool,
    pub bloom_threshold: f32,
    pub bloom_intensity: f32,
    pub halation: f32,
    pub grain_strength: f32,
    pub vignette: f32,
    pub chromatic_aberration: f32,
    pub cap_material: RegionMaterialParams,
    pub bevel_material: RegionMaterialParams,
    pub side_material: RegionMaterialParams,
}

impl Default for ViewportParams {
    fn default() -> Self {
        Self {
            color: [0.929, 0.922, 0.894],
            metalness: 0.72,
            roughness: 0.24,
            clearcoat: 0.0,
            clearcoat_roughness: 0.08,
            anisotropy: 0.0,
            sheen: 0.15,
            env_intensity: 1.25,
            ior: 1.45,
            iridescence: 0.8,
            transmission: 0.0,
            exposure_ev: 0.1,
            seed_norm: 0.37,
            effect_mode: 0.0,
            flow_speed: 1.0,
            chromatic_shift: 0.35,
            backdrop_mode: 1.0,
            rim_color: [1.0, 0.45, 0.22],
            rim_intensity: 1.85,
            turbulence: 0.55,
            viscosity: 0.6,
            fresnel_exp: 2.8,
            iridescence_shift: 3.8,
            key_angle_deg: 36.0,
            fill_ratio: 0.45,
            bloom_enabled: true,
            bloom_threshold: 1.05,
            bloom_intensity: 0.24,
            halation: 0.14,
            grain_strength: 0.04,
            vignette: 0.22,
            chromatic_aberration: 0.0,
            cap_material: RegionMaterialParams::default(),
            bevel_material: RegionMaterialParams::default(),
            side_material: RegionMaterialParams::default(),
        }
    }
}

fn pack_region(r: &RegionMaterialParams) -> ([f32; 4], [f32; 4]) {
    (
        [r.color[0], r.color[1], r.color[2], r.metalness],
        [r.roughness, r.emissive, if r.enabled { 1.0 } else { 0.0 }, 0.0],
    )
}

struct PostPassUniformBuffers {
    bright: wgpu::Buffer,
    down1: wgpu::Buffer,
    down2: wgpu::Buffer,
    up1: wgpu::Buffer,
    up0: wgpu::Buffer,
    composite: wgpu::Buffer,
}

impl PostPassUniformBuffers {
    fn new(device: &wgpu::Device) -> Self {
        let zero = PostUniforms {
            texel_size: [0.0; 4],
            bloom_params: [0.0; 4],
            film_params: [0.0; 4],
            output_params: [0.0; 4],
        };
        let make = |label: &str| {
            device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
                label: Some(label),
                contents: bytemuck::bytes_of(&zero),
                usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
            })
        };
        Self {
            bright: make("setform_post_u_bright"),
            down1: make("setform_post_u_down1"),
            down2: make("setform_post_u_down2"),
            up1: make("setform_post_u_up1"),
            up0: make("setform_post_u_up0"),
            composite: make("setform_post_u_comp"),
        }
    }
}

struct HdrTargets {
    width: u32,
    height: u32,
    half_size: (u32, u32),
    quarter_size: (u32, u32),
    eighth_size: (u32, u32),
    scene_view: wgpu::TextureView,
    depth_view: wgpu::TextureView,
    bloom_down_views: [wgpu::TextureView; 3],
    bloom_up_views: [wgpu::TextureView; 2],
    bg_bright: wgpu::BindGroup,
    bg_down1: wgpu::BindGroup,
    bg_down2: wgpu::BindGroup,
    bg_up1: wgpu::BindGroup,
    bg_up0: wgpu::BindGroup,
    bg_composite: wgpu::BindGroup,
}

fn create_color_view(
    device: &wgpu::Device,
    label: &str,
    width: u32,
    height: u32,
    format: wgpu::TextureFormat,
) -> wgpu::TextureView {
    let tex = device.create_texture(&wgpu::TextureDescriptor {
        label: Some(label),
        size: wgpu::Extent3d {
            width: width.max(1),
            height: height.max(1),
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING,
        view_formats: &[],
    });
    tex.create_view(&wgpu::TextureViewDescriptor::default())
}

fn create_depth_view(device: &wgpu::Device, width: u32, height: u32) -> wgpu::TextureView {
    let tex = device.create_texture(&wgpu::TextureDescriptor {
        label: Some("setform_depth"),
        size: wgpu::Extent3d {
            width: width.max(1),
            height: height.max(1),
            depth_or_array_layers: 1,
        },
        mip_level_count: 1,
        sample_count: 1,
        dimension: wgpu::TextureDimension::D2,
        format: wgpu::TextureFormat::Depth24Plus,
        usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
        view_formats: &[],
    });
    tex.create_view(&wgpu::TextureViewDescriptor::default())
}

fn make_post_bind_group(
    device: &wgpu::Device,
    label: &str,
    layout: &wgpu::BindGroupLayout,
    uniform: &wgpu::Buffer,
    src_view: &wgpu::TextureView,
    aux_view: &wgpu::TextureView,
    sampler: &wgpu::Sampler,
) -> wgpu::BindGroup {
    device.create_bind_group(&wgpu::BindGroupDescriptor {
        label: Some(label),
        layout,
        entries: &[
            wgpu::BindGroupEntry {
                binding: 0,
                resource: uniform.as_entire_binding(),
            },
            wgpu::BindGroupEntry {
                binding: 1,
                resource: wgpu::BindingResource::TextureView(src_view),
            },
            wgpu::BindGroupEntry {
                binding: 2,
                resource: wgpu::BindingResource::TextureView(aux_view),
            },
            wgpu::BindGroupEntry {
                binding: 3,
                resource: wgpu::BindingResource::Sampler(sampler),
            },
        ],
    })
}

impl HdrTargets {
    fn new(
        device: &wgpu::Device,
        hdr_format: wgpu::TextureFormat,
        width: u32,
        height: u32,
        post_bgl: &wgpu::BindGroupLayout,
        post_sampler: &wgpu::Sampler,
        post_u: &PostPassUniformBuffers,
    ) -> Self {
        let w = width.max(1);
        let h = height.max(1);
        let half = ((w / 2).max(1), (h / 2).max(1));
        let quarter = ((half.0 / 2).max(1), (half.1 / 2).max(1));
        let eighth = ((quarter.0 / 2).max(1), (quarter.1 / 2).max(1));

        let scene_view = create_color_view(device, "setform_hdr_scene", w, h, hdr_format);
        let depth_view = create_depth_view(device, w, h);
        let d0 = create_color_view(device, "setform_bloom_d0", half.0, half.1, hdr_format);
        let d1 = create_color_view(device, "setform_bloom_d1", quarter.0, quarter.1, hdr_format);
        let d2 = create_color_view(device, "setform_bloom_d2", eighth.0, eighth.1, hdr_format);
        let u1 = create_color_view(device, "setform_bloom_u1", quarter.0, quarter.1, hdr_format);
        let u0 = create_color_view(device, "setform_bloom_u0", half.0, half.1, hdr_format);

        let bg_bright = make_post_bind_group(device, "bg_bright", post_bgl, &post_u.bright, &scene_view, &scene_view, post_sampler);
        let bg_down1 = make_post_bind_group(device, "bg_down1", post_bgl, &post_u.down1, &d0, &d0, post_sampler);
        let bg_down2 = make_post_bind_group(device, "bg_down2", post_bgl, &post_u.down2, &d1, &d1, post_sampler);
        let bg_up1 = make_post_bind_group(device, "bg_up1", post_bgl, &post_u.up1, &d2, &d1, post_sampler);
        let bg_up0 = make_post_bind_group(device, "bg_up0", post_bgl, &post_u.up0, &u1, &d0, post_sampler);
        let bg_composite = make_post_bind_group(device, "bg_comp", post_bgl, &post_u.composite, &scene_view, &u0, post_sampler);

        Self {
            width: w,
            height: h,
            half_size: half,
            quarter_size: quarter,
            eighth_size: eighth,
            scene_view,
            depth_view,
            bloom_down_views: [d0, d1, d2],
            bloom_up_views: [u0, u1],
            bg_bright,
            bg_down1,
            bg_down2,
            bg_up1,
            bg_up0,
            bg_composite,
        }
    }
}

struct MapState {
    result: Option<Result<(), wgpu::BufferAsyncError>>,
    waker: Option<Waker>,
}

struct MapFuture {
    state: Arc<Mutex<MapState>>,
}

impl Future for MapFuture {
    type Output = Result<(), wgpu::BufferAsyncError>;

    fn poll(self: Pin<&mut Self>, cx: &mut Context<'_>) -> Poll<Self::Output> {
        let mut guard = self.state.lock().expect("map state lock poisoned");
        if let Some(res) = guard.result.take() {
            Poll::Ready(res)
        } else {
            guard.waker = Some(cx.waker().clone());
            Poll::Pending
        }
    }
}

pub struct WgpuViewport {
    surface: wgpu::Surface<'static>,
    device: wgpu::Device,
    queue: wgpu::Queue,
    config: wgpu::SurfaceConfiguration,
    hdr_format: wgpu::TextureFormat,
    hdr_encode_scale: f32,
    hdr_decode_scale: f32,
    max_texture_dim: u32,
    hdr_targets: HdrTargets,
    bg_pipeline: wgpu::RenderPipeline,
    mesh_pipeline: wgpu::RenderPipeline,
    bright_down_pipeline: wgpu::RenderPipeline,
    kawase_down_pipeline: wgpu::RenderPipeline,
    kawase_up_pipeline: wgpu::RenderPipeline,
    composite_surface_pipeline: wgpu::RenderPipeline,
    composite_export_pipeline: wgpu::RenderPipeline,
    post_bgl: wgpu::BindGroupLayout,
    post_sampler: wgpu::Sampler,
    post_uniforms: PostPassUniformBuffers,
    uniform_buffer: wgpu::Buffer,
    env_texture: wgpu::Texture,
    env_preset: StudioEnvPreset,
    bind_group: wgpu::BindGroup,
    vertex_buffer: wgpu::Buffer,
    vertex_capacity: usize,
    index_buffer: wgpu::Buffer,
    index_capacity: usize,
    index_count: u32,
    pub camera: OrbitCamera,
    pub params: ViewportParams,
    pub backend_name: String,
    pub hdr_active: bool,
}

fn upload_studio_env(queue: &wgpu::Queue, texture: &wgpu::Texture, preset: StudioEnvPreset) {
    let baked = bake_studio_env(preset);
    for (mip_level, level) in baked.mips.iter().enumerate() {
        queue.write_texture(
            wgpu::TexelCopyTextureInfo {
                texture,
                mip_level: mip_level as u32,
                origin: wgpu::Origin3d::ZERO,
                aspect: wgpu::TextureAspect::All,
            },
            &level.rgba8_rgbm,
            wgpu::TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(level.width * 4),
                rows_per_image: Some(level.height),
            },
            wgpu::Extent3d {
                width: level.width,
                height: level.height,
                depth_or_array_layers: 1,
            },
        );
    }
}

fn create_post_pipeline(
    device: &wgpu::Device,
    label: &str,
    layout: &wgpu::PipelineLayout,
    shader: &wgpu::ShaderModule,
    entry_point: &str,
    target_format: wgpu::TextureFormat,
) -> wgpu::RenderPipeline {
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: Some(label),
        layout: Some(layout),
        vertex: wgpu::VertexState {
            module: shader,
            entry_point: Some("vs_post"),
            compilation_options: Default::default(),
            buffers: &[],
        },
        fragment: Some(wgpu::FragmentState {
            module: shader,
            entry_point: Some(entry_point),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState {
                format: target_format,
                blend: Some(wgpu::BlendState::REPLACE),
                write_mask: wgpu::ColorWrites::ALL,
            })],
        }),
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: wgpu::MultisampleState::default(),
        multiview: None,
        cache: None,
    })
}

impl WgpuViewport {
    pub async fn create(
        instance: wgpu::Instance,
        surface: wgpu::Surface<'static>,
        width: u32,
        height: u32,
    ) -> Result<Self, String> {
        let adapter = instance
            .request_adapter(&wgpu::RequestAdapterOptions {
                power_preference: wgpu::PowerPreference::HighPerformance,
                compatible_surface: Some(&surface),
                force_fallback_adapter: false,
            })
            .await
            .ok_or_else(|| "No WebGPU/WebGL2 graphics adapter available".to_string())?;

        let backend_name = format!("{:?}", adapter.get_info().backend);
        let adapter_limits = adapter.limits();
        let max_texture_dim = adapter_limits.max_texture_dimension_2d.min(4096);

        // Probe Rgba16Float renderability + linear filterability; fall back cleanly to scaled Rgba8Unorm
        let f16_features = adapter.get_texture_format_features(wgpu::TextureFormat::Rgba16Float);
        let can_hdr_f16 = f16_features
            .allowed_usages
            .contains(wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::TEXTURE_BINDING)
            && f16_features
                .flags
                .contains(wgpu::TextureFormatFeatureFlags::FILTERABLE);
        let (hdr_format, hdr_encode_scale, hdr_decode_scale, hdr_active) = if can_hdr_f16 {
            (wgpu::TextureFormat::Rgba16Float, 1.0f32, 1.0f32, true)
        } else {
            (wgpu::TextureFormat::Rgba8Unorm, 0.25f32, 4.0f32, false)
        };

        let mut required_limits = wgpu::Limits::downlevel_webgl2_defaults()
            .using_resolution(adapter_limits.clone())
            .using_alignment(adapter_limits.clone());
        required_limits.max_color_attachments = required_limits
            .max_color_attachments
            .min(adapter_limits.max_color_attachments);
        required_limits.max_color_attachment_bytes_per_sample = required_limits
            .max_color_attachment_bytes_per_sample
            .min(adapter_limits.max_color_attachment_bytes_per_sample);

        let (device, queue) = adapter
            .request_device(
                &wgpu::DeviceDescriptor {
                    label: Some("setform_device"),
                    required_features: wgpu::Features::empty(),
                    required_limits,
                    memory_hints: wgpu::MemoryHints::default(),
                },
                None,
            )
            .await
            .map_err(|e| format!("Failed to create wgpu device: {e}"))?;

        let caps = surface.get_capabilities(&adapter);
        let format = caps
            .formats
            .iter()
            .copied()
            .find(|f| f.is_srgb())
            .or_else(|| caps.formats.first().copied())
            .ok_or_else(|| "No supported surface texture format".to_string())?;
        let alpha_mode = caps
            .alpha_modes
            .first()
            .copied()
            .unwrap_or(wgpu::CompositeAlphaMode::Auto);

        let config = wgpu::SurfaceConfiguration {
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT,
            format,
            width: width.max(1),
            height: height.max(1),
            present_mode: wgpu::PresentMode::Fifo,
            alpha_mode,
            view_formats: vec![],
            desired_maximum_frame_latency: 2,
        };
        surface.configure(&device, &config);

        let shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("setform_uber_shader"),
            source: wgpu::ShaderSource::Wgsl(include_str!("shader.wgsl").into()),
        });
        let post_shader = device.create_shader_module(wgpu::ShaderModuleDescriptor {
            label: Some("setform_post_shader"),
            source: wgpu::ShaderSource::Wgsl(include_str!("post.wgsl").into()),
        });

        let env_preset = StudioEnvPreset::DarkroomStripboxes;
        let env_texture = device.create_texture(&wgpu::TextureDescriptor {
            label: Some("setform_studio_env"),
            size: wgpu::Extent3d {
                width: ENV_WIDTH,
                height: ENV_HEIGHT,
                depth_or_array_layers: 1,
            },
            mip_level_count: ENV_MIP_COUNT,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::COPY_DST,
            view_formats: &[],
        });
        upload_studio_env(&queue, &env_texture, env_preset);
        let env_view = env_texture.create_view(&wgpu::TextureViewDescriptor::default());
        let env_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("setform_env_sampler"),
            address_mode_u: wgpu::AddressMode::Repeat,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            address_mode_w: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });

        let post_sampler = device.create_sampler(&wgpu::SamplerDescriptor {
            label: Some("setform_post_sampler"),
            address_mode_u: wgpu::AddressMode::ClampToEdge,
            address_mode_v: wgpu::AddressMode::ClampToEdge,
            address_mode_w: wgpu::AddressMode::ClampToEdge,
            mag_filter: wgpu::FilterMode::Linear,
            min_filter: wgpu::FilterMode::Linear,
            mipmap_filter: wgpu::FilterMode::Linear,
            ..Default::default()
        });

        let camera = OrbitCamera::default();
        let params = ViewportParams::default();
        let init_uniform = build_uniforms(
            &camera,
            &params,
            config.width,
            config.height,
            0.0,
            hdr_encode_scale,
        );

        let uniform_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("setform_uniforms"),
            contents: bytemuck::bytes_of(&init_uniform),
            usage: wgpu::BufferUsages::UNIFORM | wgpu::BufferUsages::COPY_DST,
        });

        let bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("setform_bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::VERTEX_FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        multisampled: false,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });

        let bind_group = device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: Some("setform_bg"),
            layout: &bgl,
            entries: &[
                wgpu::BindGroupEntry {
                    binding: 0,
                    resource: uniform_buffer.as_entire_binding(),
                },
                wgpu::BindGroupEntry {
                    binding: 1,
                    resource: wgpu::BindingResource::TextureView(&env_view),
                },
                wgpu::BindGroupEntry {
                    binding: 2,
                    resource: wgpu::BindingResource::Sampler(&env_sampler),
                },
            ],
        });

        let pipeline_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("setform_pipeline_layout"),
            bind_group_layouts: &[&bgl],
            push_constant_ranges: &[],
        });

        let bg_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("setform_bg_pipeline"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_bg"),
                compilation_options: Default::default(),
                buffers: &[],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_bg"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: hdr_format,
                    blend: Some(wgpu::BlendState::REPLACE),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState::default(),
            depth_stencil: None,
            multisample: wgpu::MultisampleState::default(),
            multiview: None,
            cache: None,
        });

        let mesh_pipeline = device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
            label: Some("setform_mesh_pipeline"),
            layout: Some(&pipeline_layout),
            vertex: wgpu::VertexState {
                module: &shader,
                entry_point: Some("vs_main"),
                compilation_options: Default::default(),
                buffers: &[wgpu::VertexBufferLayout {
                    array_stride: std::mem::size_of::<GpuVertex>() as wgpu::BufferAddress,
                    step_mode: wgpu::VertexStepMode::Vertex,
                    attributes: &wgpu::vertex_attr_array![
                        0 => Float32x3,
                        1 => Float32x3,
                        2 => Float32x2,
                        3 => Float32x4
                    ],
                }],
            },
            fragment: Some(wgpu::FragmentState {
                module: &shader,
                entry_point: Some("fs_main"),
                compilation_options: Default::default(),
                targets: &[Some(wgpu::ColorTargetState {
                    format: hdr_format,
                    blend: Some(wgpu::BlendState::REPLACE),
                    write_mask: wgpu::ColorWrites::ALL,
                })],
            }),
            primitive: wgpu::PrimitiveState {
                topology: wgpu::PrimitiveTopology::TriangleList,
                cull_mode: Some(wgpu::Face::Back),
                ..Default::default()
            },
            depth_stencil: Some(wgpu::DepthStencilState {
                format: wgpu::TextureFormat::Depth24Plus,
                depth_write_enabled: true,
                depth_compare: wgpu::CompareFunction::Less,
                stencil: wgpu::StencilState::default(),
                bias: wgpu::DepthBiasState::default(),
            }),
            multisample: wgpu::MultisampleState::default(),
            multiview: None,
            cache: None,
        });

        let post_bgl = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor {
            label: Some("setform_post_bgl"),
            entries: &[
                wgpu::BindGroupLayoutEntry {
                    binding: 0,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Buffer {
                        ty: wgpu::BufferBindingType::Uniform,
                        has_dynamic_offset: false,
                        min_binding_size: None,
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 1,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        multisampled: false,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 2,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Texture {
                        multisampled: false,
                        view_dimension: wgpu::TextureViewDimension::D2,
                        sample_type: wgpu::TextureSampleType::Float { filterable: true },
                    },
                    count: None,
                },
                wgpu::BindGroupLayoutEntry {
                    binding: 3,
                    visibility: wgpu::ShaderStages::FRAGMENT,
                    ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering),
                    count: None,
                },
            ],
        });

        let post_layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor {
            label: Some("setform_post_layout"),
            bind_group_layouts: &[&post_bgl],
            push_constant_ranges: &[],
        });

        let bright_down_pipeline = create_post_pipeline(
            &device,
            "setform_bright_down",
            &post_layout,
            &post_shader,
            "fs_bright_down",
            hdr_format,
        );
        let kawase_down_pipeline = create_post_pipeline(
            &device,
            "setform_kawase_down",
            &post_layout,
            &post_shader,
            "fs_kawase_down",
            hdr_format,
        );
        let kawase_up_pipeline = create_post_pipeline(
            &device,
            "setform_kawase_up",
            &post_layout,
            &post_shader,
            "fs_kawase_up",
            hdr_format,
        );
        let composite_surface_pipeline = create_post_pipeline(
            &device,
            "setform_composite_surface",
            &post_layout,
            &post_shader,
            "fs_composite",
            config.format,
        );
        let composite_export_pipeline = create_post_pipeline(
            &device,
            "setform_composite_export",
            &post_layout,
            &post_shader,
            "fs_composite",
            wgpu::TextureFormat::Rgba8Unorm,
        );

        let post_uniforms = PostPassUniformBuffers::new(&device);
        let hdr_targets = HdrTargets::new(
            &device,
            hdr_format,
            config.width,
            config.height,
            &post_bgl,
            &post_sampler,
            &post_uniforms,
        );

        let empty_v = [GpuVertex {
            position: [0.0; 3],
            normal: [0.0, 0.0, 1.0],
            uv: [0.0; 2],
            meta: [0.0; 4],
        }];
        let empty_i = [0u32; 3];
        let vertex_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("setform_vb"),
            contents: bytemuck::cast_slice(&empty_v),
            usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
        });
        let index_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor {
            label: Some("setform_ib"),
            contents: bytemuck::cast_slice(&empty_i),
            usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
        });

        Ok(Self {
            surface,
            device,
            queue,
            config,
            hdr_format,
            hdr_encode_scale,
            hdr_decode_scale,
            max_texture_dim,
            hdr_targets,
            bg_pipeline,
            mesh_pipeline,
            bright_down_pipeline,
            kawase_down_pipeline,
            kawase_up_pipeline,
            composite_surface_pipeline,
            composite_export_pipeline,
            post_bgl,
            post_sampler,
            post_uniforms,
            uniform_buffer,
            env_texture,
            env_preset,
            bind_group,
            vertex_buffer,
            vertex_capacity: empty_v.len(),
            index_buffer,
            index_capacity: empty_i.len(),
            index_count: 0,
            camera,
            params,
            backend_name,
            hdr_active,
        })
    }

    pub fn max_export_dimension(&self) -> u32 {
        self.max_texture_dim
    }

    pub fn set_env_preset(&mut self, preset: StudioEnvPreset) {
        if preset == self.env_preset {
            return;
        }
        self.env_preset = preset;
        upload_studio_env(&self.queue, &self.env_texture, preset);
    }

    pub fn set_mesh(&mut self, vertices: &[GpuVertex], indices: &[u32]) {
        if vertices.is_empty() || indices.is_empty() {
            self.index_count = 0;
            return;
        }
        let v_bytes = bytemuck::cast_slice(vertices);
        if vertices.len() <= self.vertex_capacity {
            self.queue.write_buffer(&self.vertex_buffer, 0, v_bytes);
        } else {
            let next_cap = vertices.len().next_power_of_two().max(64);
            let next_buf = self.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("setform_vb"),
                size: (next_cap * std::mem::size_of::<GpuVertex>()) as wgpu::BufferAddress,
                usage: wgpu::BufferUsages::VERTEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            self.queue.write_buffer(&next_buf, 0, v_bytes);
            self.vertex_buffer.destroy();
            self.vertex_buffer = next_buf;
            self.vertex_capacity = next_cap;
        }

        let i_bytes = bytemuck::cast_slice(indices);
        if indices.len() <= self.index_capacity {
            self.queue.write_buffer(&self.index_buffer, 0, i_bytes);
        } else {
            let next_cap = indices.len().next_power_of_two().max(128);
            let next_buf = self.device.create_buffer(&wgpu::BufferDescriptor {
                label: Some("setform_ib"),
                size: (next_cap * std::mem::size_of::<u32>()) as wgpu::BufferAddress,
                usage: wgpu::BufferUsages::INDEX | wgpu::BufferUsages::COPY_DST,
                mapped_at_creation: false,
            });
            self.queue.write_buffer(&next_buf, 0, i_bytes);
            self.index_buffer.destroy();
            self.index_buffer = next_buf;
            self.index_capacity = next_cap;
        }

        self.index_count = indices.len() as u32;
    }

    pub fn resize(&mut self, width: u32, height: u32) {
        let w = width.max(1);
        let h = height.max(1);
        if w == self.config.width && h == self.config.height {
            return;
        }
        self.config.width = w;
        self.config.height = h;
        self.surface.configure(&self.device, &self.config);
        self.hdr_targets = HdrTargets::new(
            &self.device,
            self.hdr_format,
            w,
            h,
            &self.post_bgl,
            &self.post_sampler,
            &self.post_uniforms,
        );
    }

    fn encode_full_graph(
        &self,
        encoder: &mut wgpu::CommandEncoder,
        targets: &HdrTargets,
        out_view: &wgpu::TextureView,
        out_pipeline: &wgpu::RenderPipeline,
        out_is_srgb: bool,
        transparent_bg: bool,
        time_s: f32,
    ) {
        let uniforms = build_uniforms(
            &self.camera,
            &self.params,
            targets.width,
            targets.height,
            time_s,
            self.hdr_encode_scale,
        );
        self.queue
            .write_buffer(&self.uniform_buffer, 0, bytemuck::bytes_of(&uniforms));

        let bloom_enabled = if self.params.bloom_enabled { 1.0 } else { 0.0 };
        let auto_ca = if self.params.effect_mode > 0.5 {
            self.params.chromatic_aberration.max(self.params.chromatic_shift * 0.25)
        } else {
            self.params.chromatic_aberration
        };
        let bloom_params = [
            self.params.bloom_threshold,
            self.params.bloom_intensity,
            self.params.halation,
            bloom_enabled,
        ];
        let film_params = [
            self.params.grain_strength,
            self.params.vignette,
            auto_ca,
            time_s,
        ];
        let output_params = [
            if out_is_srgb { 1.0 } else { 0.0 },
            if transparent_bg { 1.0 } else { 0.0 },
            self.params.seed_norm,
            self.hdr_encode_scale,
        ];

        let write_post_u = |buf: &wgpu::Buffer, src_w: u32, src_h: u32, spread: f32| {
            let pu = PostUniforms {
                texel_size: [
                    1.0 / src_w.max(1) as f32,
                    1.0 / src_h.max(1) as f32,
                    spread,
                    self.hdr_decode_scale,
                ],
                bloom_params,
                film_params,
                output_params,
            };
            self.queue.write_buffer(buf, 0, bytemuck::bytes_of(&pu));
        };

        write_post_u(&self.post_uniforms.bright, targets.width, targets.height, 1.0);
        write_post_u(&self.post_uniforms.down1, targets.half_size.0, targets.half_size.1, 1.5);
        write_post_u(&self.post_uniforms.down2, targets.quarter_size.0, targets.quarter_size.1, 2.0);
        write_post_u(&self.post_uniforms.up1, targets.eighth_size.0, targets.eighth_size.1, 1.5);
        write_post_u(&self.post_uniforms.up0, targets.quarter_size.0, targets.quarter_size.1, 1.25);
        write_post_u(&self.post_uniforms.composite, targets.half_size.0, targets.half_size.1, 1.0);

        // Pass 1: HDR Scene (clear alpha=0 when transparent export, else draw backdrop)
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("setform_hdr_bg_pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &targets.scene_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                occlusion_query_set: None,
                timestamp_writes: None,
            });
            if !transparent_bg {
                pass.set_pipeline(&self.bg_pipeline);
                pass.set_bind_group(0, &self.bind_group, &[]);
                pass.draw(0..3, 0..1);
            }
        }

        // Pass 2: HDR 3D Extruded Mesh
        if self.index_count > 0 {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("setform_hdr_mesh_pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: &targets.scene_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Load,
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment {
                    view: &targets.depth_view,
                    depth_ops: Some(wgpu::Operations {
                        load: wgpu::LoadOp::Clear(1.0),
                        store: wgpu::StoreOp::Store,
                    }),
                    stencil_ops: None,
                }),
                occlusion_query_set: None,
                timestamp_writes: None,
            });
            pass.set_pipeline(&self.mesh_pipeline);
            pass.set_bind_group(0, &self.bind_group, &[]);
            pass.set_vertex_buffer(0, self.vertex_buffer.slice(..));
            pass.set_index_buffer(self.index_buffer.slice(..), wgpu::IndexFormat::Uint32);
            pass.draw_indexed(0..self.index_count, 0, 0..1);
        }

        // Passes 3-7: Dual-Kawase 3-Mip Bloom Chain (skip when bloom disabled)
        if self.params.bloom_enabled {
            let run_post = |enc: &mut wgpu::CommandEncoder,
                            label: &str,
                            view: &wgpu::TextureView,
                            pipeline: &wgpu::RenderPipeline,
                            bg: &wgpu::BindGroup| {
                let mut pass = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                    label: Some(label),
                    color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                        view,
                        resolve_target: None,
                        ops: wgpu::Operations {
                            load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                            store: wgpu::StoreOp::Store,
                        },
                    })],
                    depth_stencil_attachment: None,
                    occlusion_query_set: None,
                    timestamp_writes: None,
                });
                pass.set_pipeline(pipeline);
                pass.set_bind_group(0, bg, &[]);
                pass.draw(0..3, 0..1);
            };

            run_post(encoder, "setform_bloom_bright", &targets.bloom_down_views[0], &self.bright_down_pipeline, &targets.bg_bright);
            run_post(encoder, "setform_bloom_d1", &targets.bloom_down_views[1], &self.kawase_down_pipeline, &targets.bg_down1);
            run_post(encoder, "setform_bloom_d2", &targets.bloom_down_views[2], &self.kawase_down_pipeline, &targets.bg_down2);
            run_post(encoder, "setform_bloom_u1", &targets.bloom_up_views[1], &self.kawase_up_pipeline, &targets.bg_up1);
            run_post(encoder, "setform_bloom_u0", &targets.bloom_up_views[0], &self.kawase_up_pipeline, &targets.bg_up0);
        }

        // Pass 8: Final Darkroom AgX Composite -> Output View
        {
            let mut pass = encoder.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: Some("setform_composite_pass"),
                color_attachments: &[Some(wgpu::RenderPassColorAttachment {
                    view: out_view,
                    resolve_target: None,
                    ops: wgpu::Operations {
                        load: wgpu::LoadOp::Clear(wgpu::Color::TRANSPARENT),
                        store: wgpu::StoreOp::Store,
                    },
                })],
                depth_stencil_attachment: None,
                occlusion_query_set: None,
                timestamp_writes: None,
            });
            pass.set_pipeline(out_pipeline);
            pass.set_bind_group(0, &targets.bg_composite, &[]);
            pass.draw(0..3, 0..1);
        }
    }

    pub fn render_frame(&mut self, time_s: f32) -> Result<(), String> {
        let output = match self.surface.get_current_texture() {
            Ok(frame) => frame,
            Err(wgpu::SurfaceError::Lost | wgpu::SurfaceError::Outdated) => {
                self.surface.configure(&self.device, &self.config);
                self.surface
                    .get_current_texture()
                    .map_err(|e| format!("Surface acquire failed after reconfigure: {e}"))?
            }
            Err(e) => return Err(format!("Surface acquire failed: {e}")),
        };
        let view = output
            .texture
            .create_view(&wgpu::TextureViewDescriptor::default());
        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("setform_encoder"),
            });

        self.encode_full_graph(
            &mut encoder,
            &self.hdr_targets,
            &view,
            &self.composite_surface_pipeline,
            self.config.format.is_srgb(),
            false,
            time_s,
        );

        self.queue.submit(std::iter::once(encoder.finish()));
        output.present();
        Ok(())
    }

    /// Render a high-resolution offscreen frame (`E-03`) and read back straight-alpha sRGB RGBA8 bytes.
    pub async fn export_frame_rgba(
        &mut self,
        width: u32,
        height: u32,
        time_s: f32,
        transparent_bg: bool,
    ) -> Result<Vec<u8>, String> {
        let max_dim = self.max_texture_dim.max(256);
        let w = width.clamp(1, max_dim);
        let h = height.clamp(1, max_dim);

        let export_targets = HdrTargets::new(
            &self.device,
            self.hdr_format,
            w,
            h,
            &self.post_bgl,
            &self.post_sampler,
            &self.post_uniforms,
        );
        let export_tex = self.device.create_texture(&wgpu::TextureDescriptor {
            label: Some("setform_export_rgba"),
            size: wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: wgpu::TextureDimension::D2,
            format: wgpu::TextureFormat::Rgba8Unorm,
            usage: wgpu::TextureUsages::RENDER_ATTACHMENT | wgpu::TextureUsages::COPY_SRC,
            view_formats: &[],
        });
        let export_view = export_tex.create_view(&wgpu::TextureViewDescriptor::default());

        let align = wgpu::COPY_BYTES_PER_ROW_ALIGNMENT;
        let unpadded_bpr = w * 4;
        let padded_bpr = ((unpadded_bpr + align - 1) / align) * align;
        let buffer_size = (padded_bpr as u64) * (h as u64);

        let staging = self.device.create_buffer(&wgpu::BufferDescriptor {
            label: Some("setform_export_staging"),
            size: buffer_size,
            usage: wgpu::BufferUsages::COPY_DST | wgpu::BufferUsages::MAP_READ,
            mapped_at_creation: false,
        });

        let mut encoder = self
            .device
            .create_command_encoder(&wgpu::CommandEncoderDescriptor {
                label: Some("setform_export_encoder"),
            });

        self.encode_full_graph(
            &mut encoder,
            &export_targets,
            &export_view,
            &self.composite_export_pipeline,
            false,
            transparent_bg,
            time_s,
        );

        encoder.copy_texture_to_buffer(
            export_tex.as_image_copy(),
            wgpu::TexelCopyBufferInfo {
                buffer: &staging,
                layout: wgpu::TexelCopyBufferLayout {
                    offset: 0,
                    bytes_per_row: Some(padded_bpr),
                    rows_per_image: Some(h),
                },
            },
            wgpu::Extent3d {
                width: w,
                height: h,
                depth_or_array_layers: 1,
            },
        );

        self.queue.submit(std::iter::once(encoder.finish()));

        let slice = staging.slice(..);
        let state = Arc::new(Mutex::new(MapState {
            result: None,
            waker: None,
        }));
        let cb_state = Arc::clone(&state);
        slice.map_async(wgpu::MapMode::Read, move |res| {
            let mut guard = cb_state.lock().expect("map state lock poisoned");
            guard.result = Some(res);
            if let Some(waker) = guard.waker.take() {
                waker.wake();
            }
        });

        // On WebGL2 (`Gl`), `wgpu-core` resolves `map_async` synchronously during `Maintain::Wait`;
        // on `BrowserWebGpu`, `map_async` resolves via JS Promise and `Maintain::Poll` avoids blocking.
        if self.backend_name == "Gl" {
            self.device.poll(wgpu::Maintain::Wait);
        } else {
            #[cfg(not(target_arch = "wasm32"))]
            self.device.poll(wgpu::Maintain::Wait);
            #[cfg(target_arch = "wasm32")]
            self.device.poll(wgpu::Maintain::Poll);
        }

        MapFuture { state }
            .await
            .map_err(|e| format!("Export readback map failed: {e:?}"))?;

        let mapped = slice.get_mapped_range();
        let mut rgba = Vec::with_capacity((w * h * 4) as usize);
        for row in 0..h as usize {
            let start = row * padded_bpr as usize;
            let end = start + unpadded_bpr as usize;
            rgba.extend_from_slice(&mapped[start..end]);
        }
        drop(mapped);
        staging.unmap();
        staging.destroy();
        export_tex.destroy();

        Ok(rgba)
    }
}

impl Drop for WgpuViewport {
    fn drop(&mut self) {
        self.vertex_buffer.destroy();
        self.index_buffer.destroy();
        self.uniform_buffer.destroy();
        self.env_texture.destroy();
        self.post_uniforms.bright.destroy();
        self.post_uniforms.down1.destroy();
        self.post_uniforms.down2.destroy();
        self.post_uniforms.up1.destroy();
        self.post_uniforms.up0.destroy();
        self.post_uniforms.composite.destroy();
    }
}

fn build_uniforms(
    camera: &OrbitCamera,
    params: &ViewportParams,
    width: u32,
    height: u32,
    time_s: f32,
    hdr_encode_scale: f32,
) -> ViewportUniforms {
    let aspect = width as f32 / height.max(1) as f32;
    let eye = camera.eye_position();
    let (cap_color, cap_pbr) = pack_region(&params.cap_material);
    let (bevel_color, bevel_pbr) = pack_region(&params.bevel_material);
    let (side_color, side_pbr) = pack_region(&params.side_material);

    ViewportUniforms {
        view_proj: camera.view_proj(aspect),
        camera_pos: [eye[0], eye[1], eye[2], 1.0],
        base_color: [
            params.color[0],
            params.color[1],
            params.color[2],
            params.metalness,
        ],
        pbr_params: [params.roughness, params.exposure_ev, time_s, params.seed_norm],
        mode_params: [
            params.effect_mode,
            params.flow_speed,
            params.chromatic_shift,
            params.backdrop_mode,
        ],
        rim_color: [
            params.rim_color[0],
            params.rim_color[1],
            params.rim_color[2],
            params.rim_intensity,
        ],
        fluid_params: [
            params.turbulence,
            params.viscosity,
            params.fresnel_exp,
            params.iridescence_shift,
        ],
        light_params: [
            params.key_angle_deg.to_radians(),
            params.fill_ratio,
            (ENV_MIP_COUNT - 1) as f32,
            hdr_encode_scale,
        ],
        pbr_ext: [
            params.clearcoat,
            params.clearcoat_roughness,
            params.anisotropy,
            params.sheen,
        ],
        optics: [
            params.ior,
            params.transmission,
            params.env_intensity,
            params.iridescence,
        ],
        cap_color,
        cap_pbr,
        bevel_color,
        bevel_pbr,
        side_color,
        side_pbr,
    }
}
