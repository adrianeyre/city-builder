# Performance budget

The performance targets from PRD §6.4 (and decisions 21 to 23), what checks each one, and what was
last measured. The load budgets are checked on every CI run by `pnpm budgets`
([`scripts/check-budgets.ts`](../scripts/check-budgets.ts)), which fails the build when one is
exceeded and prints the table below.

## Targets

| Target (PRD §6.4)                                                         | How it is checked                                               | Last measured                                       |
| ------------------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------- |
| Render: 60 FPS on a mid-range laptop at 128x128                           | By hand (headless Chromium below)                               | **59 FPS** panning a 128x128 map                    |
| Sim tick: under 8 ms average at 128x128, 1x; heavy layers under 16 ms     | `pnpm bench` on every CI run, compared with the base branch     | **1.3 ms** median (4.8 ms dense); month boundary of a grown city about **10 ms** |
| Large map: 256x256 playable at 30+ FPS                                    | By hand (headless Chromium below)                               | **60 FPS** panning a 256x256 map                    |
| Initial load: first playable screen under 3 s and under 11 MB, 1x sprites | `pnpm budgets` (size only; time is by hand)                    | **12.18 MB** transferred (budget 12.5 MB; the PRD's 5 MB until the 100 new Buildings, 10.5 MB until the 100 more vehicles, 11 MB until the ten attractions and 105 more vehicles) |
| Full assets: 2x streamed after first play, cached; about 50 MB in total, 320 MB with rotation, the 100 new Buildings, the 21 power plants and pumps, and the ten attractions and 105 more vehicles | `pnpm budgets`             | **313.5 MB** in total (budget 320 MB)               |
| GPU memory: KTX2 atlases keep a 256x256 city within a mid-range laptop    | KTX2 pages are built and loaded wherever the GPU can take them  | 2x atlas: 38 MiB compressed against 151 MiB as RGBA |
| Save size: under 2 MB compressed for a large city                         | `pnpm bench` (fails over 2 MB)                                  | **190 KiB** for a dense 256x256 city                |
| Explore: 60 FPS at 128x128 on a mid-range laptop ([ADR-0014](architectural-decision-record/0014-explore-in-real-time-3d.md)) | By hand (headless Chromium, below); adaptive quality holds it on slower GPUs | **60 FPS** (vsync), 3.6 M triangles, 146 draw calls |
| Explore: 30+ FPS at 256x256 on a mid-range laptop                         | By hand (headless Chromium, below)                              | **60 FPS** (vsync), 2.0 M triangles, 128 draw calls |
| Explore's code and models load only when it opens | `pnpm budgets` keeps Explore's code and GLBs out of the first load and checks them against their own budget (335 MB) | **362.06 MB** of Explore files (budget 375 MB, raised from 245 MB for the people built from MakeHuman and their 100 more things to wear, then from 335 MB for the ten attractions and 105 more vehicles), none in the first load (which grows 9.4 KiB, for the pin) |

## What counts

- **First load** is what the browser fetches before the first playable screen: `index.html`, the
  JS and CSS it loads, every other built JS chunk (Pixi's start-up chunks and the simulation
  worker; counting them all errs on the safe side), `atlas@1x.json`, and the 1x images. Text files
  count at their gzip size, as GitHub Pages sends them; images and WebAssembly count raw. The 1x
  images count as the larger of the two ways the game can load them: the WebP page, or the KTX2
  page plus the transcoder (`libktx.js` and `libktx.wasm`) that reads it.
- **Total assets** is every file in `dist/` at its raw size, except source maps, which players
  never download (4.54 MB, reported separately).
- A player downloads one format of the atlas, never both, and a turned view's atlas (`view1` to
  `view3`, [ADR-0010](architectural-decision-record/0010-camera-rotation-in-quarter-turns.md)) only
  when they turn the map that way. The total counts every file regardless, so it is about twice
  what any one player can download.
- The 2x atlas is not part of the first load: it is fetched in the background after first play,
  only on a HiDPI screen or when the camera zooms past 1 (`src/render/atlas.ts`). The browser's
  HTTP cache keeps both atlases for repeat visits.

## Pedestrians

