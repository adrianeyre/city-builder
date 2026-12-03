# People

The generator for every person in Explore: the Explorer's twelve Figures, their hair, faces,
clothes and accessories, which the pedestrians, riders, swimmers and audiences are dressed from too
([ADR-0019](../../docs/architectural-decision-record/0019-people-generated-in-the-public-repo.md)).
It writes the GLBs in `public/explore/models/explorer/` and the `explorer` section of
`public/explore/manifest.json`. What the pieces are and how the game fits them together is in
[docs/3d-models/explorer.md](../../docs/3d-models/explorer.md).

## Requirements

- Blender 5 or later on the `PATH` (it runs headless, `blender -b`; its bundled Python has numpy).
- Node 20 or later (to compress the GLBs; `build_all.py` installs glTF-Transform into `out/npm`).
- The MakeHuman base data: `./fetch-makehuman.sh` downloads it into `.cache/` (not committed).

## Building

```sh
./fetch-makehuman.sh                  # once
python3 build_all.py                  # everything, on all cores but two (about 10 minutes)
python3 build_all.py --only top,shoes # just some kinds (the rest come from the last build)
npx prettier --write ../../public/explore/manifest.json
```

`build_all.py` runs `build_job.py` in parallel Blender processes, one per Figure (its GLB, then its
hair styles) and one per build and slot. Neckwear and bags run last because they lie over the tops'
surfaces. Every piece is decimated to a triangle budget (`lod.py`; open edges stay where they are,
so a garment's parts still meet), then quantized and Meshopt-compressed (`compress.mjs`). The
manifest keeps the names it already has and takes the rest from the tables in the code.

## Looking at the pieces

Each `preview_*.py` renders a studio shot with Cycles (its first line says how to call it), for
example:

```sh
blender -b -P preview_lineup.py -- out/tops.png sam:parka:jeans ana:sundress:jeans
blender -b -P preview_hats.py -- sam cap,fedora,beret out/hats
blender -b -P preview_acc.py -- out/bags.png view=full sam:tshirt:bag:backpack
blender -b -P preview_face.py -- arthur out/face.png eyes=narrow beard=full
```

`shots.mjs` takes screenshots of people in the running game (`pnpm dev` first).

## Files

| File                         | What it makes                                                                                                   |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `mh.py`                      | Reads the MakeHuman base mesh, morph targets, skeleton and weights.                                             |
| `body.py`                    | The six builds and twelve Figures: morphs, the rest pose, closed hands, game joints and skin weights.           |
| `skin.py`                    | Skin colour, ambient occlusion and the subsurface tint baked into vertex colours.                               |
| `figure.py`                  | A Figure's GLB: the body split into segments, with every face choice.                                           |
| `face.py`                    | Eyes, brows, noses, mouths, beards, glasses, details and earrings, fitted to each face.                         |
| `hair.py`                    | The 28 hair styles, grown on each Figure's scalp, with a cropped version for under hats.                        |
| `cloth.py`                   | The cloth model: a garment is an offset of the smoothed body, cut along a field, relaxed and split per segment. |
| `garments.py`                | Tops and bottoms.                                                                                               |
| `shoes.py`                   | Shoes on a last (a toe box over the foot), with soles, laces and straps.                                        |
| `hats.py`                    | Headwear on an envelope of the build's heads with room for flattened hair.                                      |
| `accessories.py`             | Neckwear and bags over every kind of top, wristwear and gloves.                                                 |
| `lod.py`                     | Decimation to a triangle budget.                                                                                |
| `glb.py`, `geom.py`, `bl.py` | GLB writing, mesh helpers and Blender helpers.                                                                  |

## Credits

The bodies are built on the [MakeHuman](http://www.makehumancommunity.org/) base mesh, morph targets,
default skeleton and skin weights, which the MakeHuman team released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Everything else (faces, hair,
clothes and accessories) is modelled here in code. The exported GLBs are CC0 1.0, like the rest of
the game's art ([docs/ASSETS.md](../../docs/ASSETS.md)).
