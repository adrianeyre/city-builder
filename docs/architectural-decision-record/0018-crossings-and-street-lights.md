---
status: accepted
---

# British crossings and central reservations join the traffic-control Layer; street lights follow the roads

Players asked for British road furniture on the map and in Explore: traffic signals, central
reservations with their lights, street lights, zebra crossings and the other kinds of crossing.
Traffic lights came with ADR-0017. The rest needed a place in the saved world, a reason to build
them, and art for both views at the same street-level detail as the rest of the city.

- **Crossings are traffic controls on a straight road.** ADR-0017's `trafficControl` Layer gains
  six codes: 5 a zebra, 6 a pelican, 7 a puffin, 8 a toucan, 9 a pegasus crossing and 10 a
  central reservation (`src/sim/trafficControl.ts`). Like the speed cameras they go on a straight
  piece of plain road, one per tile, and go again when the tile stops being straight. Codes the
  Layer already held keep their meaning, so the save format does not change: an older build reads a
  newer code as no control.
- **What they do in the simulation.** Traffic slows for a crossing, so each takes a little noise off
  its tile and its neighbours (3 for a zebra, 4 for a signalled crossing), labelled "Crossings" in
  the query tool. A central reservation keeps the two streams apart, so its tile also takes 10% more
  traffic. Costs and upkeep rise with the equipment: a painted zebra is cheapest, a pegasus dearest
  of the crossings. The numbers are data (`TRAFFIC_CONTROL_TYPES`).
- **The central reservation is a signalled crossing through a refuge.** A kerbed island down the
  middle of the road in two halves, hatched approaches, an internally lit keep-left bollard on each
  nose, and a puffin crossing through the gap with signals on the island as well as on the
  pavements. It is 1 m wide, so the lanes beside it stay wide enough for a bus.
- **Street lights are not placed.** Every other tile of a plain straight road with nothing else on
  it has one, on alternate sides, so a street has a light about every 26 m, staggered
  (`streetLightSide` in `src/render/signals.ts`). The map and Explore use the same rule on the
  city's own coordinates, so they agree. They are decoration: no cost, no upkeep, no save data.
- **Signals run on their own clock.** A signalled crossing cycles traffic green (12 s), amber (3 s),
  red with the green man (6 s), then 3 s of either a pelican's flashing amber and flashing green man
  or, at the others, red and amber. A zebra's Belisha beacons flash once a second. Each crossing is
  offset as junctions are. This is decoration shared by the map, Explore's lamps and Explore's
  traffic, which stops at the stop line on red. A pelican's flashing amber lets traffic go. Zebras
  never stop traffic, because nobody crosses them yet.
- **Art from the art repo** (`blender/models/uk_crossings.py`), in two frames per crossing as the
  speed cameras have: the road with its markings (`roads/<kind>road_l1_1x1_<axis>`, a ground tile)
  and the furniture (`roads/<kind>_l1_1x1_<axis>`, unlit, for Explore; `...pK` lit for phase K on
  the map). The markings follow the UK's rules of the road: stripes and a broken give-way line at a
  zebra, studs and stop lines at a signalled crossing, zig-zags along both kerbs and the middle,
  and buff tactile paving at a zebra or red at a signalled crossing. The furniture has primary and
  secondary signal heads back to back with white-bordered backing boards, push-button boxes, red
  and green men across the road at a pelican or beside the button at the others, a green cycle at a
  toucan, a horse and a high button on its own post at a pegasus, and pedestrian guard railing.
  Street lights are `roads/streetlight_l1_1x1_<side>`: a galvanised column at the back of the
  footway with a door, a yellow column number, an upswept bracket and a slim LED lantern.
- **Lamps found by material.** Explore finds a crossing's lenses as it finds the junction lights'
  (`signal_<colour>_<axis>`): `xsig_<colour>` for traffic, `xped_<red|green>` for people and
  `belisha_globe`. The same instanced lamps light them, a ball rather than a box over a Belisha
  globe, and a globe between flashes stays a pale amber.
- **Three tractors join the fleet**, a modern red one with a glazed cab, a big blue one and a
  vintage grey one (`blender/models/uk_tractors.py`), as the traffic fleet's other vehicles are:
  four map headings, a GLB with wheel nodes and a distance copy. On the map they are a new traffic
  kind at 1.4 tiles a second, slower than anything but a bicycle. In Explore they drive in the
  traffic at no more than about 25 mph and are kept off the motorway, as British law has it. Now
  and then one is parked at the kerb, to get in and drive. Each has its own seat for the Explorer.

## Considered Options

- **A Layer for crossings and another for street lights.** It would allow a crossing beside a speed
  camera on one tile, but costs a save migration for little.
- **Street lights as a tool.** It gives a choice, but a player would have to place hundreds, and
  every existing street would stay dark.
- **Drawing the markings and furniture in code.** As in ADR-0017, it would not match the modelled,
  ray-traced art.
- **Crossings and the reservation in the traffic-control Layer; street lights by rule (chosen).**

## Consequences

- Every city shows street lights on its straight roads, so the reference screenshots changed.
  Goldens do not: no tile changes in the simulation.
- 86 more sprites in the atlas and 40 more Explore frames. The first load (10.96 of 11 MB) and
  Explore (240.4 of 245 MB) stay inside their budgets.
- The six crossing tools start with no key, as the newer Buildings do; players can bind them.
- Explore's pedestrians do not yet use the crossings, and a zebra does not yet stop traffic.