The people on the map's pavements ([ADR-0016](architectural-decision-record/0016-pedestrians-dressed-at-run-time.md))
come in an atlas of their own, streamed in after first play, so the first load is unchanged
(10.23 MB with the emergency vehicles). Measured on 1 December 2026 from `pnpm build`:

| Atlas | Frames | Page | WebP | KTX2 |
| --- | ---: | --- | ---: | ---: |
| `people@1x` | 2,808 | 4096x420 | 91 KiB | 110 KiB |
| `people@2x` | 2,808 | 4096x1616 | 218 KiB | 229 KiB |

With their JSON (1.2 MB each, gzipped by GitHub Pages) they add about 3 MB to the total assets.
At most 240 people walk the map, each a container of up to seven tinted sprites that Pixi batches
with the other objects; they are hidden at the furthest zoom.

In Explore, up to 24 pedestrians (14 on the third quality tier, 8 on the lowest) walk round the
camera. Each is one skinned draw built from the Explorer's own pieces (no bags or heavy
neckwear), about 28,000 triangles on average, and casts a shadow only within 40 m. Measured in
the reference city in headless Chromium (Apple M-class GPU, 1600x900, quality tier 2), 13
pedestrians added about 0.37 M triangles (1.40 M to 1.77 M) and 10 draw calls (220 to 230), and
the frame rate stayed at 60 FPS (vsync).

## Explore

Explore ([ADR-0014](architectural-decision-record/0014-explore-in-real-time-3d.md)) is a second
renderer, Three.js, in chunks of its own (`explore-*`) that load only when the player drops the
Explorer pin. `pnpm budgets` reports them apart from the first load, with the GLB models and their
manifest, against a budget of their own (375 MB; a visit downloads only the models its city uses and the Explorer pieces worn). It was raised from 90 MB to 115 MB for the street-level detail, then to 210 MB for the high-quality pass: rebuilt vehicles with distance copies, people, bikes and animals in 85 Buildings, and the Explorer's new bodies, hair and 109 more choices (one file per style and build). Then to 220 MB for the street-level pass on every placeable Building, the fleet vehicles that stand at them and the emergency vehicles. Then to 245 MB for the hundred more road vehicles, and to 335 MB for the people built from the MakeHuman base mesh ([ADR-0019](architectural-decision-record/0019-people-generated-in-the-public-repo.md)) with 100 more things to wear (about 87 MB; a visit fetches only the Figure, hair and Outfit worn). Then to 375 MB for the ten attraction venues and their drivable vehicles, the racecourse's drivable motorhomes and horse van, and 105 more road vehicles (about 37 MB, 362 MB in all).

Measured on 1 December 2026, from `pnpm build` then `pnpm budgets`, after the high-quality pass:

| Measure                                                       |      Size |    Budget |
| ------------------------------------------------------------- | --------: | --------: |
| First load                                                    |  10.13 MB |  10.50 MB |
| Explore code (Three.js, the 3D scene, the texture transcoder) |   1.42 MB |           |
| GLB models (1,464 files: models, distant stand-ins, Explorer) | 195.29 MB |           |
| GLB manifest                                                  |   0.44 MB |           |
| **Explore total**                                             | 197.16 MB | 210.00 MB |

After the 12 emergency vehicles (measured the same way on 1 December 2026), the first load is
10.22 MB of 10.50 MB (48 more sprites in the 1x atlas) and Explore 200.69 MB of 210.00 MB (24 more
GLBs, 1,488 files in all, 198.75 MB, and a 0.49 MB manifest); no budget changed.

Measured again on 1 December 2026 after the street-level pass on every transport, power, water,
safety, health, leisure, park and landmark Building, with the fleet vehicles that only stand at
Buildings (bicycles, riderless motorbikes, go-karts, a golf buggy and a tractor), and with the
emergency vehicles:

| Measure                                                       |      Size |    Budget |
| ------------------------------------------------------------- | --------: | --------: |
| First load                                                    |  10.23 MB |  10.50 MB |
| Explore code (Three.js, the 3D scene, the texture transcoder) |   1.45 MB |           |
| GLB models (1,522 files: models, distant stand-ins, Explorer) | 210.11 MB |           |
| GLB manifest                                                  |   0.71 MB |           |
| **Explore total**                                             | 212.26 MB | 220.00 MB |

