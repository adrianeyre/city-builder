# Product Requirements Document: City Builder

**Name:** City Builder (see "Name" at the end)
**Author:** Adi
**Status:** Draft v0.6 (records the M5 Disasters and Transport and M6 Polish decisions; see Decisions and ADRs)
**Glossary:** [`GLOSSARY.md`](../../GLOSSARY.md) defines the canonical domain terms (Tile, Zone, Lot, Building, Tick, Command, ...)
**ADRs:** [`docs/architectural-decision-record/`](../architectural-decision-record/)
**Platform:** Web (desktop browsers first, tablet second)
**Language:** TypeScript (strict mode) end to end

---

## 1. Overview

A browser-based city-building simulation in the spirit of the classic zoning-and-services genre. The player lays out roads, zones land, provides power, water and services, balances a budget, and watches a living city grow, struggle and recover.

This is an **original game**. It borrows the well-known genre mechanics (zoning, demand, services, budget, disasters) but uses its own name, art, audio, UI and terminology. No trademarked names, logos, sprites, sounds or music from existing games are used.

### Vision

"Easy to start, hard to master, impossible to stop tweaking." A player should place their first road and zone within 30 seconds, and still be discovering systems 20 hours in.

### Goals

1. Deliver a satisfying, stable core loop in the browser with no install and no account.
2. Keep the simulation deterministic, testable and fast (50k+ tiles at a smooth tick rate).
3. Ship in small playable milestones, each deployable to the web automatically.
4. Make the codebase pleasant to extend: new building types, services and disasters should be data-driven where possible.

### Non-Goals (v1)

- Multiplayer or shared cities.
- Native mobile apps (a responsive web build is fine later).
- Realistic civil-engineering accuracy.
- Mod tooling (data-driven design should make this possible later, but no mod API in v1).
- Monetisation.
- Cloud saves (local-only in v1).
- Camera rotation (fixed isometric angle in v1).
- "Ops mode" that feeds real homelab metrics into the city (parked in Later).

---

## 2. Target Users

| Persona | Needs |
|---|---|
| **Nostalgic builder** | Familiar zoning loop, charm, low friction |
| **Casual player** | Short sessions, autosave, gentle difficulty, undo |
| **Optimiser** | Deep data views, heatmaps, budget levers, challenge scenarios |
| **Developer-curious** | Open, readable code; fun to fork |

---

## 3. Core Gameplay Pillars

1. **Zoning, not placing.** The player designates land use; the city decides what gets built.
2. **Everything is connected.** Roads carry traffic, traffic creates pollution, pollution lowers land value, land value shapes growth.
3. **Readable systems.** Every simulation layer has a heatmap overlay and a plain-language explanation of why something is happening.
4. **Gentle chaos.** Disasters and crises are dramatic but recoverable.

---

## 4. Feature Scope

### 4.1 MVP (Milestones 1-3)

**World and tools**
- Square logical tile grid rendered in a **2:1 isometric projection** (configurable map sizes: 64x64, 128x128, 256x256). Simulation stays on the flat grid; only the renderer knows about isometry.
- Terrain: grass, water, trees. Starting maps come from a basic seeded terrain generator (no sliders): the same seed always produces the same map.
- Elevation is simulation data from M1 (a per-tile heightmap), flat in the MVP, so later floods and road slopes need no world-model or save-format change.
- Camera: pan, zoom (3 discrete zoom levels plus smooth zoom between), edge-scroll, keyboard controls. Fixed isometric angle in MVP.
- Accurate tile picking and hover highlight under the isometric projection.
- See-through/cutaway toggle so tall buildings never hide the roads and zones behind them.
- Tools: road, bulldoze, zone paint (residential, commercial, industrial; low and high density), power line, power plant, water pump, query/inspect. There is no pipe tool: water is distributed by the road network ([ADR-0005](../architectural-decision-record/0005-water-distributed-by-roads.md)).
- Undo/redo for commands issued since the last tick. Every tick commits and clears the undo history ([ADR-0004](../architectural-decision-record/0004-undo-history-commits-on-tick.md)). The game does not auto-pause when a build tool is selected; the undo control is visibly available while paused and greyed out while time runs.

**Simulation**
- Fixed-timestep tick with adjustable speed (pause, 1x, 2x, 4x).
- Residential / Commercial / Industrial (RCI) demand model.
- Zone growth, upgrade and decay based on demand, utilities, access and land value.
- Population, jobs and basic happiness.
- Power and water coverage (network connectivity plus capacity).
- Basic traffic model (see 5.4).
- Budget: income from taxes, expenses from upkeep, adjustable tax rate.

**UI**
- Top bar: date, money, population, demand bars.
- Tool palette, speed controls, notifications feed.
- Query tool showing tile details (zone, land value, pollution, power, water).
- Save/load to browser storage, autosave.

### 4.2 Version 1.0 (Milestones 4-6)

