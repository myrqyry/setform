# Setform

Darkroom proof-sheet typography studio built on a deterministic Rust/WASM 3D rendering core and a React/Vite shell.

**Live Demo:** [myrqyry.github.io/setform](https://myrqyry.github.io/setform/)

![Setform Darkroom Proof-Sheet Workspace](docs/screenshots/workspace.webp)

## Showcase Presets

14 curated presets across four rendering engines (**Standard 3D**, **Cyberslop Fluid 3D**, **Liquid Melt WebGL2 Sim**, and **Ripple Echo 2D**), with selective-layer preset application (`MAT` / `LGT` / `BG` / `CAM` / `FMT`) that preserves user typography:

| | | |
| :---: | :---: | :---: |
| ![Mercury Proof](docs/screenshots/preset-mercury-proof.webp)<br>**Mercury Proof** — `STD 3D` · Mirror chrome & cyclorama IBL | ![Obsidian Safelight](docs/screenshots/preset-obsidian-safelight.webp)<br>**Obsidian Safelight** — `STD 3D` · Matte faces & glowing chamfer bevels | ![Monolith Brass](docs/screenshots/preset-monolith-brass.webp)<br>**Monolith Brass** — `STD 3D` · Deep stepped anisotropic brass |
| ![Vellum Emboss](docs/screenshots/preset-vellum-emboss.webp)<br>**Vellum Emboss** — `STD 3D` · Warm cotton-stock paper relief | ![Cobalt Lacquer](docs/screenshots/preset-cobalt-lacquer.webp)<br>**Cobalt Lacquer** — `STD 3D` · Concave cove automotive clearcoat | ![Brutalist Cast](docs/screenshots/preset-brutalist-cast.webp)<br>**Brutalist Cast** — `STD 3D` · Raking-key architectural concrete |
| ![Dichroic Oil](docs/screenshots/preset-dichroic-oil.webp)<br>**Dichroic Oil** — `FLUID 3D` · Rippled iridescent thin-film skin | ![Smoked Quartz](docs/screenshots/preset-smoked-quartz.webp)<br>**Smoked Quartz** — `FLUID 3D` · Refractive crystal & dispersion | ![Thermal Melt](docs/screenshots/preset-thermal-melt.webp)<br>**Thermal Melt** — `MELT SIM` · Steep-plane infrared drip field |
| ![Molten Copper](docs/screenshots/preset-molten-copper.webp)<br>**Molten Copper** — `MELT SIM` · Upright viscous forge drips | ![Neon Tunnel](docs/screenshots/preset-neon-tunnel.webp)<br>**Neon Tunnel** — `TUNNEL 2D` · Radial perspective neon vortex | ![Proof Blueprint](docs/screenshots/preset-proof-blueprint.webp)<br>**Proof Blueprint** — `DRAFT 2D` · Orthographic cyanotype projection |

## Features

- **Real-Time 3D Extrusion (`wgpu`):** WebGPU primary with automatic WebGL2 fallback, 6 bevel profiles (`sharp`, `chamfer`, `round`, `stepped`, `cove`, `pillow`), per-region material overrides (`Cap`, `Bevel`, `Side`), PBR optics (`clearcoat`, `anisotropy`, `sheen`, `IOR`, `iridescence`), and 4 procedural studio softbox IBL rigs.
- **Bundled & Custom Typography:** Ships with embedded `InterDisplay-Black.otf` for immediate 3D letterforms on load, plus drag-and-drop `.ttf` / `.otf` shaping via `rustybuzz` + `ttf-parser` and cross-engine alignment (`left` / `center` / `right`).
- **Darkroom Post Compositor:** Dual-Kawase HDR bloom, warm halation, chromatic fringe, optical vignette, film grain, and Troy Sobotka AgX tone mapping.
- **High-Res Export & Deterministic IR:** Export `1×` / `2×` / `4×` opaque or transparent-alpha PNG stills and `.setform.json` scene IR (with forgiving legacy `.anitxt.json` migration and `ChaCha8` deterministic seeding).
- **Darkroom UX:** Direct-entry sliders (`Shift` `0.1×` fine control, double-click baseline reset), transactional undo coalescing (`Cmd/Ctrl+Z`), preset fuzzy search & category chips, `[` / `]` preset cycling, `R` seed reroll, `H` HUD/guides toggle, and `Cmd/Ctrl+K` Command Palette.

## Structure

- `crates/setform-core`: Canonical `SceneIr` v2, deterministic `ChaCha8` PRNG, transactional `HistoryRing`, and forgiving `.setform.json` / legacy `.anitxt.json` migration.
- `crates/setform-type`: Embedded `InterDisplay-Black.otf`, multi-line UTF-8 shaping (`rustybuzz`), glyph outline extraction (`ttf-parser`), contour hole resolution, and multi-profile 3D bevel extrusion.
- `crates/setform-render`: `wgpu` PBR/IBL uber-shader (`shader.wgsl`), procedural RGBM studio softbox environments (`env.rs`), Dual-Kawase bloom + AgX Darkroom compositor (`post.wgsl`), offscreen PNG readback, and `naga` WGSL validation tests.
- `crates/setform-wasm`: `wasm-bindgen` bridge with adapter-probed WebGPU → WebGL2 fallback and viewport lifecycle management.
- `web/`: React 19 + TypeScript (strict) + Vite + Tailwind CSS shell (`components/`, `hooks/`, `LiquidMeltCanvas`, `RippleEchoCanvas`, and Vitest unit suite).

## Commands

```bash
# Rust workspace tests (including naga WGSL validation)
cargo test --workspace

# Rebuild WASM release binary and JS/TS bindings
cargo build --target wasm32-unknown-unknown --release -p setform-wasm
wasm-bindgen --target web --out-dir web/src/wasm target/wasm32-unknown-unknown/release/setform_wasm.wasm

# Web unit tests, typecheck, and production build
cd web && CI=true pnpm install && pnpm test && pnpm run build
```
