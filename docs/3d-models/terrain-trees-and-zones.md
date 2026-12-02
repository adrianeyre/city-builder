# Terrain, trees and zones

[← All 3D models](README.md) · [← Vehicles](vehicles.md) · [Disasters and effects →](disasters-and-effects.md)

Ground tiles and trees change with the seasons. Seasonal models are shown left to right in spring, summer, autumn and winter.

| Map | Explore | Description |
| :---: | :---: | --- |
| <img src="../images/models/grass-seasons_l1_1x1_a.webp" alt="Grass" width="836" height="100"> | <img src="../images/explore-models/grass-seasons_l1_1x1_a.webp" alt="Grass in Explore" width="420"> | **Grass**<br>The main ground tile, a mown green. |
| <img src="../images/models/grass-seasons_l1_1x1_b.webp" alt="Grass (variant)" width="836" height="100"> | <img src="../images/explore-models/grass-seasons_l1_1x1_b.webp" alt="Grass (variant) in Explore" width="420"> | **Grass (variant)**<br>A second grass tile, mixed in so large fields do not look tiled. |
| <img src="../images/models/water_l1_1x1_a.webp" alt="Water" width="448" height="224"> | <img src="../images/explore-models/water_l1_1x1_a.webp" alt="Water in Explore" width="420"> | **Water**<br>Rivers, lakes and sea. The renderer adds depth shading and a shimmer. |
| <img src="../images/models/tree-seasons_l1_1x1_a.webp" alt="Broadleaf tree" width="807" height="280"> | <img src="../images/explore-models/tree-seasons_l1_1x1_a.webp" alt="Broadleaf tree in Explore" width="420"> | **Broadleaf tree**<br>A rounded deciduous tree; bare in winter. |
| <img src="../images/models/tree-seasons_l1_1x1_b.webp" alt="Conifer" width="836" height="274"> | <img src="../images/explore-models/tree-seasons_l1_1x1_b.webp" alt="Conifer in Explore" width="420"> | **Conifer**<br>A tall evergreen fir; snow-dusted in winter. |
| <img src="../images/models/tree-seasons_l1_1x1_c.webp" alt="Light broadleaf" width="801" height="280"> | <img src="../images/explore-models/tree-seasons_l1_1x1_c.webp" alt="Light broadleaf in Explore" width="420"> | **Light broadleaf**<br>A lighter, smaller deciduous tree; bare in winter. |
| <img src="../images/models/tree-seasons_l1_1x1_d.webp" alt="Silver birch" width="667" height="280"> | <img src="../images/explore-models/tree-seasons_l1_1x1_d.webp" alt="Silver birch in Explore" width="420"> | **Silver birch**<br>A slim tree with a white trunk. |
| <img src="../images/models/tree-seasons_l1_1x1_e.webp" alt="English oak" width="836" height="242"> | <img src="../images/explore-models/tree-seasons_l1_1x1_e.webp" alt="English oak in Explore" width="420"> | **English oak**<br>A broad, gnarled oak. |
| <img src="../images/models/tree-seasons_l1_1x1_f.webp" alt="Cherry" width="836" height="230"> | <img src="../images/explore-models/tree-seasons_l1_1x1_f.webp" alt="Cherry in Explore" width="420"> | **Cherry**<br>A spreading cherry that flowers pink in spring. |
| <img src="../images/models/tree-seasons_l1_1x1_g.webp" alt="Lombardy poplar" width="476" height="280"> | <img src="../images/explore-models/tree-seasons_l1_1x1_g.webp" alt="Lombardy poplar in Explore" width="420"> | **Lombardy poplar**<br>A tall, narrow column-shaped poplar. |
| <img src="../images/models/tree-seasons_l1_1x1_h.webp" alt="Scots pine" width="600" height="280"> | <img src="../images/explore-models/tree-seasons_l1_1x1_h.webp" alt="Scots pine in Explore" width="420"> | **Scots pine**<br>A pine with an orange upper trunk and a flat crown. |
| <img src="../images/models/residential_l1_1x1_a.webp" alt="Residential zone" width="410" height="208"> | <img src="../images/explore-models/residential_l1_1x1_a.webp" alt="Residential zone in Explore" width="420"> | **Residential zone**<br>The green tint on empty residential land (`Z`). |
| <img src="../images/models/residential-dense_l1_1x1_a.webp" alt="Residential zone, high density" width="417" height="214"> | <img src="../images/explore-models/residential-dense_l1_1x1_a.webp" alt="Residential zone, high density in Explore" width="420"> | **Residential zone, high density**<br>Hatched, so density reads without relying on colour (`Shift+Z`). |
| <img src="../images/models/commercial_l1_1x1_a.webp" alt="Commercial zone" width="410" height="208"> | <img src="../images/explore-models/commercial_l1_1x1_a.webp" alt="Commercial zone in Explore" width="420"> | **Commercial zone**<br>The blue tint on empty commercial land (`X`). |
| <img src="../images/models/commercial-dense_l1_1x1_a.webp" alt="Commercial zone, high density" width="417" height="214"> | <img src="../images/explore-models/commercial-dense_l1_1x1_a.webp" alt="Commercial zone, high density in Explore" width="420"> | **Commercial zone, high density**<br>Hatched blue (`Shift+X`). |
| <img src="../images/models/industrial_l1_1x1_a.webp" alt="Industrial zone" width="410" height="208"> | <img src="../images/explore-models/industrial_l1_1x1_a.webp" alt="Industrial zone in Explore" width="420"> | **Industrial zone**<br>The yellow tint on empty industrial land (`C`). |
| <img src="../images/models/industrial-dense_l1_1x1_a.webp" alt="Industrial zone, high density" width="417" height="214"> | <img src="../images/explore-models/industrial-dense_l1_1x1_a.webp" alt="Industrial zone, high density in Explore" width="420"> | **Industrial zone, high density**<br>Hatched yellow (`Shift+C`). |

