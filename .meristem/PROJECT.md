<!-- meristem-template:v1 -->
# Project — Setform

## Purpose

Darkroom proof-sheet typography studio: render type as extrudeable 3D geometry from a deterministic `SceneIr`, and drive a WebGPU/WebGL2 canvas with a thin React 19 shell. Premise: deterministic scene evaluation (ChaCha8, sealed `SceneIr` schema v2) so the same seed/inputs always produce the same render and the same `.anitxt.json` export/import path.

## Invariants

- `SceneIr` is the single source of truth; `crates/setform-core` is pure-function and dependency-free beyond `serde`/`serde_json`. It must stay deterministic (no clock, no hash-map ordering, no per-call RNG state).
- `setform-wasm` is a thin bridge; it must not grow its own semantics that bypass core.
- Render backends must stay parity-equal (WebGPU primary, WebGL2/GLES fallback); compute shaders remain off by default.
- `SCHEMA_VERSION = 2`; migrations are explicit and report field repairs rather than silently guessing.
- Web styling is governed by the **Darkroom Proof-Sheet** tokens (`#0B0B0D` / `#121215` / `#19191E` / `#26262E` / `#EDEBE4` / `#8F8D87` / `#E85D2A`); `IBM Plex Sans` / `IBM Plex Mono`.
- Do not regress committed behavior when extending: `cargo test --workspace` is the gate.

## Architecture and boundaries

| Path | Owns | Notes |
| --- | --- | --- |
| `crates/setform-core` | `SceneIr`, schema/migration, ChaCha8 PRNG + seeds, effect schemas (`standard-3d`, `cyber-fluid-3d`, and new `ripple-echo` / `liquid-melt`), `HistoryRing` | Pure functions; no GPU |
| `crates/setform-type` | Multi-line shaping (`rustybuzz`), glyph outlines (`ttf-parser`) | |
| `crates/setform-render` | `wgpu` backend planning, studio softbox rig, compositor (AgX/bloom), `env.rs` (procedural studio IBL, `Rgba8Unorm` RGBM, compute-off parity), `post.wgsl` (bloom/film/chromatic/aberration) | New uncommitted: `env.rs`, `post.wgsl` |
| `crates/setform-wasm` | wasm-bindgen bridge: scene defaults, migration, seed eval, shaping metrics, viewport mesh/params/materials/camera-lens/compositor/render-frame | |
| `web/` | React 19 + TS strict + Vite + Tailwind shell | `web/src/wasmClient.ts`, `web/src/presets.ts` (new), canvases |

Authorities: `README.md` (structure + commands), `web/package.json` / `Cargo.toml` (toolchain and build scripts), `.github/workflows/pages.yml` (CI: pnpm install frozen + build + Pages deploy). Decisions may also live in a repo ADR/plan if one appears; none exists yet.

## Known-good workflows

```bash
cargo test --workspace
cargo build --target wasm32-unknown-unknown --release -p setform-wasm
cd web && pnpm install && pnpm run build   # build = tsc --noEmit && vite build
```

README's commands are the documented entry points; CI runs `CI=true pnpm install --frozen-lockfile` and `pnpm build` under Node 24 / pnpm 11 on `main` push. `docs/banner.gif` + `docs/banner.scene.json` (v2 scene, 960×300, 24fps, 4s) are recorded proof assets for the banner/scene renderer.

## Verification

- `cargo test --workspace` (Rust determinism + migration + type tests).
- `cd web && pnpm typecheck` / `pnpm build` (`tsc --noEmit` is embedded in build).
- Manual/rendered check for canvas: WebGPU preferred, WebGL2 fallback must produce the same composition (visual parity, not auto-asserted).
- `git status` distinguishes branch-only commits (context/known-good) from uncommitted working-tree edits (must be verified before claiming done).

## Open structural uncertainty

- Current working tree has large uncommitted diffs (core `ir.rs`/`lib.rs`/`migrate.rs`, render `lib.rs`/`shader.wgsl`/`viewport.rs`, wasm `lib.rs`, `web/src/*` including regenerated `wasm/*.js`/`*.wasm`) plus untracked `env.rs`, `post.wgsl`, `presets.ts`, `docs/`. These are **working-tree** state, not branch context; they have not been verified by the current tree's tests.
- `web/src/wasm/setform_wasm.js` / `_bg.wasm` are tracked build artifacts being edited in place; committing them is a policy decision (whether generated output is tracked or built in CI) not yet settled.
- No ADR directory or `.meristem/DECISIONS.md` content exists yet, so major settled choices (e.g. shader/parity policy) are currently only in code comments and README.