- Service buildings: fire station, police station, clinic, hospital and school, each with road access, a coverage radius, a capacity and upkeep.
- Pollution (air, noise), crime, land value, and happiness heatmaps.
- Public transport: buses in v1.0; passenger rail follows in M7.
- Parks and landmarks that boost land value and happiness.
- Leisure venues (football stadium, ice rink) that raise happiness and land value but add noise and traffic.
- Game modes: Sandbox (unlimited money, no bankruptcy) and Standard.
- Simple stepped terrain elevation (hills, slopes for roads) rendered in the isometric view.
- Disasters: fire, flood, power outage, plus an optional "chaos monster" toggle.
- Advisors/notifications that explain problems ("Industry is polluting the east side, residents are leaving").
- Scenarios and goals (for example: reach 10,000 population with a positive budget).
- Import/export saves as a file; shareable city seed.
- Sound effects and ambient audio.

### 4.3 Milestone 7: Rail, Motorways and Air (post-1.0)

- Rail network (passenger only) with stations; trips switch between road and rail at stations. Level crossings where rail meets roads at the same level.
- Motorway network: a two-tile-wide dual carriageway with no lot frontage, joined to roads only at junctions, never crossing anything at the same level.
- Bridges over water and other networks (flyovers), in at least 10 bridge types: road (beam, arch, truss, suspension), motorway (concrete viaduct, cable-stayed, steel suspension) and rail (brick arch viaduct, steel truss, cantilever). Each type has its own maximum span, cost, upkeep and look.
- Airport: one per city, unlocked by population, raising commercial and industrial demand and making heavy noise.

### 4.4 Milestone 8: Planned City

- "Create City" on the Free city tab of the New City panel, opened from the Save / load panel (Standard or Sandbox, every map size; not for Scenarios) founds a **Planned city**: a city laid out from the Seed over about 75% of the reachable grass, whose empty zones then grow as usual ([ADR-0015](../architectural-decision-record/0015-planned-cities-laid-out-at-founding.md)).
- It has one connected road network, one connected rail network of several lines (a loop round the core where the land allows) with at least two stations, bus stops, a motorway across the map with flyovers and junctions, road and rail tunnels through hills on the outskirts, all six zones (residential, commercial and industrial at low and high density) in districts on a grid of blocks, power and water for the whole layout, fire, police, health and education coverage over every zone, and a seeded random selection of the other services, parks, leisure venues and landmarks. No airport.
- The same Seed always founds the same Planned city. There is no preview or reroll.

### 4.5 Later (Post-M8)

- Freight rail.
- School tiers (primary, secondary, university).
- A small airfield tier below the airport.

- 3D rendering mode.
- Hard difficulty mode.
- "Ops mode": optional homelab metrics feeding city events (for example, a failing container starts a fire).
- Seasons and weather.
- Day/night cycle (needs lighting tints plus separately rendered window-light sprites, because v1 bakes daytime lighting into every sprite).
- Citizen-level agent simulation (individual commuters).
- Terrain editing and procedural map generator with sliders.
- Mod support via JSON/TS data packs.
- Optional cloud saves.

---

## 5. Simulation Design

### 5.1 Principles

- **Deterministic:** the same seed plus the same inputs gives the same city. Uses a seeded PRNG (never `Math.random` in sim code). This makes bugs reproducible and enables replays and tests.
- **Separated from rendering:** the sim has no DOM or canvas dependency and can run headless in Node for tests and benchmarks.
- **Integers only:** each layer (land value, pollution, crime, elevation, etc.) is a flat integer typed array (`Uint8Array`, `Int16Array`, `Int32Array`) sized `width * height`. Money is whole units. `Math.random` and transcendental `Math.*` functions are lint-banned in `/src/sim` ([ADR-0002](../architectural-decision-record/0002-integer-only-simulation-state.md)).
- **Staggered updates:** expensive layers update on a rotating schedule (for example, different layers on different ticks) to keep frame time flat.

### 5.2 Time

- 1 tick = 1 in-game day (tunable). A "month" boundary triggers budget processing and growth evaluation.
- Speeds: Paused, 1x, 2x, 4x. 1x is a fixed number of ticks per real second, defined in `balance.ts`.

### 5.2a Zones, Lots and Buildings

- A **Zone** is a designation the player paints on tiles.
- The growth system groups contiguous same-zone tiles into a **Lot** and grows one **Building** on it. For example, four low-density residential tiles can merge into one 2x2 building.
- Bulldozing any tile of a lot destroys the whole building. The remaining tiles keep their zone and can grow again.

### 5.3 RCI Demand

Demand for each zone type is computed from global ratios:

- Residential demand rises with available jobs and falls with unemployment and bad happiness.
- Commercial demand rises with population and falls with a lack of customers or too many shops.
- Industrial demand rises with a surplus workforce and falls when jobs exceed workers.
- External-market baseline keeps early cities from stalling.

