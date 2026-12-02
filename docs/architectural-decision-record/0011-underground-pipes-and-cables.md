---
status: accepted
---

# An underground view with water pipes and power cables, alongside roads and power lines

Players asked for underground power and water "like Sim City". The city now has two underground networks, each a Layer of its own: **water pipes** (`waterPipe`) and **power cables** (`powerCable`). They are laid with drag tools like power lines, and they run under anything (roads, zones, Buildings, even water), taking no room on the surface. This partly supersedes [ADR-0005](0005-water-distributed-by-roads.md): roads still carry water, so every existing city works exactly as before, and pipes extend the same network.

- **Water.** Roads and pipes are both water carriers. A pipe joins any road or pipe beside it (or under the same tile), and a pump feeds the carriers it touches, or the pipe under it. Water reaches every tile within `ROAD_ACCESS_RANGE` of a carrier, as it did of a road. A pump no longer needs a road if a pipe reaches it.
- **Power.** A cable conducts like a power line. Unlike a power line, it never blocks zoning or Buildings, and it passes power on even under a Building that has none (a flooded one, or one cut off in a brownout). An empty tile on, or beside, a live cable has power Coverage.
- **The underground view** (the 🕳 button on the tool rail, or `/`) fades the surface and draws pipes in blue and cables in yellow, bright where they are served and dim where they are not, with pumps and plants outlined. Picking the pipe or cable tool opens it; picking any surface building tool closes it; pan, query and bulldoze keep it. Bulldozing in the underground view clears only pipes and cables, and bulldozing on the surface never touches them.

## Considered Options

- **Keep water on roads only (ADR-0005).** Simple, but players could not get water to a town that no road from a pump reaches, nor power across zoned land without power lines in the way.
- **Replace road-carried water with pipes.** Truer to the genre, but every existing save and golden scenario would lose water, and the extra network adds work for every city with no new decision.
- **Pipes and cables alongside roads and lines (chosen).** Existing cities are untouched (the golden-seed results are the same apart from the world hash, which covers the new Layers), and the underground is there when a player needs it.

## Consequences

- Save format version 5 adds the two Layers; older saves load with none.
- Pipes and cables cost more to lay than a power line (they are dug in) and cost upkeep per tile, under utilities.
- The underground view is drawn as vector lines over the faded map, not as sprites, so it needs no new art and turns with the map.
