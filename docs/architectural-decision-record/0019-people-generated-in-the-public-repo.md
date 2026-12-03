---
status: accepted
---

# People are generated in the public repo from the CC0 MakeHuman base mesh

The Explorer and everyone dressed like them (pedestrians, riders, swimmers, audiences) looked amateur next to the rest of Explore: blocky bodies, faces of a few hundred triangles and clothes that were shells of the body. Players asked for people as good as the best of the art. Modelling convincing human anatomy from scratch in code is a research project of its own, so the bodies now start from the [MakeHuman](http://www.makehumancommunity.org/) base mesh, morph targets, skeleton and skin weights, which are released under CC0 1.0. Everything worn and the faces' features are still modelled in code.

- **A generator in `tools/people`.** Plain Python run in headless Blender (numpy and Blender's decimation and ray casts) builds the twelve Figures from MakeHuman morphs, then fits faces, hair, clothes, shoes, headwear and accessories to them and writes the GLBs and the manifest's `explorer` section. The MakeHuman data is downloaded by `fetch-makehuman.sh`, never committed.
- **Skinned, not rigid.** Bodies and clothes carry four joint weights a vertex, so elbows, knees and shoulders bend smoothly. Pieces are still split into the old segment nodes, so hiding a covered body part and fitting a necklace to the top being worn work as before.
- **Cloth fitted per build, accessories per top.** A garment is an offset of the smoothed body, cut along a field and relaxed. Necklaces, scarves and bags are fitted over each kind of top (fitted, shirt, knit, jacket, bulky), with a node for each top; the nodes share one mesh.
- **Budgets.** Every piece is decimated to a triangle budget with its open edges fixed, then quantized and Meshopt-compressed. Body segments a garment covers completely are listed in `hides`, so they are not drawn.

## Considered Options

- **Keep the people in the private art repo ([ADR-0008](0008-private-art-source-repo.md)).** That repo exists to keep commercially licensed models and large binary sources out of the public one. Neither applies: the generator is code, and its only input is CC0 data fetched at build time. Keeping it public lets anyone rebuild or extend the people.
- **Buy or download finished rigged characters.** The licences forbid redistribution or do not allow the whole wardrobe to be fitted to them, and they would not match the rest of the art.
- **Model the bodies from primitives in code (as before).** It is what made the people look amateur.
- **Generate from MakeHuman's CC0 base in the public repo (chosen).**

## Consequences

- Regenerating the people needs Blender and Node, not the art repo: `python3 tools/people/build_all.py` (see its README).
- The map's pavement sprites are still rendered in the art repo from its own copy of the Explorer models ([ADR-0016](0016-pedestrians-dressed-at-run-time.md)).
- `docs/ASSETS.md` credits MakeHuman for the base mesh. The exported GLBs remain CC0 1.0.