Demand is smoothed over time to avoid jitter. All coefficients live in a single `balance.ts` config so they can be tuned without touching logic.

### 5.4 Traffic

MVP approach (cheap and good enough):

1. Each developed zone tile generates trips proportional to its size and type.
2. Trips are assigned to the nearest connected road tile and routed with flow fields: one multi-source breadth-first search over the road network per destination type (jobs, shops). This keeps cost predictable no matter how many trips there are, and the result is deterministic. A* can come later alongside per-vehicle visuals.
3. Road tiles accumulate load per tick. Load over capacity creates congestion, which feeds noise and air pollution and reduces land value and growth.

Post-MVP: per-vehicle simulation for visual traffic, with the aggregate model still driving gameplay.

M5 additions (decisions 44 and 45): buses are a fourth node set over the road network, boarded and
left only at bus stops, adding one vehicle per busload to the road. Trips are loaded in three
increments; roads, stations and bus stops a part leaves over capacity cost more for the parts
after it, so traffic spreads over routes and modes.

### 5.5 Utilities

- **Power:** graph connectivity from plants to consumers via power lines or adjacent powered buildings. Power lines may share a tile with a road. Total supply versus demand gives a satisfaction ratio. Shortfalls cause brownouts (some buildings unpowered).
- **Water:** pumps must touch a road (or an underground water pipe). Water then reaches every tile served by the connected road network. Capacity works as for power. Water was first carried by roads alone ([ADR-0005](../architectural-decision-record/0005-water-distributed-by-roads.md)); underground pipes came later ([ADR-0011](../architectural-decision-record/0011-underground-pipes-and-cables.md)).
- **Kinds of plant and pump:** 14 power plants and 9 water pumps, as data in `src/data/utilities.ts`. Each type has its own footprint, capacity, price, upkeep and unlock population; plants also have their own air pollution and smoke, and some (tidal, hydroelectric, nuclear) must be beside water. Pumps are _surface_ pumps, which must be beside water, or _ground_ pumps (borehole, wind pump, water tower, rain tanks), which go anywhere. Any plant can suffer a power outage.
- **Unserved Zones:** every zoned tile (empty or with a growable Building) that the Power or Water network does not reach is shaded on the map and in the underground view: yellow with no power, blue with no water, red with neither. The colours match the utility badges, cables and pipes.

### 5.6 Layers

| Layer | Sources | Effects |
|---|---|---|
| Land value | Parks, services, water views, low pollution/crime | Growth, rent/tax yield, building level |
| Air pollution | Industry, heavy traffic, power plants | Happiness, land value, health |
| Noise | Roads, rail, industry | Happiness, land value |
| Crime | Poverty, density, lack of police | Happiness, decay |
| Fire risk | Density, industry, lack of fire cover | Fire disaster likelihood |
| Happiness | Aggregate of all the above plus jobs and taxes | Migration in/out |

Layers diffuse and decay each update (simple blur/decay kernels).

### 5.7 Economy

- Monthly income: property/zone tax scaled by building level, land value and tax rate.
- Monthly expenses: service upkeep, road and utility maintenance, loan interest.
- Optional loans with interest.
- Tax-rate sliders per zone type (v1.0).
- Standard mode: bankruptcy warning stage before hard-fail. Sandbox mode: unlimited money, no bankruptcy.
- A Planned city in Standard mode starts with enough funds to pay its upkeep for 24 months with no tax income, and never less than the usual starting funds ([ADR-0015](../architectural-decision-record/0015-planned-cities-laid-out-at-founding.md)).

### 5.8 Disasters

Event system driven by a scheduler plus random seeds: fire spread (neighbour-based), flood (low-lying tiles), outage (plant failure), optional monster. Each has a warning, an impact phase, and a recovery phase. Insurance-style cost relief may be added later.

As built in M5 (decisions 41 to 43): disaster types are data (`src/data/disasters.ts`). At each
Month boundary a seeded scheduler rolls for each type once the city is big enough (and only when
random disasters are on); Scenarios schedule their own; the disasters menu starts any of them.
Fire starts where fire risk is high and spreads to neighbouring buildings and trees, slowed and put
out by fire cover; floods rise over connected land up to the flood level, held back by flood walls;
an outage fails a plant until it is repaired; the monster walks edge to edge. What they wreck
becomes rubble, cleared when the recovery ends.

---

## 6. Technical Architecture