## Only in Explore

The map draws hills, Rock faces and Tunnels from the terrain and network sprites. Explore needs
pieces the map never shows: the faces of the hills, the walls of the ramps cut into them, and the
insides of the Tunnels.

| Explore | Description |
| :---: | --- |
| <img src="../images/explore-models/rockface_l1_1x1_a.webp" alt="Rock face in Explore" width="420"> | **Rock face**<br>The layered rock on every edge where the ground steps up, on hills and raised Rock faces (`#`) alike: one panel per Elevation step, stacked for taller cliffs. Solid: you can't walk or drive into it. |
| <img src="../images/explore-models/rocklip_l1_1x1_a.webp" alt="Rock lip in Explore" width="420"> | **Rock lip**<br>The grassy lip along the top of each rock face. |
| <img src="../images/explore-models/retainingwall_l1_1x1_a.webp" alt="Retaining wall in Explore" width="420"> | **Retaining wall**<br>The walls either side of a road or railway ramp cut into a hillside, where it turns a corner or leaves a Junction at the foot of a hill. |
| <img src="../images/explore-models/tunnel-portal-road_l1_1x1_a.webp" alt="Road tunnel portal in Explore" width="420"> | **Road tunnel portal**<br>The stone arch round a road Tunnel entrance, set into the rock face; walk or drive through it. |
| <img src="../images/explore-models/tunnel-portal-rail_l1_1x1_a.webp" alt="Rail tunnel portal in Explore" width="420"> | **Rail tunnel portal**<br>The stone arch round a rail Tunnel entrance. |
| <img src="../images/explore-models/tunnel-road_l1_1x1_a.webp" alt="Road tunnel in Explore" width="420"> | **Road tunnel**<br>The lined bore under the hill, with its road; 16 pieces for straights, corners and junctions underground. |
| <img src="../images/explore-models/tunnel-rail_l1_1x1_a.webp" alt="Rail tunnel in Explore" width="420"> | **Rail tunnel**<br>The lined bore a train runs through, with its track; 16 pieces. |

Moving parts of a few Buildings are their own models in Explore, so they can turn or carry you:
the [Observation wheel](landmarks.md)'s rim and six capsules, and the [Funfair](leisure-venues.md)'s
coaster car, carousel and drop tower gondola. The Airport's fuel tanker and baggage tug are cut out
of the [Airport](roads-rail-and-transport-buildings.md)'s model when it loads, so you can drive them.

[← All 3D models](README.md) · [← Vehicles](vehicles.md) · [Disasters and effects →](disasters-and-effects.md)
