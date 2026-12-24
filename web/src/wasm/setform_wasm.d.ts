/* tslint:disable */
/* eslint-disable */

/**
 * Return the default `SceneIr` serialized as JSON.
 */
export function default_scene_json(): string;

/**
 * Evaluate a deterministic ChaCha8 sequence from a hex or decimal seed.
 */
export function eval_seed_sequence(seed_u64: bigint, count: number): string;

/**
 * Migrate a legacy `.anitxt.json` payload into a normalized `MigrationReport` JSON string.
 */
export function migrate_legacy_json(input: string): string;

/**
 * Return the default studio rig, compositor, and WebGPU/WebGL2 backend plan as JSON.
 */
export function render_config_json(): string;

/**
 * Shape multi-line UTF-8 text and return fallback layout metrics as JSON.
 */
export function shape_text_metrics(text: string, font_size: number, line_height: number, tracking: number): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly default_scene_json: (a: number) => void;
    readonly eval_seed_sequence: (a: number, b: bigint, c: number) => void;
    readonly migrate_legacy_json: (a: number, b: number, c: number) => void;
    readonly render_config_json: (a: number) => void;
    readonly shape_text_metrics: (a: number, b: number, c: number, d: number, e: number, f: number) => void;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_add_to_stack_pointer: (a: number) => number;
    readonly __wbindgen_export: (a: number, b: number, c: number) => void;
    readonly __wbindgen_export2: (a: number, b: number) => number;
    readonly __wbindgen_export3: (a: number, b: number, c: number, d: number) => number;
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