### 6.1 Stack

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript (strict) | Shared types between sim, renderer and UI |
| Build | Vite | Fast dev server, simple production build |
| Rendering | PixiJS (WebGL/WebGPU via Pixi) | Decided. 2D sprite-based isometric rendering: sprite batching, culling, render-texture chunk caching. Three.js with an orthographic camera remains the candidate for a later true-3D mode |
| UI | Svelte for panels/HUD over the canvas | Decided. Keep game state out of UI framework state; UI subscribes to a store |
| State/store | Small custom store | Sim writes read-only snapshots into it; UI subscribes |
| Simulation | Pure TS module running in a Web Worker | Keeps the main thread free for rendering and input |
| Persistence | IndexedDB (via idb or localforage) | Autosave plus manual slots, plus export/import as a compressed file |
| Testing | Vitest (unit and headless sim), Playwright (smoke/e2e) | Golden-seed regression tests |
| Lint/format | ESLint, Prettier, `tsc --noEmit` in CI | |
| Hosting | GitHub Pages (static) at **https://city-builder.adrianeyre.co.uk** | Decided. Custom domain, so production is served from `/`. Repo: `github.com/adrianeyre/city-builder`. Pure static site, no backend. No `SharedArrayBuffer` ([ADR-0003](../architectural-decision-record/0003-github-pages-hosting-without-sharedarraybuffer.md)) |
| CI/CD | GitHub Actions: lint, test, build, deploy on merge to main | PR previews at `https://city-builder.adrianeyre.co.uk/pr-preview/pr-N/` on the `gh-pages` branch, removed on close. Vite `base` is `/` for production and `/pr-preview/pr-N/` for previews. A `CNAME` file ships in `public/` so every deploy keeps the custom domain |
| Licence | MIT for code | Assets licensed separately and tracked in `/docs/ASSETS.md` |

### 6.2 High-Level Structure

```
/src
  /sim            # pure, deterministic, no DOM
    world.ts      # grid, tiles, layers (typed arrays)
    tick.ts       # fixed-timestep scheduler
    systems/      # demand, growth, traffic, power, water, services, economy, disasters
    balance.ts    # all tunable constants
    rng.ts        # seeded PRNG
    commands.ts   # player actions as serialisable commands
  /worker         # worker entry, message protocol (commands in, snapshots/diffs out)
  /render         # PixiJS scene, tile atlas, camera, overlays, animations
  /ui             # HUD, toolbars, panels, dialogs
  /input          # mouse, touch, keyboard mapping
  /data           # JSON/TS definitions: building types, zones, services, disasters
  /save           # serialisation, versioning, migration, IndexedDB
  /audio
/tests
/docs
```

### 6.3 Key Design Decisions

- **Command pattern:** every player action is a serialisable command applied to the sim. This gives undo/redo (within the current tick, see ADR-0004), replays, deterministic tests and a clean worker boundary.
- **Worker boundary:** the main thread sends commands and receives compact state diffs (changed tiles, updated stats) as transferable `ArrayBuffer`s, rather than the full world every frame. No `SharedArrayBuffer`, because GitHub Pages cannot send cross-origin isolation headers (ADR-0003).
- **Data-driven content:** buildings, zone rules, service ranges and disaster parameters are defined in data files with a typed schema, validated at build time.
- **Saves are snapshots:** every save is a full state snapshot with a schema version and a migration function, so old saves keep loading as the game evolves. Command logs are only for bug reports and golden tests, tied to a build, and never a save format ([ADR-0001](../architectural-decision-record/0001-saves-are-versioned-snapshots.md)).
- **Chunked rendering:** tile map is split into chunks; only dirty and visible chunks are re-rendered.

### 6.4 Performance Targets

| Metric | Target |
|---|---|
| Render | 60 FPS on a mid-range laptop at 128x128 |
| Sim tick | Under 8 ms average for 128x128 at 1x speed; staggered heavy layers under 16 ms worst case |
| Large map | 256x256 playable at 30+ FPS |
| Initial load | First playable screen in under 3 s on broadband and under 5 MB transferred, using 1x sprites |
| Full assets | 2x (HiDPI) sprites stream in the background after first play and are cached for repeat visits. Total asset budget about 50 MB |
| GPU memory | Sprite atlases use GPU-compressed textures (KTX2) to keep 256x256 cities within a mid-range laptop's GPU memory |
| Save size | Under 2 MB for a large city (compressed) |

### 6.5 Browser Support

Latest two versions of Chrome, Edge, Firefox and Safari. Input: mouse and keyboard first; touch gestures in a later milestone.

### 6.6 Isometric Rendering

**Projection**
- Uses the common game-art "2:1 isometric" (technically dimetric): each tile is a diamond twice as wide as it is tall, which gives clean pixel lines. Base tile size 128x64 px (tunable).
- Logical tile `(x, y)` with elevation `z` maps to the screen as:
  - `sx = (x - y) * tileW / 2`
  - `sy = (x + y) * tileH / 2 - z * heightStep`
- The inverse transform powers mouse picking. It must account for elevation (test the candidate tile and its neighbours) and is covered by round-trip unit tests.

**Depth sorting**
- Painter's algorithm: draw back to front, ordered by `x + y`, then by elevation and layer.
- Multi-tile buildings (2x2, 3x3) use their front-most tile as the sort key, or are split into slices if they overlap neighbours incorrectly.
- Tall buildings can hide what is behind them, so the see-through toggle fades or cuts away buildings in front of the cursor and hides upper floors on demand.

