# 3D models

Every 3D model in City Builder, one page per category and one model per row, with what it is and,
for the ones you place, what it costs and does. Each is original work, modelled in code with Blender's Python API and rendered with
Cycles; the sprites are dedicated to the public domain under CC0 1.0 ([Assets](../ASSETS.md)).

Every Building is rendered from all four sides so the map can turn; one view is shown here. Costs
and effects come from the game's data files in [`src/data/`](../../src/data/) and may change as the
game is balanced. Footprints are in tiles (along x × along y).

[← Back to the README](../../README.md) · [How to play](../how-to-play.md)

- [Homes](homes.md) (19)
- [Shops and offices](shops-and-offices.md) (20)
- [Industry](industry.md) (18)
- [Power plants](power-plants.md) (14)
- [Water pumps](water-pumps.md) (9)
- [Fire and police](fire-and-police.md) (12)
- [Health](health.md) (8)
- [Education](education.md) (9)
- [Leisure venues](leisure-venues.md) (37)
- [Parks](parks.md) (31)
- [Landmarks](landmarks.md) (26)
- [Roads, rail and transport buildings](roads-rail-and-transport-buildings.md) (20)
- [Bridges](bridges.md) (10)
- [Vehicles](vehicles.md) (239)
- [Terrain, trees and zones](terrain-trees-and-zones.md) (17, and 7 pieces only Explore uses: rock faces, ramp walls and Tunnels)
- [Disasters and effects](disasters-and-effects.md) (6)
- [Explorer](explorer.md): the Figures and Outfits you explore the city as, and the
  [pedestrians](explorer.md#pedestrians) on the pavements

## Explore at high quality

Explore draws every model at full detail near the camera: vehicles with curved bodies, flush
glass, spoked wheels and interiors; Buildings with framed windows, panelled doors, roof coverings
and gutters; people, bikes and animals in every attraction; and the Explorer's shaped bodies,
hair and clothes. The renderer adds ambient occlusion, surface relief and grass. Before and after:

| Before | After |
| --- | --- |
| <img src="../images/explore-hq/street-before.webp" alt="A street in Explore before: flat boxy buildings and cars" width="600"> | <img src="../images/explore-hq/street-after.webp" alt="The same street after: framed windows, shaded corners and rounded cars" width="600"> |
| <img src="../images/explore-hq/car-before.webp" alt="A parked car before: a box with cylinder wheels" width="600"> | <img src="../images/explore-hq/car-after.webp" alt="The parked car after: a curved body, spoked wheels and seats seen through the glass" width="600"> |
| <img src="../images/explore-hq/gym-before.webp" alt="The outdoor gym before: box figures and oversized equipment" width="600"> | <img src="../images/explore-hq/gym-after.webp" alt="The outdoor gym after: people doing pull-ups, sit-ups and press-ups on equipment at real scale, the Explorer watching" width="600"> |
| <img src="../images/explore-hq/bmx-before.webp" alt="The BMX start gate before: box riders on stick bikes" width="600"> | <img src="../images/explore-hq/bmx-after.webp" alt="The BMX track after: helmeted riders on spoked BMX bikes over the rollers, spectators cheering by the fence" width="600"> |
| <img src="../images/explore-hq/explorers-before.webp" alt="The six Explorer Figures before" width="600"> | <img src="../images/explore-hq/explorers-after.webp" alt="Twelve Explorer Figures after, in different builds, hair and outfits" width="600"> |

<img src="../images/explore-hq/cars-before-after.webp" alt="Every car before and after, in pairs" width="1200">

Every Building you place from the transport, power, water, safety, health, leisure, parks and
landmarks menus has street-level detail of its own as well: real-size street furniture, fences
with posts and rails, framed doors and signs, believable plant, pipework and steelwork, and proper
seating, rides and play equipment. Every page shows each model twice: the map's sprite, and the
same model as Explore draws it (homes, shops, industry, schools, vehicles, bridges, trees and
terrain included). In Explore the vehicles at those Buildings are the detailed fleet
models, parked where the sprite draws its own, and every one of them can be taken and driven,
bicycles included ([Vehicles](vehicles.md#at-buildings-to-drive-in-explore)). People walk round
them, BMX riders ride the BMX track, cyclists lap the Velodrome and karts race round the Go-kart
track.