The Explore budget was raised from 210 MB to 220 MB for it. The vehicles standing at Buildings
are not modelled into them: each Building's manifest entry lists them (`props`), and Explore parks
the shared fleet models there (the fire engines are the emergency fleet's own), so 226 parked
vehicles cost no more than the 17 new fleet models. The same goes for the people walking round
Buildings (`actors`), who are drawn with the Explorer's own Figures.

Of the GLB models, the Explorer is about 70 MB: every Figure, hair style, Outfit style, accessory
and held item, each for every build. A visit fetches one Figure, one hair style and the pieces
worn, a few MB.

The first load grows by 9.4 KiB (10,590,677 bytes before, 10,600,299 after): the Explorer pin
itself and the code that opens Explore. Everything else Explore needs comes later.

### Frame rate

Measured on 30 November 2026 in headless Chromium at 1920x1080, running and turning through a busy
city (`EXPLORE_FIXTURE=1 pnpm vitest run tests/explore/perfCity.test.ts` writes it: a road grid,
rail, and growable Buildings of every level and density on nine tiles in ten), with the quality
the game starts at:

| City    | GPU                                  | Frame rate        | Triangles a frame | Draw calls |
| ------- | ------------------------------------ | ----------------- | ----------------: | ---------: |
| 128x128 | Apple M5 Max (Metal)                 | 60 FPS (vsync)    |             2.6 M |        199 |
| 256x256 | Apple M5 Max (Metal)                 | 60 FPS (vsync)    |             2.4 M |        165 |
| 128x128 | SwiftShader (software, on the CPU)   | 11 FPS            |             2.4 M |        194 |

#### After the street-level detail

Measured on 30 November 2026 after every model gained street-level detail (window frames, glazing
bars and sills on every Building, roof coverings with ridge tiles, gutters, leaf clusters on trees,
rounded kerbs, profiled rails, lamp posts and benches; see [ASSETS.md](ASSETS.md)). The run moves
the Explorer to 24 spots round the middle of the city, turning 45 degrees each time and walking
for 0.9 s, and samples Explore's own counters. The same run on the models before the change:

| City    | Models | Frame rate         | Triangles a frame (mean, max) | Draw calls |
| ------- | ------ | ------------------ | ----------------------------: | ---------: |
| 128x128 | before | 60 FPS (vsync)     |                 2.53 M, 3.04 M |        147 |
| 128x128 | after  | 60 FPS (vsync)     |                 3.59 M, 4.23 M |        146 |
| 256x256 | before | 60 FPS (vsync)     |                 1.59 M, 2.03 M |        127 |
| 256x256 | after  | 59.8 FPS (min 58)  |                 2.01 M, 2.55 M |        128 |

Full-detail triangles across the models grew about 1.5x for Buildings (3.72 M to 5.46 M in all),
2.3x for trees and 1.4x to 3x for roads, rail, motorways, bridges and power lines. The distance
copies grew much less (Buildings' from 1.27 M to 1.59 M triangles, mostly the new trees on their
lots), because they are built without the street-level detail. Draw calls are unchanged: the
detail is part of each model's one instanced draw. Quality stayed at the top tier throughout.

#### After the high-quality pass

Measured on 1 December 2026 with everything in: the finishing passes (ambient occlusion from the
depth buffer at three-quarter resolution, a grade), procedural surface relief, grass round the
camera, rebuilt vehicles, people, bikes and animals in 85 Buildings and the new Explorer, in the
128x128 busy city at 1600x900, top quality tier, M5 Max (Metal): **60 FPS (vsync)**, about
**5.1 M triangles** and **211 draw calls** a frame. The grass adds about 0.8 M triangles (one
instanced draw); the occlusion and finish add two full-screen passes but no geometry pass, since
the occlusion reads the depth the city already wrote. People, animals and small props sit only in
each Building's full-detail copy, so they drop out with it at 110 m; vehicles switch to copies of
about a fifth of their triangles beyond 45 m. The finishing passes and grass run on the top two
quality tiers only, so adaptive quality sheds them first on slower GPUs.

#### Vehicles and people at Buildings

Measured on 1 December 2026 in headless Chromium at 1600x900 on the M5 Max (Metal), in a Planned
city (seed 77), at the quality tier the tests start at (the third), sampling 24 spots round the
middle like the runs above. The same city on `main` before the change:

| City    | Models | Frame rate      | Triangles a frame (mean, max) | Draw calls (mean, max) |
| ------- | ------ | --------------- | ----------------------------: | ---------------------: |
| 128x128 | before | 59.9 FPS        |                1.30 M, 2.54 M |               144, 202 |
| 128x128 | after  | 59.8 FPS        |                1.44 M, 2.65 M |               177, 264 |
| 256x256 | before | 59.9 FPS        |                1.82 M, 2.45 M |               227, 279 |
| 256x256 | after  | 59.7 FPS        |                2.16 M, 3.01 M |               303, 482 |

Most of the extra draw calls are the people. Each one is a Figure whose limbs move, so it cannot
be one instanced draw: its garments' tints are baked into their colours and its parts merged per
joint, which brings a person to about 20 draws, and only the nearest four cast shadows. At most
16, 12, 8 or 4 are drawn (by quality tier), within 70 m. Vehicles at Buildings are parked, and
instanced like the kerbside ones, within 150 m.

The M5 Max is well above a mid-range laptop, and SwiftShader well below one (it is the e2e tests'
renderer). What keeps a mid-range laptop at its target:

- Repeated models are instanced, one draw per model; each model's parts are merged into one
  geometry with its materials baked into vertex attributes.
- Full detail only within 110 m (44 m for trees); beyond, simplified stand-ins (about 30% of the
  triangles) to the fog's edge at 620 m. Rock faces and retaining walls are modelled only within
  160 m, where the ground's textured cliffs take over.
- Every instance is culled against a slightly widened view, except within 40 m, where things
  behind the camera can cast shadows into view; the lists are refilled only when the camera has
  moved 3 m or turned 5 degrees.
- Real-time shadows cover 150 m round the camera only.
- Vehicles (about 15,000 triangles for a car in full detail) draw their distance copies (about a
  fifth of that, opaque glass, no interior) past 45 m, parked ones included; the M5 Max rows above
  were measured again with them.
- **Adaptive quality**: when frames average under 50 a second, Explore steps down a tier
  (resolution, then shadow map size and draw distances) and steps back up when there is room.

Leaving Explore frees every texture and buffer it made on the GPU; the e2e tests check it after
each of three visits.

## Last measurement

Measured on 29 November 2026 after adding 13 more power plants and 8 more water pumps (each
rendered from all four sides, another 168 frames at 1x and 2x) and their tool icons, from
`pnpm build` then `pnpm budgets`:

| Measure                                     |      Size |    Budget |
| ------------------------------------------- | --------: | --------: |
| `index.html` and the JS and CSS it loads    |   0.32 MB |           |
| Other JS chunks and the simulation worker   |    57 KiB |           |
| 1x atlas images (WebP)                      |   9.70 MB |           |
| **First load**                              |  10.09 MB |  10.50 MB |
| **Total assets** (raw, without source maps) | 278.48 MB | 290.00 MB |
| Source maps                                 |   5.24 MB |           |

The power plants and pumps put 1 MB more into the 1x atlas and 31 MB more into the 2x and
turned-view atlases. As before, both budgets were raised to fit (10.5 MB and 290 MB) rather than
lowering the quality of the renders.

### After the second 50 new Buildings

Measured on 28 November 2026 after adding 50 more Buildings (each rendered from all four sides,
another 400 frames at 1x and 2x) and their tool icons, from `pnpm build` then `pnpm budgets`:

| Measure                                     |      Size |    Budget |
| ------------------------------------------- | --------: | --------: |
| `index.html` and the JS and CSS it loads    |   0.31 MB |           |
| Other JS chunks and the simulation worker   |    55 KiB |           |
| 1x atlas images (WebP)                      |   8.71 MB |           |
| **First load**                              |   9.09 MB |   9.50 MB |
| **Total assets** (raw, without source maps) | 247.42 MB | 260.00 MB |
| Source maps                                 |   5.17 MB |           |

The second batch of Buildings put 2.8 MB more into the 1x atlas and 85 MB more into the 2x and
turned-view atlases. As before, both budgets were raised to fit (9.5 MB and 260 MB) rather than
lowering the quality of the renders. The tool icons stay out of the atlas and load only when a menu
opens.

### After the first 50 new Buildings

Measured on 28 November 2026 after adding 50 new Buildings (each rendered from all four sides, 400
new frames at 1x and 2x) and the 3D tool icons ([ADR-0012](architectural-decision-record/0012-3d-tool-icons.md)),
from `pnpm build` then `pnpm budgets`:

| Measure                                     |      Size |    Budget |
| ------------------------------------------- | --------: | --------: |
| `index.html` and the JS and CSS it loads    |   0.28 MB |           |
| Other JS chunks and the simulation worker   |    51 KiB |           |
| `atlas@1x.json` (2 pages)                   |     7 KiB |           |
| 1x images (WebP, the larger way)            |   5.90 MB |           |
| **First load**                              |   6.24 MB |   6.50 MB |
| **Total assets** (raw, without source maps) | 162.87 MB | 170.00 MB |
| Source maps                                 |   4.88 MB |           |

The new Buildings' default views put 1.84 MB more into the 1x atlas, which took the first load past
the PRD's 5 MB, and their 2x and turned-view renders took the total past 110 MB. Both budgets were
raised to fit (6.5 MB and 170 MB) rather than lowering the quality of the renders, as was done for
camera rotation below. The tool icons are separate small WebP files, not in the atlas and not part
of the first load except the dozen on the rail; the menus' icons load only when a menu opens. Vite
must not inline them into the JS (`?no-inline` in `src/ui/icons.ts`): inlined, they added 0.26 MB
to the first load.

The seasonal grass and trees (35 frames, below) were merged after this measurement and add about
0.14 MB to the first load.

### Before the 50 new Buildings

Measured on 28 November 2026 with the final art (451 sprites rendered in Blender, among them the
UK fleet's 180: five trains and 40 road vehicles, each facing four ways; plus 234 renders of the
Buildings and the plane from the other three sides for camera rotation), from `pnpm build` then
`pnpm budgets`:

| Measure                                    |    Size |   Budget |
| ------------------------------------------ | ------: | -------: |
| `index.html` and the JS and CSS it loads   | 0.28 MB |          |
| Other JS chunks and the simulation worker  |  48 KiB |          |
| `atlas@1x.json` (2 pages)                  |   6 KiB |          |
| 1x images (WebP, the larger way)           | 4.20 MB |          |
| **First load**                             | 4.53 MB |  5.00 MB |
| **Total assets** (raw, without source maps) | 104.97 MB | 110.00 MB |
| Source maps                                | 4.78 MB |          |

Camera rotation took the total from 33.5 MB to 101.6 MB, so its budget was raised from the PRD's
50 MB to 110 MB rather than shrinking the Building renders. The first load did not change, because
the turned views are separate atlases. What one player can download, all densities and every view
in a single format: **48.2 MB** with KTX2 and **55.3 MB** with WebP. One turned view at 2x is
8.4–9.5 MB (KTX2) or 9.5–10.4 MB (WebP); at 1x it is 2.1–2.5 MB (KTX2).

The UK fleet (180 vehicle frames, which are not rendered per view because each already faces all
four ways) added 0.31 MB to the first load and 2.2 MB to the total. Its frames are mostly
transparent, so they compress well; the 1x atlas now spills a sliver onto a second page.

The seasons (five new trees in four seasons, and spring, autumn and winter frames of the three
original trees and both grass tiles: 35 frames) added 0.14 MB to the first load and about 1 MB to
the total. They are in the main atlas, which every view uses, so they are not rendered per view.

The placeholder art measured 1.63 MB and 7.07 MB. Rendered art, with its soft shading, compresses
far less than flat shapes: the 1x page as lossless WebP was 6.06 MB on its own, over the first-load
budget, so WebP pages are now near-lossless (quality 60, which moves pixel values by a step or two
at most) and the 1x page is 3.75 MB.

### Atlases

Each page is at most 4096 px wide and 3072 px tall: 4096 px is the largest texture every target
GPU takes, and 4096x3072 (12 megapixels) is the most the WASM Basis encoder takes in one image.
Pages are sized to their content in whole 4x4 blocks rather than rounded up to a power of two.

| Page         | Size (px) | Sprites |    WebP |    KTX2 |
| ------------ | --------: | ------: | ------: | ------: |
| `atlas@1x`   | 4032x3068 |     431 | 4.13 MB | 3.29 MB |
| `atlas@1x-1` |  4032x136 |      55 |  72 KiB |  49 KiB |
| `atlas@2x`   | 3344x2668 |       4 | 2.11 MB | 2.10 MB |
| `atlas@2x-1` | 3988x2840 |      21 | 4.20 MB | 3.74 MB |
| `atlas@2x-2` | 3900x2944 |      69 | 4.49 MB | 3.96 MB |
| `atlas@2x-3` | 3904x3048 |     270 | 3.09 MB | 2.15 MB |
| `atlas@2x-4` | 3904x1192 |     122 | 0.39 MB | 0.28 MB |
| `view1@1x`   | 4048x2016 |      78 | 2.54 MB | 2.11 MB |
| `view1@2x`, `-1`, `-2` | up to 3896x2752 | 78 | 9.25 MB | 8.29 MB |
| `view2@1x`   | 4048x2056 |      78 | 2.46 MB | 2.03 MB |
| `view2@2x`, `-1`, `-2` | up to 3988x2672 | 78 | 9.05 MB | 7.97 MB |
| `view3@1x`   | 4048x2116 |      78 | 2.71 MB | 2.34 MB |
| `view3@2x`, `-1`, `-2` | up to 3896x2956 | 78 | 9.91 MB | 9.04 MB |

| Scale | Pages | WebP download | KTX2 download | GPU memory as RGBA (WebP) | GPU memory compressed (KTX2) |
| ----- | ----: | ------------: | ------------: | ------------------------: | ---------------------------: |
| 1x    |     2 |       4.06 MB |       3.23 MB |                    47 MiB |                       12 MiB |
| 2x    |     5 |      13.9 MB  |      11.8 MB  |                   175 MiB |                       44 MiB |

KTX2 holds Basis Universal UASTC with Zstandard supercompression. Pixi transcodes it to BC7, ASTC
4x4, ETC2 or BC3 (all 8 bits per pixel) on the GPU it finds. The KTX2 transcoder adds 211 KiB of
JS (47 KiB gzipped) and 697 KiB of WebAssembly (counted raw, though it gzips to 310 KiB) to the
first load where KTX2 is used.
Once the 2x atlas is swapped in, the 1x pages are unloaded, so only one density is held at once.
At most one turned view is held as well (loaded on the turn, freed on turning away), which adds
about 26 MiB compressed (2x KTX2) while the map is turned. Turning takes 80–200 ms on a 256x256
map in headless Chromium with software rendering, including loading that view's atlas from cache.

## Simulation

Measured with `pnpm bench` on 27 November 2026 (an Apple laptop; CI runners are slower, which is
why CI compares against the base branch rather than fixed numbers):

| Benchmark                                         | Median   | Budget                      |
| ------------------------------------------------- | -------: | --------------------------- |
| Tick, 128x128 with a road grid                    |  1.28 ms | 8 ms                        |
| Tick, 128x128 dense city (every tile built)       |  4.79 ms | 8 ms                        |
| A Month, 256x256 (30 Ticks, one month boundary)   |   140 ms | 480 ms (16 ms a Tick)       |
| A Month of the balance city at 9,500 residents    |  42.6 ms | 74 ms; the boundary Tick about 10 ms against 16 ms |
| Save, dense 256x256 city, gzip-compressed         | 190 KiB  | 2 MB                        |

The M5 traffic model runs three assignment passes (decision 37, improved): it is the largest part
of the month-boundary Tick, and still well inside the 16 ms worst case.

## Rendering

Measured on 27 November 2026 in headless Chromium (Playwright, 1280x800, an Apple laptop's GPU),
holding a pan key for three seconds so ground chunks keep rendering, with smoke, water glints and
the water shimmer shader running:

| Scene                                  | Frames a second |
| -------------------------------------- | --------------: |
| The reference city (64x64, six months) |              61 |
| A new 128x128 map                      |              59 |
| A new 256x256 map                      |              60 |

A mid-range laptop's browser, a grown city and the 2x atlas on a HiDPI screen still need checking
by hand before the release (see `docs/RELEASE.md`).