**Layers**
1. Ground and terrain (static, cached per chunk as render textures).
2. Roads, rails and zone overlays (auto-tiled using a 4-bit neighbour mask, 16 variants plus junctions).
3. Objects: buildings, trees, landmarks (sprites with sort keys, never baked into chunk textures, because they must sort against each other).
4. Dynamic: vehicles, citizens, fire, smoke, disaster effects. Effects (smoke, fire, water shimmer) are real-time PixiJS particles and shaders, not pre-rendered frame sequences.
5. Overlays: heatmaps drawn as tinted diamonds, plus selection and hover highlights.
6. UI (screen space, separate from the world camera).

**Chunking and culling**
- Ground layer split into 16x16 tile chunks, re-rendered only when dirty and drawn only when visible.
- Object sprites culled to the viewport with a margin, and batched through a texture atlas.

**Art specification**
- **High-resolution, professional, pre-rendered art.** Every building, tree and terrain sprite is rendered offline from a 3D model in Blender. The game draws 2D sprites; it does not render 3D in real time ([ADR-0006](../architectural-decision-record/0006-pre-rendered-3d-sprites.md)).
- **Style:** stylised diorama, meaning clean, slightly simplified models with high-quality materials, soft lighting, ambient occlusion and baked soft shadows. It should read like a miniature model city. Full rules are in [`docs/ART-BIBLE.md`](../ART-BIBLE.md).
- **Tile footprint:** 128x64 diamond at 1x. Buildings occupy whole-tile footprints (1x1, 2x2, 3x3 to start).
- **Resolutions:** every model is rendered to a 4x master (512x256 per tile), which is archived. The game ships 1x (128x64) and 2x (256x128) atlases exported from it, and the renderer chooses by screen pixel density and zoom level. A sharper zoom level can be added later from the masters without re-rendering.
- **Texture format:** atlases ship as KTX2 / Basis Universal (UASTC for buildings), with a WebP fallback ([ADR-0007](../architectural-decision-record/0007-ktx2-compressed-sprite-atlases.md)).
- Sprites are anchored at the bottom corner of their footprint, with a consistent light direction (top-left) and fixed daytime lighting (no day/night in v1).
- Building levels (small, medium, large) per zone type, plus construction and abandoned variants.
- **Pipeline:** a template Blender scene and render script (in the private art repo) fix the camera (orthographic, true 2:1), lights and render settings. Every model, whether made by us, bought or commissioned, is re-rendered through the template, so assets from different sources look like one set. The same setup re-renders Buildings and the plane from all four sides for camera rotation.
- **Sourcing:** CC0 placeholders through M3. Final art from M4 is bought commercial models (licensed for use in an open-source game) and/or commissioned work, re-rendered through the template.
- **Source art storage:** `.blend` files, 4x masters and licensed packs live in a separate private repo (`city-builder-art`, Git LFS). The public repo holds only exported 1x/2x sprites and the atlas-packing build step ([ADR-0008](../architectural-decision-record/0008-private-art-source-repo.md)).

**Camera rotation**
- The map turns in quarter turns, all the way round (four views), with buttons and keys; the point at the centre of the screen stays put ([ADR-0010](../architectural-decision-record/0010-camera-rotation-in-quarter-turns.md)).
- Rotation remaps logical to view tiles through one transform (`src/render/orientation.ts`) before `project()`, so depth sorting, picking, cliffs and ramps work unchanged in every view. The simulation never knows about it.
- Buildings and the plane have four-facing art rendered through the Blender template; every other sprite is drawn from its existing variants (auto-tiles by the rotated neighbour mask, straight pieces by the rotated axis).

**Performance notes**
- Avoid per-frame re-sorting of static objects: keep a sorted list and update only on change.
- Watch overdraw from large overlapping sprites; keep atlases tight and trim transparent pixels.

---

## 7. UX and Art Direction

- **Visual style:** high-resolution, professional-looking 2:1 isometric art in a stylised diorama style (see 6.6 and `docs/ART-BIBLE.md`). One palette, one light direction and one render template for every asset.
- **Overlays:** one-click heatmaps for each layer with a legend.
- **Feedback:** every failure state surfaces a plain-language notification with a "show me" button that jumps the camera to the problem.
- **Onboarding:** short guided first city (roads, zone, power, watch it grow), skippable.
- **Accessibility:** colour-blind-safe heatmap palettes, scalable UI, remappable keys, reduced-motion option, light and dark colour modes (following the system by default) and six themes, each meeting WCAG 2.2 AA.
- **Audio:** light ambient loops, tool and event sound effects, volume sliders, mute by default until first interaction (browser autoplay rules).
- **Assets:** original, commissioned, bought (licensed for use in an open-source game) or openly licensed (CC0 or equivalent), with licences tracked in `/docs/ASSETS.md`.

---

## 8. Milestones and Acceptance Criteria

