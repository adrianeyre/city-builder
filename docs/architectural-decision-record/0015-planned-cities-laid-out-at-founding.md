---
status: accepted
---

# Planned cities are laid out at founding, not by Commands

Players asked for a "Create City" option that lays out a whole working city for them: connected roads and rail, every Zone, power, water, services and a random choice of parks, leisure venues and landmarks, over most of the grass. The glossary calls the result a **Planned city**. Something has to place all of that, and the city has to work afterwards without the player fixing it.

- **Where.** "Create City" is an option on the Free city tab of the New City panel (opened from the Save / load panel), in Standard and Sandbox, on every map size. It is not offered for Scenarios (their maps, funds and goals are fixed) or as a tool in a running city.
- **When and how.** `foundCity()` generates the map from the Seed as now, then lays the Planned city out on it as part of founding, writing straight into the new World. It issues no Commands, so nothing is charged, nothing enters the Undo history, and population unlocks are ignored (a locked Leisure venue or Landmark can appear). Once founded it is an ordinary city: the save holds no "planned" flag and the save version does not change.
- **Deterministic.** The layout comes only from the Seed, through its own derived random stream (integer maths, ADR-0002), so the same Seed with "Create City" always founds the same city.
- **Laid out, not grown.** Zones start empty and grow through the normal simulation, so the city still decides what gets built (PRD §1).
- **What it contains.** One connected Road network; one connected Rail network of several lines (a second line across and a second branch make a loop round the core where the land allows) with at least two Stations touching road; a motorway right across the map, with a road either side, flyovers and Junctions; road and rail tunnels through hills raised on the outskirts, each between two Tunnel entrances; Bus stops through the residential districts; all six Zones (residential, commercial and industrial at low and high density) in districts on a grid of blocks (a commercial core, residential around it, industry to one side by the rail); enough power plants and water pumps for the layout fully grown; fire, police, health and education Coverage over every zoned tile; and a seeded random selection of the other services, Parks, Leisure venues and Landmarks. No Airport.
- **Where it goes.** About 75% of the grass the city can reach, with a margin at the map edge, on the largest land mass and any large ones within a Bridge span. Water and forests are left alone (trees are cleared only under a road, rail line or motorway); hills are climbed by Ramps. The ground is reshaped in two places only: the motorway's line is cut level (the land beside it sloping down a step a tile), and each tunnel's hill is raised as a sheer Rock face over its line. On a poor map it builds what fits and still meets every connection rule.
- **Richer only when it fits.** The motorway and the second rail lines take land, and the motorway can cut the city off from an island it would otherwise reach by Bridge. So a plain city (no motorway, one line across and one branch) is laid out first on a copy of the map, then richer ones (the motorway on each of its best few lines, with and then without the second lines; then the second lines alone); the first that keeps every zone kind and 85% of the plain city's zoned land is used, or the plain city on an awkward map. This makes founding a 256 map take a few tenths of a second longer.
- **Funds.** In Standard, a Planned city starts with enough funds to pay its monthly upkeep for 24 months with no tax income, and never less than the usual starting funds (`ECONOMY.startingFunds`). Without this, a full layout's upkeep would bankrupt it before it grew.

## Considered Options

- **Replay a generated script of player Commands.** It would reuse every placement check, but each Command charges funds and checks unlocks, so a Standard city could not afford its own layout and most leisure venues and landmarks would be refused. It would also fill the Undo history and be far slower on a 256 map.
- **A tool that builds onto the running city.** It would have to work around whatever the player already built and interact with Undo; a fresh map from a known Seed is simpler and reproducible.
- **Grow the buildings too.** A city that arrives fully built would skip the core loop of designating land and watching it grow, and would need population, levels and budgets invented rather than simulated.
- **Lay it out inside founding, from the Seed (chosen).** Nothing in the Command layer, Undo or saves changes, and the result is reproducible.

## Consequences

- The layout code must enforce the rules that Commands normally check (level ground for Buildings, one-step Ramps, Bridge spans, road access for Lots and Stations) itself. Tests check its result against the acceptance criteria in PRD M8 across many seeds and every map size, rather than trusting it.
- A Planned city in Standard can hold buildings it could not yet unlock or afford by Commands. That is deliberate: they are part of its starting map, like the hills.
- Standard starting funds now depend on the layout for a Planned city. Ordinary new cities and Scenarios keep their funds.
- There is no preview or reroll: the player sees the city once it is founded and can start again from the New City panel.
