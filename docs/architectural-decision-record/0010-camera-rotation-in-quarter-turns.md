---
status: accepted
---

# The camera rotates in quarter turns, through one view transform, with four-sided Building art

The player can turn the whole map round, all 360 degrees, in four quarter turns. Rotation is a renderer concern only: the simulation, saves, Commands and the worker never see it. The renderer maps every city tile to a *view* tile (`src/render/orientation.ts`: a point (x, y) on a W x H map lands at (H - y, x) per clockwise quarter turn) and then projects view tiles exactly as before. Depth sorting, half-tile slicing, picking, cliffs on the faces towards the viewer, ramps, chunk culling and overlays all run on view tiles, so none of them needed a second code path.

## Considered Options

- **Free (continuous) rotation.** Needs real-time 3D, which [ADR-0006](0006-pre-rendered-3d-sprites.md) rejected for this game. Pre-rendered sprites only exist at the angles they were rendered from.
- **Rotate `project()` itself.** Every caller assumes the bottom corner of a tile is (x + 1, y + 1) and that x + y orders tiles from back to front; a rotated projection breaks both, in many places.
- **A view transform in front of `project()` (chosen).** Each layer converts city tiles to view tiles once, at the point where it positions something.

## Consequences

- **Art.** The key light stays at the top-left of the screen in every view, so the Blender render turns the model, not the camera or the light (the art repo's `view_matrix`). Only sprites that look different from each side get extra renders: every Building and the plane, as `<frame>_r1` to `<frame>_r3`, where `WxH` stays the city footprint (on screen, views 1 and 3 swap it, and the atlas anchors know). Auto-tiles (roads, rail, motorways, junctions, crossings, power lines, flood walls) use the variant for the rotated neighbour mask, straight pieces (Bridge decks, Stations' track, trains and buses) the variant for the rotated axis, and a Bridge's start and end swap when its axis points back towards the viewer. Trees, ground, zones and effects are drawn as they are.
- **Building backs.** Models had detail only on the two faces the unturned camera sees. They now have windows and detail on every wall, so a turned view never shows a blank back.
- **Atlases.** Each turned view's renders are packed into their own atlas (`view1` to `view3`, 1x and 2x, KTX2 and WebP). The first load is unchanged, and the game loads a view's pages only when the player turns to it, at the density in use, and frees them on turning away, so a turned map holds one extra view in GPU memory. Shipping the extra views raises the total size of the site, though no player downloads every file; see the [performance budget](../performance-budget.md).
- **Turning** rebuilds the tile layers for the new view (as on load) and keeps the city point at the centre of the screen in place. Placement tools treat the cursor as the footprint's back corner on screen, so Buildings grow away from the viewer in every view.
- Rotation is not saved: a city always opens unturned.