### M1: Foundation
- Vite + TypeScript + PixiJS project scaffolded with CI and auto-deploy.
- Isometric tile grid renders with correct depth sorting; camera pan and zoom work; screen-to-tile picking and hover highlight are accurate (unit-tested round trip).
- Placeholder isometric tiles and building sprites in a texture atlas.
- Simulation runs in a Web Worker from the start: commands go in, transferable diffs come back (ADR-0003).
- Road tool, bulldoze tool and undo/redo working via the command system across the worker boundary. Placement is free until M3.
- Headless sim runs in Vitest; seeded PRNG in place; integer-only lint rules active in `/src/sim`.
- Seeded terrain generator (water, trees, flat elevation layer).
- GitHub Pages deploy on merge, plus PR preview subfolders.
- **Done when:** a player can build and remove roads on a seeded map and the site deploys on merge.

### M2: Living Zones
- Zone painting (R/C/I, low density).
- RCI demand, growth and decay; population and jobs counters.
- Power network (plants, lines) and water network (pumps on the shoreline, distributed by roads) with capacity.
- Tick loop (in the existing worker) with speed controls; each tick commits the undo history.
- **Done when:** zoned areas visibly develop only when connected to roads and utilities.

### M3: Money and Saving
- Budget, tax rate, monthly cycle, notifications. Placement costs, with full refunds on undo (ADR-0004).
- Query tool.
- Save/load (IndexedDB), autosave, export/import.
- Basic traffic load on roads (flow fields).
- **Done when:** a city can be grown, saved, reloaded and survives a 30-minute soak test without drifting or crashing.

### M4: Services and Layers
- Fire, police, health, education with coverage.
- Land value, pollution, crime, happiness layers with heatmaps.
- High-density zones and building levels.
- Final art begins: art bible signed off, Blender template and render script working, first final-quality building set replaces placeholders.
- **Done when:** service placement measurably changes outcomes and heatmaps explain why.

### M5: Disasters and Transport
- Fire, flood (using the elevation layer), outage disasters.
- Bus network; improved traffic assignment.
- Parks and landmarks.
- **Done when:** a disaster can be survived and recovered from using player tools. Checked by
  `tests/balance`: a grown city is hit by each disaster and, with the player's tools, is back to at
  least 85% of its population within 30 months.

### M6: Polish and Release
- Scenarios and goals, Sandbox and Standard modes, onboarding, audio, settings, accessibility pass.
- Performance pass against the targets above.
- Balance pass on `balance.ts`.
- All placeholder art replaced. Reference city scene (fixed seed and command list) screenshot-tested with Playwright in CI.
- **Done when:** public v1.0 release with a landing page and changelog, and all art passes a manual review against the art bible.

### M7: Rail, Motorways and Air
- Rail network, level crossings and stations; passenger trips switch between road and rail at stations (aggregate model); trains drawn moving on busy track.
- Motorway network and junctions.
- Bridge framework and the 10 bridge types across roads, motorways and rail, over water and as flyovers.
- Airport.
- Every new building, network piece and bridge type is final-quality art through the Blender template and passes the art-bible checklist; no placeholder ships.
- **Done when:** a city can run passenger rail and a motorway across a river on bridges, with an airport, and the heatmaps and traffic show their effect.

### M8: Planned City
- "Create City" option on the Free city tab, in Standard and Sandbox, on 64, 128 and 256 maps.
- The layout is produced while founding, from the Seed, with no Commands, costs, unlocks or Undo history; saves are unchanged ([ADR-0015](../architectural-decision-record/0015-planned-cities-laid-out-at-founding.md)).
- **Done when**, for many seeds on every map size, a test confirms that:
  1. All roads form one connected Road network.
  2. All rail forms one connected Rail network, and every Station touches both rail and road.
  3. Every zoned tile has road access and power, water, fire, police, health and education coverage.
  4. All six zone types are present, over about 75% of the reachable grass (or as much as fits on a poor map).
  5. After 12 simulated months, residential, commercial and industrial buildings have all grown, population is above 1,000, and a Standard city is still solvent (its funds never went negative). The months and threshold were set during implementation (`tests/sim/planned.test.ts`).
  6. The same Seed founds an identical layout every time.

---

## 9. Testing and Quality

- **Unit tests** for each simulation system with small hand-built worlds.
- **Golden-seed tests:** run N ticks from a known seed and snapshot key metrics; changes must be deliberate.
- **Property tests** for save/load round trips and command undo/redo (state after do-then-undo equals the original).
- **Benchmarks** in CI to catch tick-time regressions.
- **E2E smoke test** (Playwright): load the page, place a road, zone, advance time, save, reload.
- **Error reporting:** global error handler with an optional, opt-in crash report.

---

