---
status: partly superseded by ADR-0011
---

> [ADR-0011](0011-underground-pipes-and-cables.md) adds underground water pipes alongside the roads, with an underground view. Roads still carry water.

# Water is distributed by the road network, with no pipe tool

There is no separate water pipe network. Pumps must be next to a water tile and touch a road, and water then reaches every tile that the connected road network serves. We chose this because separate pipes need an underground view mode, which is expensive to build and hard to read in an isometric renderer, while the road-access rule every lot must follow already gives water the right gameplay shape.

## Considered Options

- **Separate pipe tool with an underground view.** Familiar from the genre, but it doubles the network UI work for little extra decision-making.
- **Combined power-and-water "utility corridor".** Fewer tools, but it is an odd concept that players have to learn.
- **Water carried by roads (chosen).** Power keeps its own lines, which may share tiles with roads.
