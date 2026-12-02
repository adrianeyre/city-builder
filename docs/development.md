# Development

How the code is laid out, the scripts that check it, and how the art gets in. Set up your machine
first with [Getting started](getting-started.md).

[← Back to the README](../README.md)

- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Project layout](#project-layout)
- [Scripts](#scripts)
- [Tests](#tests)
- [Art pipeline](#art-pipeline)
- [Data files](#data-files)
- [Search, sharing and icons](#search-sharing-and-icons)
- [Decisions and reference](#decisions-and-reference)

## Tech stack

| Layer | Technology |
| --- | --- |
| Language | TypeScript, run in strict mode. TypeScript 7 (the native compiler) runs `tsc --noEmit`; typescript-eslint and svelte-check still need the TypeScript 6 JavaScript API, so TypeScript 6 is installed for them |
| Rendering | [PixiJS 8](https://pixijs.com/) (WebGL), drawing pre-rendered isometric sprites from KTX2 and WebP atlases |
| Interface | [Svelte 5](https://svelte.dev/) |
| Simulation | Plain TypeScript in a Web Worker, deterministic and integer-only |
| Build | [Vite 8](https://vite.dev/) |
| Tests | [Vitest](https://vitest.dev/), [fast-check](https://fast-check.dev/) (property tests), [Playwright](https://playwright.dev/) with [axe-core](https://github.com/dequelabs/axe-core) (browser and accessibility tests) |
| Lint and format | ESLint (with determinism rules for `src/sim`) and Prettier |
| Hosting | GitHub Pages, with a preview for every pull request ([Deployment](deployment.md)) |

## Architecture

```
 ┌──────────── main thread ────────────┐        ┌──────── Web Worker ────────┐
 │  input/ ──► Commands ──────────────────────► │  sim/: world, commands,     │
 │  ui/ (Svelte HUD) ◄── store            │      │  tick, systems/ (growth,    │
 │  render/ (PixiJS) ◄── mirror ◄── tile diffs ◄─│  utilities, traffic, …)    │
 └─────────────────────────────────────┘        └─────────────────────────────┘
```

- The **simulation** (`src/sim`) is pure and deterministic: the same Seed and Commands always give
  the same city. State is integers only
  ([ADR-0002](architectural-decision-record/0002-integer-only-simulation-state.md)), which keeps it
  repeatable and makes the golden-seed tests possible.
- It runs in a **Web Worker** (`src/worker`). The main thread sends Commands; the worker sends back
  transferable tile diffs and stats, which a main-thread mirror applies. There is no
  SharedArrayBuffer, because GitHub Pages cannot send the headers it needs
  ([ADR-0003](architectural-decision-record/0003-github-pages-hosting-without-sharedarraybuffer.md)).
- **Undo** history commits on the Tick
  ([ADR-0004](architectural-decision-record/0004-undo-history-commits-on-tick.md)), and **saves**
  are versioned snapshots ([ADR-0001](architectural-decision-record/0001-saves-are-versioned-snapshots.md)).
- The **renderer** (`src/render`) draws chunked ground, depth-sorted objects (Buildings are cut into
  half-tile slices so they sort correctly), overlays, heatmaps, vehicles and particles, and turns
  the camera in quarter turns ([ADR-0010](architectural-decision-record/0010-camera-rotation-in-quarter-turns.md)).
- The **interface** (`src/ui`) is Svelte, subscribed to a small store.

Domain terms (Tick, Month, Lot, Coverage, Command, …) are defined in the
[Glossary](../GLOSSARY.md).

## Project layout

```
src/
  sim/       pure, deterministic simulation: world, rng, balance, commands, history, tick, systems/
  worker/    Web Worker entry, typed message protocol, transferable tile diffs, main-thread client
  render/    PixiJS: projection, camera, chunked ground, depth-sorted objects, overlays, vehicles
  ui/        Svelte HUD (top bar, tool rail, panels, City menu) and the store it subscribes to
  input/     keymap and mouse/keyboard controller
  data/      services, venues, parks, utilities, transport, disasters and scenarios, as data
  save/      snapshots, compression, IndexedDB slots, autosave and .citybuilder files
  audio/     sound generated in the browser
  brand/     icon SVGs and the site's words
about/       static landing page served at /about/
assets/      sprites (assets/sprites) and 3D tool icons (assets/icons)
scripts/     atlas packer, data validator, budget check, brand renderer, bench compare
tests/       Vitest: sim, worker, render, ui, save, audio, scripts, golden, balance, soak
bench/       simulation benchmarks
e2e/         Playwright browser tests and screenshot baselines
docs/        this documentation, ADRs, the PRD, art bible and asset licences
```

## Scripts

| Script | What it does |
| --- | --- |
| `pnpm dev` / `pnpm build` | Validate the data, pack the atlas, then run the dev server / build to `dist/` |
| `pnpm preview` | Serve `dist/` at http://localhost:5184 |
| `pnpm check` | Everything CI's main job runs: lint, typecheck, test and build |
| `pnpm data:check` | Validate the data files in `src/data/` (also runs in `pnpm dev` and `pnpm build`) |
| `pnpm atlas` | Pack `assets/sprites/` into the texture atlases in `public/atlas/` (skipped when unchanged; `ATLAS_KTX2=off` skips the KTX2 encode) |
| `pnpm lint` | ESLint (including the determinism rules for `src/sim`) and Prettier |
| `pnpm format` | Prettier and ESLint with fixes |
| `pnpm typecheck` | `tsc --noEmit` (TypeScript 7) and `svelte-check` |
| `pnpm test` / `pnpm test:watch` | Vitest unit and headless simulation tests (including the golden-seed tests) |
| `pnpm test:golden` | Only the golden-seed regression tests |
| `pnpm golden:update` | Re-record the golden-seed snapshots after a deliberate simulation change |
| `pnpm soak` | Grow, save and reload a city for 30 minutes of play at 4x |
| `pnpm bench` | Simulation benchmarks, written to `bench-results/current.json` |
| `pnpm bench:compare` | Compare benchmark results with the base branch |
| `pnpm budgets` | Check `dist/` against the load budgets (run `pnpm build` first) |
| `pnpm e2e` | Playwright tests against the production build (run `pnpm build` first) |
| `pnpm brand` | Render the favicons, app icons and share image in `public/` from `src/brand/` |

## Tests

- **Unit and simulation tests** (`tests/`, `pnpm test`) cover the simulation systems, the worker
  protocol, rendering maths, the interface logic, saving and the scripts, with property tests
  where they help.
- **Golden-seed tests** (`tests/golden/`) run fixed Seeds and Command lists headlessly for a number
  of Months and compare key metrics (population, jobs, demand, Building counts, network use and a
  world hash) with the committed JSON in `tests/golden/snapshots/`. CI never writes snapshots, so
  any change to simulation results fails until it is made on purpose: run `pnpm golden:update`,
  review the diff and commit it.
- **Balance tests** (`tests/balance`) play a city for ten years with a scripted player and check
  growth, money, happiness and jobs stay within bands, and that the city recovers from every
  disaster.
- **Soak test** (`pnpm soak`) grows, saves and reloads a city for 30 minutes of play at 4x and
  checks it never drifts, crashes or breaks an invariant.
- **Benchmarks** (`pnpm bench`) time the simulation; CI compares them with the base branch. Targets
  are in [performance-budget.md](performance-budget.md).
- **Browser tests** (`e2e/`, `pnpm e2e`) drive the production build in headless, muted Chromium,
  including accessibility checks with axe. They are two Playwright projects: `chromium` (the map,
  the interface and the landing page) and `explore` (the tests that walk, drive, ride or fly
  through the 3D city: `e2e/explore*.spec.ts` and tests tagged `@explore`). Run one with
  `pnpm e2e --project=chromium` or `pnpm e2e --project=explore`; the 3D tests take minutes each
  without a GPU.

### Reference screenshots

`e2e/reference.spec.ts` builds the reference city (`?scene=reference`) and compares it with Linux
baselines in `e2e/__screenshots__`. It only runs on Linux, because other systems rasterise a little
differently. After a deliberate visual change, re-render the baselines in the Playwright Docker
image:

```sh
docker run --rm -v "$PWD:/work" -w /work mcr.microsoft.com/playwright:v1.65.1-noble \
  bash scripts/update-reference-screenshots.sh
```

## Art pipeline

Every sprite is final art: original models written in code with Blender's Python API, rendered
with Cycles in the private `city-builder-art` repository and exported here as `<name>@1x.png` and
`<name>@2x.png` in `assets/sprites/`
([ADR-0006](architectural-decision-record/0006-pre-rendered-3d-sprites.md),
[ADR-0008](architectural-decision-record/0008-private-art-source-repo.md),
[ADR-0009](architectural-decision-record/0009-sprites-modelled-in-code.md)). Change them there, not
by hand. Every Building is rendered from all four sides for map rotation, and the tool menu uses a
3D render of every tool ([ADR-0012](architectural-decision-record/0012-3d-tool-icons.md)).

`pnpm atlas` packs the sprites into 1x and 2x atlases, each as KTX2 (Basis Universal UASTC) and
lossless WebP ([ADR-0007](architectural-decision-record/0007-ktx2-compressed-sprite-atlases.md)).
The atlas is generated, never committed. The pedestrians (`assets/sprites/people/`) are packed into
an atlas of their own, `people@1x` and `people@2x`, which streams in after first play at the
density the screen wants, so it adds nothing to the first load
([ADR-0016](architectural-decision-record/0016-pedestrians-dressed-at-run-time.md)).

- Browse every model with a description: [3D models](3d-models/README.md).
- Art rules: [Art bible](ART-BIBLE.md). Sources and licences: [Assets](ASSETS.md).

## Data files

Services, venues, parks, utilities, transport, disasters and scenarios are data in
[`src/data/`](../src/data/) (see its [README](../src/data/README.md)): footprint, range, capacity,
cost, upkeep, unlock population and effects. `pnpm data:check` validates them at build time, so
balancing is mostly a matter of editing these files.

## Search, sharing and icons

`index.html` carries the title, description, canonical URL, Open Graph and Twitter/X cards (with
the 1200x630 `public/og-image.png`) and JSON-LD structured data; the words come from
[`src/brand/site.ts`](../src/brand/site.ts), and `tests/scripts/brand.test.ts` keeps the two in
step. `public/` also holds the web app manifest, `browserconfig.xml`, `robots.txt` and
`sitemap.xml`. Icons are rendered from the SVGs in `src/brand/` by `pnpm brand`; commit its output.

## Decisions and reference

- [Product requirements document](product-requirements-document/city-builder.md)
- [Architectural decision records](architectural-decision-record/)
- [Glossary](../GLOSSARY.md)
- [Performance budget](performance-budget.md)
- [Release checklist](RELEASE.md)
- [Changelog](../CHANGELOG.md)
