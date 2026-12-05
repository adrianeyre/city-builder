# Attractions and fleet

The generator for the ten attraction venues (tank museum, rocket pad, balloon field, watersports
lake, dodgems, motocross track, miniature railway, zip wire, aerodrome and monster truck arena),
the vehicles you drive and fly at them, the racecourse's motorhomes and horse van, and the 105 road
vehicles added with them (a hundred cars, vans, motorhomes and motorbikes, and five hypercars).
Every model is original work, modelled in code with Blender's Python API, and dedicated to the
public domain under CC0 1.0 like the rest of the art ([Assets](../../docs/ASSETS.md)). What they are
is in [Leisure venues](../../docs/3d-models/leisure-venues.md) and
[Vehicles](../../docs/3d-models/vehicles.md).

It writes:

- the GLBs (full detail and a `.lod.glb` distance copy) in `public/explore/models/vehicles/`,
  `buildings/` and `rides/` (the miniature railway's cars);
- their entries in `public/explore/manifest.json`: wheels, turrets and rotors, a venue's parked
  vehicles (`props`), its people and riders (`actors`) and its rides; and the racecourse's and the
  water park's changes (`manifest.py`, `RACECOURSE_PROPS`, `data/waterpark_slides.json`);
- the map sprites in `assets/sprites/` (a vehicle heading four ways, a venue from all four sides)
  and each venue's tool icon in `assets/icons/`.

## Requirements

- Blender 5 or later on the `PATH` (it runs headless, `blender -b --factory-startup`).
- Node 20 or later: `build_all.py` installs glTF-Transform into `out/npm` to compress the GLBs, and
  the sprites are downscaled with the repo's `sharp` (run `pnpm install` first).

## Building

```sh
python3 build_all.py --jobs 12                       # everything (about 25 minutes)
python3 build_all.py --only tankmuseum,tank-          # just some models (by name prefix)
python3 build_all.py --stage build,compress,manifest  # models only, no sprites
npx prettier --write ../../public/explore/manifest.json
pnpm atlas                                           # pack the new sprites
```

The stages are `build` (each model in a Blender process: `build_job.py`, from `catalogue.py` and
`venues.py`), `compress` (`compress.mjs`: quantized, Meshopt-compressed), `sprites`
(`render_job.py`, then `downscale.mjs` to the committed `@2x` and `@1x`) and `manifest`
(`manifest.py`, which updates only the entries it builds). Intermediate files go to `out/`, which
is not committed.

## The pieces

| File                                                         | What it makes                                                                                                               |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| `catalogue.py`                                               | Every model by its game id, and how each is built                                                                           |
| `venues.py`                                                  | The ten venues: their ground, buildings and scenery, parked vehicles, people, riders and rides                              |
| `lib/cars.py`, `lib/vans.py`, `lib/motos.py`, `lib/hyper.py` | Cars, vans and motorhomes (and the racecourse's), motorbikes, and the five hypercars                                        |
| `lib/tanks.py`                                               | The eight tanks, each from a few numbers, with a `turret` node that turns                                                   |
| `lib/fun.py`                                                 | The rocket, balloons, jet ski, speedboat, dodgem, quad bike, biplane and monster truck                                      |
| `lib/vehicle.py`, `lib/core.py`                              | Shared parts: bodies, wheels, decals, materials and lamps                                                                   |
| `lib/scenery.py`                                             | The venues' furniture: ground, slabs, buildings, hangars, trees, hedges, fences, lamps, benches, flags and standing figures |
| `lib/export.py`, `lib/sprite.py`                             | The GLB export (with its distance copy) and the sprite renders                                                              |
| `docs_render.py`, `docs_images.mjs`                          | The docs' pictures: each model as Explore draws it, and its map sprite, as WebP                                             |
| `preview.py`                                                 | Studio shots of models as they are built, before export, to check them by eye                                               |
| `shots.mjs`                                                  | Screenshots in the running game, for checking the art in Explore                                                            |
| `data/measure_waterpark.py`                                  | Measures the water park's flumes (their centrelines) for its slide rides                                                    |

## The docs' pictures

```sh
blender -b --factory-startup -P docs_render.py -- out/docs "vehicle|out/raw/vehicles/tank-tiger_l1_1x1_xp.glb|tank-tiger_l1_1x1_xp" ...
node docs_images.mjs out/docs ../.. buildings/tankmuseum_l1_5x4_a vehicles/tank-tiger_l1_1x1_xp ...
```
