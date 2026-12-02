---
status: accepted
---

# Traffic lights, roundabouts and speed cameras are one Layer of traffic controls on road tiles

Players asked for traffic lights, roundabouts and speed cameras, on the map and in Explore, and for
pavements either side of every road. Each is a thing the player puts on a road tile, each changes
how the road looks in both views, and two of them change how Explore's traffic drives. They needed
a place in the saved world, a simulation effect worth paying for, and art for both views.

- **One Layer, `trafficControl`.** A road tile holds at most one control: 1 traffic lights, 2 a
  roundabout, 3 speed cameras, 4 a speed camera van (`src/sim/trafficControl.ts`). Lights and
  roundabouts go on a junction, a road tile at ground level with three or four road neighbours;
  speed cameras and camera vans on a straight piece (two road neighbours, opposite). None goes on
  a Level crossing, Bridge, Junction (slip road) or Tunnel entrance. Save format 7 adds the
  Layer, empty in an older city.
- **Placed with one Command,** `placeTrafficControl { at, control }`. Lights and a roundabout
  replace each other on a junction. A control is cleared when its tile stops fitting it: a road
  bulldozed beside it, the Monster trampling it, or a road or rail laid that turns a straight into a
  junction or a junction into a crossing. Anything that slips past (an edited save) is ignored by
  `controlAt`: it is not drawn, does nothing and costs nothing.
- **What they do in the simulation.** Lights raise the junction tile's road capacity by 50% and a
  roundabout by 80%, so traffic jams there later; lights cost less to build and more to keep. A
  speed camera slows the traffic past it, taking 12 noise off its tile, fading to nothing two tiles
  away; a camera van 10, cheaper to put out and dearer to keep. Upkeep is counted under
  transport. The numbers are data (`TRAFFIC_CONTROL_TYPES`).
- **Art from the art repo, like every other road tile.** The road auto-tile gains a pavement
  0.18 tiles (2.3 m) wide either side, from the kerb at 0.24 tiles from the centre line to 0.42,
  so lanes, parked cars and the slip roads keep their places; road tunnels keep the old narrow
  walkway, the width of their lining. Junction controls are road variants for the five junction
  masks: `roads/roundabout_l1_1x1_mNN` (a raised island, off the middle of a T away from its
  missing side, and give-way lines) and `roads/signals_l1_1x1_mNN` (stop lines), with the poles
  of `roads/trafficlights_l1_1x1_mNN` drawn over them. Speed cameras are
  `roads/speedcamera_l1_1x1_x` and `_y`, a yellow camera on each pavement facing its traffic;
  camera vans `roads/speedcameravan_l1_1x1_x` and `_y`, a van built with the fleet's detailed
  vehicle toolkit parked on the pavement, its camera in the back doors.
- **The map.** Roundabout and signal roads are ground tiles. Traffic lights' poles and speed
  cameras are object-layer sprites; the poles have a frame per light phase (`...mNNpK`), swapped as
  the lights change on a clock of their own, with each junction offset so a city's lights do not
  change together, and with north-south and east-west swapped when the map is turned a quarter.
  Map vehicles are pushed out round a roundabout's island.
- **Explore.** The traffic lights' and cameras' GLBs keep their lenses as separate materials
  (`signal_<colour>_<axis>`, `camera_flash`), found when the model loads, as the emergency
  vehicles' beacons are; one instanced mesh per lamp colour lights them. Ambient traffic stops at
  the stop line on red (and on amber when it can stop in comfort), and drives clockwise round a
  roundabout's island. A speed camera flashes twice when a vehicle passes it above 30 mph, the
  camera facing that vehicle's way; the player is told their speed. Like all of Explore this is
  decoration: the city stays paused.

## Considered Options

- **Lights and roundabouts placed automatically on every junction.** No tool to learn, but no
  choice either, and every existing city's traffic would change on loading.
- **A Layer for each control.** Simpler to read, but three Layers for at most one value per tile,
  and three more save migrations as controls are added.
- **Drawing the controls in code (Pixi Graphics and three.js geometry).** It keeps the change in
  one repo, but the result would not match the rest of the modelled, ray-traced art.
- **One traffic-control Layer, with art from the art repo (chosen).**

## Consequences

- Every road sprite and road GLB changed for the wider pavement, and the road-related tool icons
  were re-rendered. The slip roads were reworked to meet the wider pavement.
- The art's swept profiles wind their faces the wrong way round in the GLBs (Blender's Y is -v);
  the road's pavement, gutter and slip-road kerb now pass `flip`, so Explore draws their tops.
  Other swept models keep the old winding until they are looked at.
- Pedestrians walk the middle of the wider pavement (0.33 tiles out on the map, 4.3 m in Explore).
- Goldens change only their world hash: no city has a control until the player builds one.
- Traffic lights in the simulation are only capacity: which lamp is lit is decoration, shared by
  the map, Explore's lamps and Explore's traffic through `src/render/signals.ts`.
