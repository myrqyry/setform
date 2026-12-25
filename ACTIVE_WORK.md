# Project Context — Setform

## Outcome

Setform: darkroom proof-sheet typography studio. Deterministic Rust core (`SceneIr` schema v2, ChaCha8) driving a wgpu renderer, bridged to WASM, with a React 19/TypeScript/Vite proof-sheet UI.

## Why it matters

Core is the authority: if the scene model, migration, or determinism breaks, the web renderer and exports are meaningless. This file exists so the next agent doesn't re-derive the architecture or mistake uncommitted work for completed work.

## Current state

**Branch context (committed on `main`, ahead of `origin/main` by 1):** `bec4ff1 feat: add camera lens, pan, Stage controls, and preview HUD`. Branch is otherwise in sync with `origin/main`.

**Current working tree (uncommitted — NOT verified by tests):**
- Modified: `crates/setform-core/src/{ir.rs,lib.rs,migrate.rs}`, `crates/setform-render/src/{lib.rs,shader.wgsl,viewport.rs}`, `crates/setform-type/src/lib.rs`, `crates/setform-wasm/src/lib.rs`, `web/src/{App.tsx,LiquidMeltCanvas.tsx,RippleEchoCanvas.tsx,types.ts,wasmClient.ts}`, regenerated `web/src/wasm/{setform_wasm.js,_bg.wasm,.d.ts}`.
- Untracked: `crates/setform-render/src/{env.rs,post.wgsl}`, `web/src/presets.ts`, `docs/` (`banner.gif`, `banner.mp4`, `banner.scene.json`).
- Scope of these diffs appears to be: procedural studio env (`E-44`), post-processing (bloom/film/chromatic), ripple-echo + liquid-melt effects, camera lens/pan, and regenerated WASM bindings. Treat as in-progress.

**Verification state:** Nothing new has been run against this tree in this session. Last known-good is the committed state (`cargo test --workspace` / `pnpm build` per README).

## Locked decisions

- `SceneIr` schema v2 stays the serialization authority; migrations must report repairs, not silently drop fields.
- Render parity: WebGPU primary, WebGL2/GLES fallback; compute shaders off by default.
- Darkroom Proof-Sheet palette/type tokens are fixed.
- `.meristem/*.md` are commit-safe; private/machine state goes in `.meristem/local/` (gitignored).

## Constraints / do-not-regress

- Do not commit generated `web/src/wasm/*` artifacts or the huge working-tree diff as a bundled change; separate concerns or commit with intent.
- Keep core pure/deterministic; no non-determinism introduced into `setform-core`.
- Preserve existing token colors and type families.
- Do not rewrite unrelated dirty files as cleanup.

## Current objective

Continue the in-progress expansion (studio env, post chain, new effects/camera) and bring it to a verified state before committing.

## Verification

```bash
cargo test --workspace
cd web && pnpm typecheck && pnpm build
# rendered parity check: WebGPU vs WebGL2 for the new effects/composite
```

## Open uncertainty

- The uncommitted diffs were not reviewed line-by-line; `migrate.rs` (+625) and `viewport.rs` (+1158) are large and need a focused diff review before trust.
- Whether `web/src/wasm/setform_wasm_bg.wasm` is meant to be tracked or built in CI is undecided.
- No ADR exists for the new env/post design; consider one if it settles a durable choice.