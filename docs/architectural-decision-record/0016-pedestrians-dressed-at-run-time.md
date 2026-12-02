---
status: accepted
---

# Pedestrians are dressed at run time: tinted sprite layers on the map, merged skinned meshes in Explore

Players asked to see people walking the streets on the map and in Explore, each randomly dressed and at the quality of the rest of the art. A city can show a couple of hundred people on the map and a couple of dozen round the camera in Explore, and every one should look different. Pre-rendering or exporting every combination of figure, clothes and colours is impossible, so the dressing has to happen at run time, within the first-load budget and the frame budget.

- **The same people in both views.** Both are built from the Explorer's own Figures, hair and wardrobe (the art repo's `blender/explorer/`), with the same walk cycle (`src/explore/gait.ts`, ported to the art repo as `explorer/gait.py`), so the map's people look like the people in Explore.
- **Map: tinted layers.** Twelve figures, one per Figure in its own everyday outfit, are rendered walking in the four directions (eight walk frames and a standing frame). Each frame is split into layers rendered in white (skin, hair, top, bottoms, shoes, and a hat or bag), each holding only the pixels where it is the surface seen, plus the shadow. The game draws a person as a container of these sprites, each tinted with that person's colour from the Explorer palette, depth-sorted with the vehicles. Twelve shapes times the palette's colours give hundreds of thousands of looks from 2,808 small frames.
- **Map: an atlas of its own.** The frames go into a `people` atlas (about 100 KB at 1x, 220 KB at 2x) that streams in after first play, so the first load does not grow. Until it arrives, nobody is drawn.
- **Explore: one draw per person.** Each pedestrian gets a random look: any Figure, hair style, colours, face, Outfit and sometimes a held item. Every piece shown is merged into one indexed `SkinnedMesh` whose bones are the Explorer's joint pivots, with the chosen colours baked into the vertex colours, so every pedestrian shares one material and is one draw call (two with see-through parts). Pieces over about 15,000 triangles (bags, some neckwear) are left out, and a budget per quality tier caps how many there are.
- **Decoration only.** Like the moving vehicles, pedestrians are drawn from the main-thread mirror (map) or the paused city's copy (Explore), never simulated, never issue a Command and are never saved.

## Considered Options

- **Pre-render every outfit and colourway on the map.** It is the simplest to draw, but even a few colours per garment multiply into tens of thousands of frames, far over the asset budget.
- **One sprite per frame, recoloured by a shader from mask channels.** It would halve the sprites, but a custom shader per sprite breaks Pixi's batching, and hundreds of people would cost hundreds of draws.
- **The low-poly people library used inside Buildings, in Explore.** It is cheap, but it reads as toys next to the Explorer at street level, and the user asked for high quality.
- **The Explorer's own `ExplorerFigure` for each pedestrian.** It looks right, but it is about 45 meshes and several materials a person: two dozen people would add a thousand draw calls.
- **Tinted layers on the map and merged skinned meshes in Explore (chosen).**

## Consequences

- People frames are a sprite family of their own: a 20x24 canvas at 1x with the ground 20 px down, not a footprint, named `people/p<NN>_<heading>_<frame>_<layer>` (see the art bible). The atlas packer and its tests know about them.
- Edges where two layers meet are only as exact as their anti-aliasing: the art repo checks that the layers drawn in order match a plain render of the whole figure.
- The Explorer's GLB pieces now load with their indexing kept, which also shrinks the Explorer's own meshes.
- The reference city waits for the people atlas before it is ready, so its screenshots do not depend on when the people arrive.