## 10. Risks and Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Scope creep ("just one more system") | Never ships | Strict milestone gates; anything new goes to Later |
| Sim too slow on large maps | Poor experience | Worker, typed arrays, staggered layers, benchmarks in CI from M1 |
| Balance feels bad | Not fun | Central `balance.ts`, golden-seed tooling, frequent playtests |
| Art bottleneck (isometric needs more sprites and angles) | Looks unfinished | Art bible and Blender render template from M4; bought or commissioned models re-rendered through one pipeline; placeholder CC0 art through M3; ship fixed-angle first, rotation later |
| High-resolution art bloats download or GPU memory | Slow load, stutter | 1x sprites first and 2x streamed later; KTX2 GPU compression; 50 MB asset budget tracked in CI |
| Bought asset licences forbid open-source redistribution | Legal risk | Source models stay in the private art repo; only rendered sprites are public; licence checked before purchase |
| Isometric depth-sorting glitches (tall or multi-tile buildings) | Visual bugs, wrong clicks | Sort-key rules defined in 6.6, visual test scene with tricky cases, picking round-trip tests, see-through toggle |
| Trademark/IP issues | Takedown risk | Original name, art, audio and terms; no copied assets; check name availability before launch |
| Browser storage limits or clearing | Lost cities | Export/import files; clear warnings; optional cloud saves later |
| Safari/Firefox quirks | Bugs | Cross-browser smoke tests in CI |

---

## 11. Decisions

All open questions from v0.2 are resolved. Hard-to-reverse decisions have ADRs.

