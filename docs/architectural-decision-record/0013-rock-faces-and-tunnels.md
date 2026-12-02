---
status: accepted
---

# Rock faces, Tunnel entrances, and road and rail tunnels in the underground

Players asked to raise a single tile by more than one step to make a rock face, to cut a tunnel entrance into it, and to use the underground to run a road or railway through the hill. Until now, neighbouring tiles never differed by more than one step (the terrain generator and the raise and lower tools kept it so), and networks could only go round a hill or climb it a step at a time.

- **Rock face tool** (`#`). It raises bare land one step like **Raise land**, but ignores the one-step slope, so one tile can stand several steps above its neighbours, up to `ELEVATION.maxRockSteps` (6). It is the `terraform` Command with `cliff: true`; it costs the same per tile. The ground renderer already drew a cliff face for every step of a drop, so a tall face needs no new art. The plain raise and lower tools still keep slopes gentle, but they may now work beside a rock face as long as they make no slope steeper than it already was.
- **Tunnel entrance** (`.`). A click on a road or rail tile (at ground level, not a bridge, motorway or station) at the foot of a rock face at least `ELEVATION.tunnelFaceSteps` (2) steps high. The new `tunnelPortal` Layer stores which neighbour the entrance faces (the `NEIGHBOURS` bit plus one), picking the highest face. An arch is drawn on that face when it faces the viewer, and the road or rail on the tile runs into it. The rock an entrance is cut into cannot be reshaped until the entrance is bulldozed, and the entrance goes when its tile is bulldozed.
- **Road and rail tunnels** (`\` and `` ` ``). Underground drag tools like the water pipe, laying the new `roadTunnel` and `railTunnel` Layers under anything. A tunnel takes no room on the surface: the hill, trees, zones and Buildings above it stay. It joins the surface network **only at a Tunnel entrance**: the road on an entrance's tile links to the road tunnel under the tile it faces, and its rail to the rail tunnel there. Tunnels never give a Lot road access and never carry water.
- **Traffic.** The trip assignment graph gains two node sets, road tunnel and rail tunnel, between 4-neighbours of the same tunnel Layer, at the same cost per tile as the surface network, and linked to the surface road or rail nodes at entrances. Trips use a tunnel when it is the shortest way, so a town cut off by a rock wall can be reached through one.
- **The underground view** draws road tunnels in grey and rail tunnels in brown, bright where an entrance leads into them and dim where they are cut off, and outlines each entrance with a link to the tile it leads into. Bulldozing in the underground view clears tunnels as well as pipes and cables.

## Considered Options

- **Tunnels as Bridges underground** (a straight run between two entrances, laid by the surface road tool). Closer to how Bridges work, but tunnels could not turn or branch, and the request was to lay them in the underground view.
- **Tunnels in the `road` and `rail` Layers with a marker, as Bridge decks are.** Every system that reads those Layers (Lot access, water carried by roads, growth, the traffic Layer, vehicles, the ground renderer) would have treated a tunnel as surface road and needed special cases, and a tunnel would have blocked zoning and Buildings above it.
- **Separate tunnel Layers joined only at entrances (chosen).** Nothing on the surface changes, so no existing city behaves differently, and the only system that needs to know about tunnels is the traffic graph.

## Consequences

- Save format version 6 adds the `roadTunnel`, `railTunnel` and `tunnelPortal` Layers; older saves load with none. The golden-seed results are unchanged apart from the world hash, which covers the new Layers. A tile diff grows to 58 bytes.
- The glossary's Elevation no longer promises a one-step slope everywhere: rock faces may be steeper. Roads, rail and motorways still climb at most one step from tile to tile, so they cannot climb a rock face.
- Tunnels cost more to bore than the surface network (£60 a tile for road, £80 for rail, £500 an entrance) and have upkeep under transport.
- Tunnel traffic is routed but not drawn: no vehicles drive through a tunnel, and the traffic Layer shows no load in one.
- **In Explore** (ADR-0014) the entrance is a headwall built as part of the ground mesh, with an arch cut to the tunnel models' own vault, and the cliff left open behind it, so the tunnel is seen into and through. A tunnel tile under an entrance's own tile is not a tunnel there (the tile is the open road in front of the rock), so a tunnel dragged from one entrance to the other still leads out of both. The floor slopes evenly from one mouth to the other and meets each entrance's road at its level.
