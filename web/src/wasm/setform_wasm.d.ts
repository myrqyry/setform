/* tslint:disable */
/* eslint-disable */

/**
 * Clear any mounted custom font bytes and restore procedural fallback geometry (`E-99`).
 */
export function clear_font_bytes(): void;

/**
 * Initialize the live `wgpu` viewport (WebGPU primary, true WebGL2 fallback) on an `HTMLCanvasElement`.
 */
export function create_viewport(canvas: HTMLCanvasElement): Promise<string>;

/**
 * Return the default `SceneIr` serialized as JSON.
 */
export function default_scene_json(): string;

/**
 * Explicitly release the active `wgpu` viewport, surface, and GPU buffers on unmount (`E-99`).
 */
export function dispose_viewport(): void;

/**
 * Evaluate a deterministic ChaCha8 sequence from a hex or decimal seed.
 */
export function eval_seed_sequence(seed_u64: bigint, count: number): string;

/**
 * Render an offscreen high-resolution RGBA8 still (`E-03`) with optional true transparent alpha.
 */
export function export_frame_rgba(width: number, height: number, time_s: number, transparent_bg: boolean): Promise<Uint8Array>;

/**
 * Validate and store custom TTF/OTF font bytes for subsequent shaping and 3D extrusion (`E-32`).
 * Returns glyph count on success; rejects WOFF/WOFF2 and corrupt tables before mutating `FONT_BYTES`.
 */
export function load_font_bytes(bytes: Uint8Array | number[]): number;

/**
 * Return the maximum safe offscreen export dimension supported by the active GPU adapter.
 */
export function max_export_dimension(): number;

/**
 * Migrate a legacy `.anitxt.json` or `.setform.json` payload into a normalized `MigrationReport` JSON string.
 */
export function migrate_legacy_json(input: string): string;

/**
 * Return the default studio rig, compositor, and WebGPU/WebGL2 backend plan as JSON.
 */
export function render_config_json(): string;

/**
 * Render a single deterministic frame at `time_s`.
 */
export function render_frame(time_s: number): void;

/**
 * Resize the active viewport surface and depth buffer.
 */
export function resize_viewport(width: number, height: number): void;

/**
 * Update camera lens FOV (degrees) and pan target offset without disturbing orbit angles.
 */
export function set_camera_lens_pan(fov_deg: number, target_x: number, target_y: number): void;

/**
 * Configure HDR post-processing compositor parameters (`E-45`).
 */
export function set_compositor_params(bloom_enabled: boolean, bloom_threshold: number, bloom_intensity: number, halation: number, grain_strength: number, vignette: number, chromatic_aberration: number): void;

/**
 * Update orbit camera spherical angles and distance independently (no snap on zoom).
 */
export function set_orbit_camera(azimuth: number, elevation: number, distance: number): void;

/**
 * Configure extended PBR material optics (`E-43`) and procedural studio IBL preset (`E-44`).
 */
export function set_pbr_optics(clearcoat: number, clearcoat_roughness: number, anisotropy: number, sheen: number, env_intensity: number, ior: number, iridescence: number, transmission: number, env_preset: string): void;

/**
 * Configure per-region material overrides (`region`: `0 = cap`, `1 = bevel`, `2 = side`).
 */
export function set_region_material(region: number, enabled: boolean, r: number, g: number, b: number, metalness: number, roughness: number, emissive: number): void;

/**
 * Rebuild and upload the extruded 3D text mesh into the active viewport.
 */
export function set_viewport_mesh(text: string, font_size: number, line_height: number, tracking: number, alignment: string, depth: number, bevel_size: number, bevel_segments: number, bevel_profile: string): number;

/**
 * Update shader, material, lighting, and backdrop parameters on the active viewport.
 */
export function set_viewport_params(effect_mode: number, r: number, g: number, b: number, metalness: number, roughness: number, exposure_ev: number, seed_u64: bigint, flow_speed: number, chromatic_shift: number, backdrop_mode: number, rim_r: number, rim_g: number, rim_b: number, rim_intensity: number, turbulence: number, viscosity: number, fresnel_exp: number, iridescence_shift: number, key_angle_deg: number, fill_ratio: number): void;

/**
 * Shape multi-line UTF-8 text using loaded font bytes when present.
 */
export function shape_text_metrics(text: string, font_size: number, line_height: number, tracking: number): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly clear_font_bytes: () => void;
    readonly create_viewport: (a: any) => any;
    readonly default_scene_json: (a: number) => void;
    readonly dispose_viewport: () => void;
    readonly eval_seed_sequence: (a: number, b: bigint, c: number) => void;
    readonly export_frame_rgba: (a: number, b: number, c: number, d: number) => any;
    readonly load_font_bytes: (a: number, b: number, c: number) => void;
    readonly max_export_dimension: () => number;
    readonly migrate_legacy_json: (a: number, b: number, c: number) => void;
    readonly render_config_json: (a: number) => void;
    readonly render_frame: (a: number, b: number) => void;
    readonly resize_viewport: (a: number, b: number) => void;
    readonly set_camera_lens_pan: (a: number, b: number, c: number) => void;
    readonly set_compositor_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number) => void;
    readonly set_orbit_camera: (a: number, b: number, c: number) => void;
    readonly set_pbr_optics: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number) => void;
    readonly set_region_material: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number) => void;
    readonly set_viewport_mesh: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: number, i: number, j: number, k: number, l: number, m: number) => void;
    readonly set_viewport_params: (a: number, b: number, c: number, d: number, e: number, f: number, g: number, h: bigint, i: number, j: number, k: number, l: number, m: number, n: number, o: number, p: number, q: number, r: number, s: number, t: number, u: number) => void;
    readonly shape_text_metrics: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly __wasm_bindgen_func_elem_10777: (a: number, b: number, c: number, d: any) => void;
    readonly __wasm_bindgen_func_elem_10779: (a: number, b: number, c: any, d: any) => void;
    readonly __wasm_bindgen_func_elem_2427: (a: number, b: number, c: any) => void;
    readonly __wbindgen_export: (a: number, b: number) => number;
    readonly __wbindgen_export2: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export4: (a: number) => void;
    readonly __wbindgen_export5: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_export6: (a: number, b: number) => void;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export7: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