| # | Question | Decision |
|---|---|---|
| 1 | Camera rotation | Fixed isometric angle in v1, with all projection through one `project()` function. Added after v1 in quarter turns ([ADR-0010](../architectural-decision-record/0010-camera-rotation-in-quarter-turns.md)) |
| 2 | Rendering library | PixiJS |
| 3 | UI framework | Svelte with a small custom store |
| 4 | Water | No pipes: pumps sit on the shoreline and touch a road, and roads distribute water ([ADR-0005](../architectural-decision-record/0005-water-distributed-by-roads.md)) |
| 5 | Difficulty | Sandbox and Standard in v1.0. Hard moves to Later |
| 6 | Persistence | Local-only (IndexedDB plus file export/import). Saves are versioned snapshots ([ADR-0001](../architectural-decision-record/0001-saves-are-versioned-snapshots.md)) |
| 7 | Licence | Open source, MIT for code. Assets tracked separately |
| 8 | Ops mode | v1 non-goal, parked in Later |
| 9 | Hosting | GitHub Pages, no `SharedArrayBuffer`, PR previews in subfolders ([ADR-0003](../architectural-decision-record/0003-github-pages-hosting-without-sharedarraybuffer.md)) |
| 10 | Sim numerics | Integers only, lint-enforced ([ADR-0002](../architectural-decision-record/0002-integer-only-simulation-state.md)) |
| 11 | Undo semantics | Undo covers only commands since the last tick; each tick commits the history. No auto-pause ([ADR-0004](../architectural-decision-record/0004-undo-history-commits-on-tick.md)) |
| 12 | Speeds | Paused, 1x, 2x, 4x |
| 13 | Elevation | Simulation data from M1, flat in the MVP |
| 14 | MVP maps | Basic seeded terrain generator, no sliders |
| 15 | Zones and buildings | Zone, Lot and Building model (see 5.2a and the glossary) |
| 16 | Power lines on roads | Allowed to share a tile |
| 17 | Traffic routing (M3) | Flow fields per destination type |
| 18 | "3D" art | High-resolution sprites pre-rendered from 3D models in Blender, not real-time 3D ([ADR-0006](../architectural-decision-record/0006-pre-rendered-3d-sprites.md)) |
| 19 | Art style | Stylised diorama (see `docs/ART-BIBLE.md`) |
| 20 | Art sourcing | CC0 placeholders through M3, then bought and/or commissioned models re-rendered through one template |
| 21 | Load budget | First play within 5 MB / 3 s at 1x; 2x streamed; about 50 MB total |
| 22 | Sprite resolution | 4x masters archived; 1x and 2x atlases shipped |
| 23 | Texture format | KTX2 / Basis (UASTC) with WebP fallback ([ADR-0007](../architectural-decision-record/0007-ktx2-compressed-sprite-atlases.md)) |
| 24 | Source art storage | Private `city-builder-art` repo with Git LFS; only exported sprites are public ([ADR-0008](../architectural-decision-record/0008-private-art-source-repo.md)) |
| 25 | Effects | Real-time PixiJS particles and shaders |
| 26 | Lighting | Fixed daytime only in v1; day/night moves to Later |
| 27 | Visual quality gate | Reference city screenshot tests in CI, plus manual art review in M6 |
| 28 | Service buildings | Road access, coverage radius, capacity and upkeep. Health has a clinic and a hospital; education one school (tiers in Later) |
| 29 | Leisure venues (M5) | Football stadium and ice rink: happiness and land value up, noise and traffic nearby, unlocked by population |
| 30 | Rail (M7) | Passenger only, aggregate trips via stations; trains are decoration. Freight in Later |
| 31 | Motorways (M7) | Two tiles wide, no frontage, junctions only, never cross at the same level |
| 32 | Bridges (M7) | 10 bridge types with maximum spans; over water and as flyovers; rail meets roads at level crossings or bridges |
| 33 | Airport (M7) | One per city, unlocked by population, demand boost and heavy noise |
| 34 | Art for new content | Each set has its own art issue; final-quality art blocks release, not sim work |
| 35 | Costs (M3) | Every building command is charged when applied and refunded exactly by undo. Building the city cannot afford is refused; demolition never is (free when the city cannot pay), so a city in trouble can always cut costs |
| 36 | Bankruptcy (M3) | Standard mode: 12 months in debt as a warning stage (nothing new can be built, a countdown and a monthly notification), then bankruptcy stops time |
| 37 | Traffic assignment (M3) | Flow fields per destination type (jobs, shops). Road tiles over capacity cost more in a second pass, as crowded stations do, so traffic spreads to other routes |
| 38 | Save storage (M3) | Snapshots stay JSON (ADR-0001), gzip-compressed with the platform `CompressionStream` in IndexedDB slots and `.citybuilder` files. A loaded city is not recomputed, so it carries on exactly as if it had never been saved |
| 39 | Density and levels (M4) | Density is per-tile data painted with the zone; a building's level (1 to 3) rises and falls with land value. Both scale residents, jobs, utility use and tax |
| 40 | Stepped terrain (M5) | Seeded hills in whole steps (up to 3), the shore at water level, never more than one step between neighbours. Roads and rail climb one step a tile on ramps; motorways, placed buildings and grown lots need level ground |
| 41 | Disasters (M5) | Data-driven, each with warning, impact and recovery; part of the world state and saves (version 4). Random disasters are on for a new city, off for older saves; the chaos monster is off by default. Starting one from the menu and repairing a plant are Commands, so they are undoable while paused |
| 42 | Disaster damage (M5) | Fire, flood and the monster turn Buildings into rubble (one 1x1 Lot per tile, Zones kept); rubble is cleared when the recovery ends or can be bulldozed sooner. Flooded Buildings lose power and water and flooded roads close |
| 43 | Disaster tools (M5) | Fire cover slows and puts out fires; flood walls stop floods; a failed plant is repaired after the impact or at once for a fee |
| 44 | Buses (M5) | Bus stops beside roads; a bus node set over road tiles in the flow field; one vehicle per busload on the road; buses drawn as decoration |
| 45 | Traffic assignment (M5) | Incremental: three equal parts, with congestion, station and bus stop crowding penalties updated between them (replaces the single re-pass of decision 37) |
| 46 | Parks and landmarks (M5) | Data-driven placeables with no road needed, raising land value and happiness with distance; landmarks unlock by population |
| 47 | Effects (M5) | Smoke, fire and water glints as pooled, capped PixiJS particles from the atlas, culled to the view and off under reduced motion |
| 48 | Modes (M6) | Standard and Sandbox, chosen in a new-city dialog and kept in the save. Sandbox charges nothing, never goes into debt and unlocks everything |
| 49 | Scenarios (M6) | Data-driven: seed, size, funds, disaster options and scheduled disasters, goals and a time limit. Checked at each Month boundary; afterwards the city carries on |
| 50 | Advisors (M6) | Computed in the worker at each Month boundary from the Layers and the budget, ranked by severity, naming the part of the map as seen on screen |
| 51 | Onboarding, audio and settings (M6) | A guided first city that follows the city's state; audio synthesised with Web Audio (no recordings), silent until the first interaction; settings (UI scale, reduced motion, rebindable keys, volumes) in local storage |
| 52 | Visual regression (M6) | The reference city (`?scene=reference`) is screenshot-tested against Linux baselines rendered in the Playwright Docker image, so they match CI |
| 53 | Planned city (M8) | "Create City" on the Free city tab lays a working city out from the Seed while founding, not by Commands: free, unlock-blind, no Undo, saves unchanged. Zones start empty and grow; about 75% of reachable grass in districts on a grid of blocks; one road and one rail network (at least two stations), bus stops, all six zones, full utilities and core service coverage, a seeded random selection of extras; no motorway or airport. Standard funds cover 24 months of upkeep. No preview or reroll ([ADR-0015](../architectural-decision-record/0015-planned-cities-laid-out-at-founding.md)) |

---

## 12. Success Metrics

- Core loop playable and fun by M2 (self-playtest: can you lose an hour without noticing?).
- Zero crashing bugs in a 1-hour soak test at v1.0.
- Median new-player time to first developed zone under 2 minutes.
- Page load and performance targets met on a mid-range laptop.

---

## Name

The project is called **City Builder**. It is a plain, descriptive genre name rather than a brand. It is fine for an open-source hobby project, but too generic to trademark and hard to search for. If the game is ever promoted more widely, revisit the name and check domain, GitHub, npm and trademark availability before launch.
