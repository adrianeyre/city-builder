# Art Bible

The rules every sprite must follow so that art from different sources (made by us, bought or commissioned) looks like one professional set. See PRD §6.6 and ADRs 0006 to 0008.

## Style

- **Stylised diorama:** clean, slightly simplified forms with crisp bevels, high-quality materials and soft lighting. It should read like a well-made miniature model city.
- Simplify detail, but never make it look cheap. Avoid noisy photo textures, harsh outlines and flat unlit shading.
- Every building must read clearly at the 1x zoom level. Check its silhouette and zone colour first, detail second.

## Camera

- Orthographic camera at the exact 2:1 dimetric angle: elevation **30°**, azimuth 45°, which is Blender rotation **X = 60°, Y = 0°, Z = 45°**. A tile's edges then run at arctan(0.5) ≈ 26.565° on screen, which is where that number comes from; it is not the camera's elevation (an elevation of 26.565° gives 0.447:1 diamonds, not 2:1). The template scene has this preset; never change it per model.
- One Blender unit is one tile; a unit of height is 78.4 px at 1x (128 · cos 30° / √2).
- One tile is 128x64 px at 1x; 2x is 256x128; masters are 4x at 512x256.

## Lighting

- One key light from the **top-left** of the screen, warm daylight, with soft shadows.
- Cool sky fill light plus ambient occlusion. Fixed daytime only (no day/night in v1).
- Shadows are baked into the sprite and fall towards the bottom-right, kept within the footprint.

## Palette and materials

- One shared colour palette and material library in the template scene. New models are re-materialed from the library, not shipped with their own.
- Zone colour cues: residential warm (greens and roof reds), commercial cool (blues and glass), industrial neutral (greys, ochre, rust). The swatches are the palette in the art repo's `blender/cbart/mats.py`; a small one-off accent (a sign, a livery stripe) may use its own colour.
- Heatmap colours (colour-blind-safe) are separate from the art palette and must never be confused with it.

## Render settings

- Cycles, transparent background, denoised, colour management fixed in the template: the Standard view transform, so palette colours come out as specified (AgX greyed the zone cues), with the light levels set so only small highlights reach white.
- Render the 4x master, then downscale to 2x and 1x with high-quality filtering. Never render 1x directly.
- The canvas is fitted to the model when it is rendered (its full footprint width, and its height to the model's top plus a few pixels), so nothing is trimmed afterwards: trimming the width would break the half-tile depth slices.

## Sprite rules

- Anchor point: the bottom corner of the footprint diamond.
- Footprints are whole tiles: 1x1, 2x2 or 3x3 for zone buildings, and larger, possibly rectangular, for services, venues and the airport (up to the 8x10 football stadium). Nothing hangs over a neighbouring tile, not even a shadow: shadows land on the sprite's own lot or on a shadow catcher over its footprint.
- Each growable zone building has small, medium and large levels (1 to 3), at low and high density.
- Effects (smoke, fire, water shimmer) are not baked in; they are added in real time.

## File naming

`<category>/<zone-or-type>_<level>_<footprint>_<variant>@<scale>.png`, for example `buildings/res-low_l1_1x1_a@2x.png`.

Buildings and the plane are also rendered with the map turned one, two and three quarter turns clockwise, for camera rotation ([ADR-0010](architectural-decision-record/0010-camera-rotation-in-quarter-turns.md)): `<name>_r1` to `<name>_r3`, for example `buildings/house_l1_2x2_a_r2@2x.png`. The footprint in the name stays the one in the city; in views 1 and 3 it is turned, so `W` and `H` swap on screen. The model turns, the camera and light do not, so every view is lit from the screen's top-left. Every wall of a Building is detailed (windows, doors at the back or side where they make sense), since each one faces the viewer in some view.

Pedestrians are a family of their own: `people/p<NN>_<heading>_<frame>_<layer>@<scale>.png`, for example `people/p03_xp_05_top@2x.png`. `<NN>` is the figure (`00` to `11`), `<heading>` the way they walk (`xp`, `xn`, `yp`, `yn`, as for vehicles), `<frame>` `00` to `07` for the walk cycle and `08` standing, and `<layer>` one of `shadow`, `skin`, `hair`, `top`, `bottom`, `shoes` and `extra` (a hat or bag). Every frame is a 20x24 canvas at 1x (40x48 at 2x) with the ground under the figure 20 px down, the centre of the canvas across. The tinted layers are rendered in white, and each holds only the pixels where it is the surface seen, so drawn in that order they make the whole person with no seams. A figure in a dress has no `bottom` layer, and one with no hat or bag no `extra` layer.

## Review checklist (M6 gate)

- [ ] Camera and anchor match the template exactly (tested against the reference city scene).
- [ ] Light direction, shadow softness and palette are consistent with neighbouring sprites.
- [ ] Reads clearly at 1x; crisp at 2x on a HiDPI screen.
- [ ] No KTX2 compression artefacts visible at the closest zoom.
- [ ] Licence recorded in `docs/ASSETS.md`.
