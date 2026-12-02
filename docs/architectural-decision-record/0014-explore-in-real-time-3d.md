---
status: accepted
---

# Explore renders the city in real-time 3D with Three.js

The map view stays as it is: pre-rendered sprites drawn by PixiJS ([ADR-0006](0006-pre-rendered-3d-sprites.md)). Explore is a second, separate renderer. It uses Three.js and draws the city in real time at street level, from GLB meshes exported by the same `bpy` model scripts that render the sprites ([ADR-0009](0009-sprites-modelled-in-code.md)). This is the "optional mode" that ADR-0006 left for later. ADR-0006 still holds for the map view.

## Considered Options

- **Babylon.js.** It comes with physics and more features built in, but it is heavier, and the PRD had already named Three.js as the candidate for a 3D mode.
- **Low-poly stand-ins built at runtime from tile data.** There would be no export step, but the 3D world would no longer look like the city the player built.
- **Sprites drawn as billboards.** This is cheap, but sprites are baked from four fixed angles and break up at street level.
- **Three.js with GLB exports of the existing models (chosen).**

## Consequences

- Three.js and the GLB files load only when the player presses Explore. The map view's first load stays the same size.
- The art repo gains a GLB export next to the sprite render. The public repo gets only the exported `.glb` files, as [ADR-0008](0008-private-art-source-repo.md) requires. They are CC0 like the sprites.
- Lighting at street level is real time rather than baked, so it will not match the sprites exactly.
- The simulation is paused and Explore issues no Commands, so determinism and saves are unaffected.
