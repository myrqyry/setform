# Setform

Darkroom proof-sheet typography studio built on a deterministic Rust/WASM core and a thin React/Vite DOM shell.

## Structure

- `crates/setform-core`: Pure-function `SceneIr`, deterministic `ChaCha8` PRNG and seed helpers, default `standard-3d` and `cyber-fluid-3d` effect schemas, transactional `HistoryRing`, and a forgiving `.anitxt.json` migrator with slug aliasing and field repair reporting.
- `crates/setform-type`: Multi-line UTF-8 shaping (`rustybuzz`), glyph outline extraction (`ttf-parser`), and bevel extrusion complexity scaffolding.
- `crates/setform-render`: `wgpu` backend planning (WebGPU primary with WebGL2/GLES fallback and compute shaders off by default for parity), three-point studio softbox rig presets, and AgX/bloom compositor configuration.
- `crates/setform-wasm`: Thin `wasm-bindgen` bridge exposing scene defaults, legacy migration, deterministic seed evaluation, shaping metrics, and render configuration.
- `web/`: React 19 + TypeScript (strict) + Vite + Tailwind CSS shell styled in **Darkroom Proof-Sheet** tokens (`#0B0B0D`, `#121215`, `#19191E`, `#26262E`, `#EDEBE4`, `#8F8D87`, `#E85D2A`, `IBM Plex Sans` / `IBM Plex Mono`).

## Commands

```bash
# Rust workspace tests
cargo test --workspace

# WASM release build
cargo build --target wasm32-unknown-unknown --release -p setform-wasm

# Web shell typecheck and build
cd web && CI=true pnpm install && pnpm run build
```
