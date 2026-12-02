---
status: accepted
---

# Final sprites are modelled in code with Blender's Python API

The final art is not bought or commissioned. Every sprite is an original model built by a Python script in the private `city-builder-art` repo, using Blender's API (`bpy`), and rendered through the same template scene ([ADR-0006](0006-pre-rendered-3d-sprites.md), [ADR-0008](0008-private-art-source-repo.md)). A small shared library holds the projection, the palette, modelling helpers (boxes, roofs, windows, cylinders, bars and cables) and the render settings; one module per sprite family registers its sprites by frame name. One command re-renders any set of sprites from nothing.

## Considered Options

- **Bought model packs re-materialed in the template.** These are fast to get, but they are hard to match to this game's exact footprints (1x1 to 8x10 tiles, sprites exactly as wide as their footprint for depth slicing), their licences can forbid redistributing even renders, and packs from different sources drift apart in style.
- **Commissioned models.** These give the best quality, but they cost money and lead time, and every later change needs the artist again.
- **Models built in code (chosen).** Every sprite fits its footprint exactly by construction, auto-tile families (16 road, rail, motorway, junction, crossing, power line and flood wall variants, 60 bridge pieces) are generated from the same code as their neighbours so their edges always meet, and the whole set shares one palette and one light. Any change, such as a new footprint, a new building level or camera rotation (Later), is a re-render.

## Consequences

- There are no third-party model licences. The rendered sprites are original work, dedicated to the public domain (CC0 1.0) like the placeholders they replace, and listed in [`ASSETS.md`](../ASSETS.md).
- Art quality depends on the modelling code. The art bible's review checklist still applies to every sprite, and the owner's review against it is the last gate before a release ([`RELEASE.md`](../RELEASE.md)).
- The public repo keeps only the exported `@1x` and `@2x` PNGs. The 4x masters, the template `.blend` and the scripts stay in the art repo (Git LFS), as ADR-0008 says.
- The SVG placeholder generator (`scripts/placeholder-art.ts`) is removed.
- The camera is the true 2:1 dimetric projection (Blender rotation X 60°, Y 0°, Z 45°). The art bible's earlier figure of X = 63.435° was the angle of tile edges on screen, not the camera's.
