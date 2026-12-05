# How to play

You designate land use and the city decides what gets built. Zone land, connect it to roads,
power and water, keep people safe, healthy and happy, and keep the budget in the black.

[← Back to the README](../README.md) · [Controls](controls.md) · [Every 3D model](3d-models/README.md)

- [Starting a city](#starting-a-city)
- [Zones and growth](#zones-and-growth)
- [Power and water](#power-and-water)
- [Underground: pipes, cables and tunnels](#underground-pipes-cables-and-tunnels)
- [Services and venues](#services-and-venues)
- [Parks and landmarks](#parks-and-landmarks)
- [City layers and heatmaps](#city-layers-and-heatmaps)
- [Money](#money)
- [Transport and traffic](#transport-and-traffic)
- [Land, hills and seasons](#land-hills-and-seasons)
- [Explore: walk, drive, ride and fly through your city in 3D](#explore-walk-drive-ride-and-fly-through-your-city-in-3d)
- [Disasters](#disasters)
- [Overview](#overview)
- [Advisors, notifications and the guide](#advisors-notifications-and-the-guide)
- [Saving, loading and sharing](#saving-loading-and-sharing)
- [Settings](#settings)

## Starting a city

Start a new city from **New city…** in the Save / load panel (`Save / load` on the top bar). The
new-city dialog chooses **Standard** or **Sandbox** (unlimited money, everything unlocked),
the map size, a seed, and whether random disasters and the chaos monster can happen. It can also
start a **scenario**: a prepared map with goals and a time limit
([`src/data/scenarios.ts`](../src/data/scenarios.ts)). A guide walks a new player through their
first city.

### Create City

Tick **Create City** on the Free city tab (in Standard or Sandbox, on any map size) and the new
city is laid out for you from the seed, as a **Planned city**:

- A grid of road blocks over about three-quarters of the grass it can reach, with a margin at the
  map's edge. Water and forests are left as they are: roads climb hills one step at a time on ramps
  and only clear the trees under them, and Bridges reach any big island within a Bridge's span
  (small islands are left alone).
- All six zones in districts: a commercial core in the middle (high density at its heart),
  high-density homes round it and low-density homes further out, and industry gathered on one
  side, beyond the railway. Where the core sits and which side the industry takes change with the
  seed.
- Several railways: one beside the industry and another across the homes' side, with a branch
  through the core and a second branch beside it, so the lines make a loop round the core. At
  least two stations (more on bigger maps), and bus stops through the homes. On a map with too
  little room, fewer lines.
- A motorway right across the map, part way out from the core, cut level through the hills, with
  a road along either side, flyovers carrying some roads and every railway over it, and junctions
  joining it to the city. It is left out only where it would cut the city off from its land.
- Road and rail tunnels on the outskirts: wooded hills of rock raised over a stretch of railway
  (with the road beside it) or of road, the line running through between two tunnel entrances.
  More on bigger maps.
- Power plants with the industry and water pumps (beside the water where they can, ground pumps
  elsewhere), enough for the whole layout once it is fully built up, joined by underground cables
  and pipes.
- Fire, police, health and education buildings so that every zone is covered and none is over
  capacity even when the city is fully grown: bigger ones, such as hospitals and headquarters,
  where the homes will be dense.
- A random choice of parks (through the homes), leisure venues and landmarks (in and round the
  core) and other services, more of each on bigger maps. Locked ones can appear: they came with
  the map.

The zones start empty and grow as usual. Nothing is charged and there is nothing to undo; a
Standard Planned city starts with enough money to pay its upkeep for 24 months without any tax
coming in (and never less than an ordinary city's £100,000), so it can grow before the bills bite.
The same seed always lays out the same city. There is no preview or reroll: to try another, start
a new city. **Share** links say the city was planned, so they open the same layout. Create City is
not offered for scenarios, which have their own maps.

Time runs in Months. Pause with `Space`, or run at 1x, 2x or 4x (`1`, `2`, `3`). Undo and redo
work while the game is paused.

## Zones and growth

Paint zones by dragging a rectangle: residential (`Z`), commercial (`X`) and industrial (`C`).
Zoned land grows Buildings only when it has **road access** (within 3 tiles of a road), **power**
and **water**. Growth and decay are evaluated at each Month boundary.

- The top bar shows population, jobs, R/C/I demand, and power and water use against supply.
- Zones can be painted at **high density** (`Shift+Z`, `Shift+X`, `Shift+C`, or the High density
  box). High density grows only where land value is high enough.
- Every growable Building has a **level** (small, medium or large) that rises and falls with land
  value. See the [homes](3d-models/homes.md),
  [shops and offices](3d-models/shops-and-offices.md) and [industry](3d-models/industry.md) in the
  model catalogue.
- Happiness feeds residential demand, crime makes Buildings be abandoned, growth starts on the most
  valuable land, and homes keep away from heavy pollution.

## Power and water

**Power plants** feed **power lines** (`L`), and every Building passes power on to its
neighbours. **Water pumps** fill the roads (and water pipes) they touch, and the connected roads
carry their water ([ADR-0005](architectural-decision-record/0005-water-distributed-by-roads.md)).
There are 14 power plants, from a diesel generator to a fusion reactor, and 9 ways to supply water;
some must be beside water, others go anywhere. See [power plants](3d-models/power-plants.md) and
[water pumps](3d-models/water-pumps.md).

Both networks have a capacity. When demand exceeds supply, the furthest Buildings go without, show
a badge, stop growing and eventually decay. Zoned tiles the networks do not reach are shaded, on
the map and in the underground view: yellow with no power, blue with no water, red with neither.

## Underground: pipes, cables and tunnels

Press `/` for the underground view. **Water pipes** (`Shift+I`) and **power cables** (`Shift+S`)
run under anything (roads, zones, Buildings and water) and take no room on the surface
([ADR-0011](architectural-decision-record/0011-underground-pipes-and-cables.md)).

To go through a hill: raise a **rock face** (`#`), click a road or railway at its foot with the
**tunnel entrance** tool (`.`), then lay a **road tunnel** (`\`) or **rail tunnel** (`` ` ``)
underground to an entrance on the far side
([ADR-0013](architectural-decision-record/0013-rock-faces-and-tunnels.md)).

## Services and venues

Services are defined as data in [`src/data/services.ts`](../src/data/services.ts) and
[`src/data/leisure.ts`](../src/data/leisure.ts): footprint, range, capacity, cost and upkeep, and
for venues the unlock population and effects.

- Every service needs a road along one side. It covers the tiles within its range, and a resident
  covered by several buildings of the same kind counts once. When the residents in range exceed
  its capacity, its cover weakens in proportion.
- **Fire** services lower fire risk and put out fires; **police** lower crime; **health** raises
  happiness and offsets part of pollution's cost; **education** raises land value.
- **Leisure venues** (from an amusement arcade to a football stadium) unlock as the population
  grows. They raise happiness and land value but add noise and traffic.
- Selecting a service or venue tool shades the reach of every building of that type. The query
  tool (`I`) shows a service building's capacity use.

## Parks and landmarks

Parks and landmarks raise land value and happiness around them. Small parks are cheap and local;
landmarks reach much further and unlock as the city grows. See [parks](3d-models/parks.md) and
[landmarks](3d-models/landmarks.md).

## City layers and heatmaps

Fire risk, crime, pollution, noise, traffic, land value and happiness are recomputed every Month.
Every layer has a **heatmap** (the Heatmap picker, or `Shift+H` to cycle) in the colour-blind-safe
viridis palette, with a legend saying what raises and lowers it.

The **query tool** (`I`) shows every layer for a tile. Its **Why** list breaks each layer down
into the parts that add up to the tile's value, leading with the heatmap on screen.

## Money

Building costs money: networks and bridges per tile, zones per tile (more at high density), power
lines, utilities, services, venues, stations and the airport, and demolition per tile. Undo gives
back exactly what a Command cost.

At every Month boundary the city collects property tax (scaled by size, density, level, land value
and the tax rate) and pays upkeep and road and power-line maintenance. The **budget** panel (click
the funds, or `Shift+B`) shows last month's figures, next month's projection and the tax rate.
Above 9%, taxes lower demand and happiness.

If funds end a Month below zero, the city has 12 Months to recover: the top bar counts down and
nothing new can be built (demolition is free if the city cannot pay for it). After that it goes
bankrupt: time stops and a dialog offers to load a save or start a new city.

## Transport and traffic

- **Roads** (`R`), **rail** (`J`) with **stations** (`Shift+J`), **motorways** (`Shift+M`) with
  **junctions** (`Shift+N`), **bus stops** (`Shift+U`) and the **airport** (`Shift+A`).
- **Traffic lights** (`{`) and **roundabouts** (`}`) go on a road junction where three or four
  roads meet, and let it take more traffic before it jams: lights 50% more, a roundabout 80% more
  but dearer to build. **Speed cameras** (`|`) and **speed camera vans** (`~`) go on a straight road and
  quieten the street round them. In Explore, traffic stops at red lights, drives round roundabouts, and a speed camera
  flashes anyone passing above 30 mph.
- **Crossings** go on a straight road too, all British: a **zebra** with Belisha beacons, and the
  signalled **pelican**, **puffin**, **toucan** (for cyclists too) and **pegasus** (for horse riders
  too) crossings. A **central reservation** puts a kerbed island with lit keep-left bollards and
  traffic signals down the middle of the road, with a crossing through it, and lets the road take
  10% more traffic. Traffic slows for all of them, so the street is a little quieter, and in Explore
  it stops at a crossing's red light. They are in the Transport menu with no key; bind one in the
  settings if you use it a lot. **Street lights** line every straight road on their own.
- A network laid over water becomes a **bridge**; choose from ten types with `[` and `]`. The
  longest spans count as landmarks. See [bridges](3d-models/bridges.md).
- Commuters and shoppers each have a flow field. A road over capacity costs more to drive through,
  so traffic spreads to other routes; congestion adds noise and pollution nearby.
- Bus stops let trips ride between stops along the roads, and trips are assigned in three parts so
  they spread over routes and modes.
- Trains, buses, planes and well over a hundred kinds of road vehicle (cars, vans, buses, motorbikes, cyclists, tractors and the emergency services) show the traffic. See
  [vehicles](3d-models/vehicles.md).
- **Pedestrians** walk the pavements, each dressed in their own colours: most beside shops and
  busy high-density homes, a few by industry, and none on empty roads or the motorways. They show
  from the middle zoom in, and stand still with reduced motion. See
  [pedestrians](3d-models/explorer.md#pedestrians).

## Land, hills and seasons

The map has stepped hills. Roads and rail climb a step at a time on ramps; motorways, placed
buildings and grown lots need level ground. **Raise** (`Shift+F`) and **lower** (`Shift+O`) land;
raised water becomes land and land lowered below water level becomes water.

Rotate the map a quarter turn at a time (`'` and `;`); the compass shows north. The seasons turn
as the months pass, changing the grass and the trees; click the season in the top bar to preview
the next one.

## Explore: walk, drive, ride and fly through your city in 3D

![The Explorer, seen from behind in a blue bomber jacket and knitted scarf with a takeaway coffee, walking down a city street in 3D between brick offices and houses, a parked car on the left, with glass towers, a monument and people on the pavements at the junction ahead](images/screenshots/explore-street.webp)

**Explore** takes you down to street level, in 3D, as your **Explorer**. Every Building, road,
railway, motorway, Bridge, tree, hill and Rock face is there, built from the same models as the
map, with sunlight from the same side, real-time shadows, a sky, reflections on glass and water,
and fog in the distance.

- [Going in and coming back](#going-in-and-coming-back)
- [On foot](#on-foot)
- [Driving](#driving)
- [Trains](#trains)
- [Flying](#flying)
- [Rides and ways in](#rides-and-ways-in)
- [The streets round you](#the-streets-round-you)
- [Smoke, fire and disasters](#smoke-fire-and-disasters)
- [Sound](#sound)
- [Touch, gamepad and the speedometer](#touch-gamepad-and-the-speedometer)
- [Picture quality](#picture-quality)
- [Your Explorer](#your-explorer)

Every key is listed in [Controls](controls.md#explore-3d), and **Controls** in Explore lists them
too.

### Going in and coming back

Drag the **Explorer pin** (the small person at the start of the view options, bottom right; if you
have closed them, open them again with **View**) onto the map and let go: the tile under it lights
up while you drag, and you start there. Dropped on a Building, water or the top of a Rock face, you
start on the nearest tile you can stand on; let go off the map to cancel. A click on the pin
without dragging starts in the middle of the screen. From the keyboard, focus the pin, press
`Enter`, move the tile cursor with the arrow keys and press `Enter` again (`Esc` cancels). On a
phone or tablet, drag the pin with your finger in the same way.

The simulation is paused while you explore, and nothing you do there changes your city or its
save. Press `Esc` (or **Back to the map**) to go back: the map centres on where you ended up and
the city carries on at the speed it had before.

### On foot

Walk with `W A S D` and run with `Shift`, at real-world speeds (about 1.4 m/s walking and 5 m/s
running), or press `R` (or the **Walking / Running** button) to keep running until you press it
again. Click the view to look round with the mouse; the left and right arrows turn without one. `V`
switches between the camera behind you and your own eyes, and the mouse wheel moves the camera in
and out.

Hills are climbed by their roads and ramps: you can drop down a single step, but Rock faces and the
sides of Bridges are walls. You can wade into water up to your waist. Buildings, trees, walls,
fences, railings and street furniture are solid, but parks, plazas and gardens are open, and you
can walk over raised decks such as the Japanese garden's arched bridge. Walk into a **Tunnel
entrance** and come out at the other end.

### Driving

![Sitting in a police car in the police station's car park in 3D, its blue lights on, with more police cars and a police motorbike beside it, the railway beyond the fence and the speedometer with its Lights and Siren buttons at bottom left](images/screenshots/explore-police-car.webp)

- **Parked cars.** Cars, vans, taxis, police cars, minibuses and buses are parked along the kerbs,
  more of them where the traffic is heavy, and now and then a tractor. Walk up to one and press `E`
  to get in; `W` drives, `S` brakes and reverses, `A`/`D` (or the arrows) steer and `Space` is the
  handbrake. Vehicles reach about 50 km/h on roads and 110 km/h on motorways, and slower off the
  road. They climb ramps and cross Bridges, stop at the water's edge and slide along walls. There is
  no damage. Press `E` again to get out; the vehicle stays where you left it. You can also get into
  any car, van or bus driving past.
- **Vehicles at Buildings.** Every vehicle standing at a Building is yours to take: the patrol cars
  outside a Police station, the engines on a Fire station's apron, ambulances, works vans at power
  plants and pumps, the coaches and cars in venue car parks, bikes in the racks, karts in a Go-kart
  track's pit lane, the golf buggies, the City farm's tractor, and the Airport's fuel tanker and
  baggage tug, which tows its three baggage carts behind it. A bicycle is pedalled at about 20 km/h and has no engine to hear; on a bicycle,
  motorbike, kart, buggy or tractor you see your Explorer riding it. One you drive away stays gone
  for the rest of the visit.
- **The attraction venues.** The ten attractions on the **Leisure** menu are for playing in. At
  the **Tank museum** any of its eight tanks, from a First World War Mark IV to an M1 Abrams, can
  be driven: it turns on the spot, its turret follows wherever you look, and `H` fires the gun. At
  the **Watersports lake** ride the jet skis and drive the speedboats; at the **Dodgems** bump round
  the track; at the **Motocross track** take a quad or a dirt bike round the jumps; and at the
  **Monster truck arena** drive a monster truck over the crushed cars. At the **Racecourse** the
  horse van in the car park and the two motorhomes on the infield can be driven too.
- **Horn.** Hold `H` to sound the horn of whatever you drive: a car's beep, a deeper van or bus
  horn, a motorbike's high one, a train's air horn.
- **Blue lights and siren.** In a police car, ambulance or fire engine (and the police motorbike),
  `L` switches the blue lights on and off and `N` steps the siren through the British tones (wail,
  yelp, two-tone, phaser and rumbler), then off; the siren brings the lights on, and switching the
  lights off stops it. The **Lights** and **Siren** buttons by the speedometer do the same.
- **Speed cameras.** A speed camera or camera van flashes twice when you pass it above 30 mph, and
  tells you your speed.
- **Barriers and signals.** Level crossing barriers come down for passing trains and you can't
  drive through them; the traffic stops at red lights and crossings, and drives round roundabouts.

### Trains

![Driving a two-car train past a station in 3D at 20 km/h, people waiting under the platform canopy, a road with a van and parked cars in front and tower blocks among the trees behind; the panel at bottom left shows the speed and the next points](images/screenshots/explore-train.webp)

A train waits at every Station. Press `E` beside it to drive it: `W` forward, `S` back. At points
it goes straight on unless you hold `Q` (left branch) or `Z` (right branch). Let it coast and it
stops at the next Station; it stops at the end of the line, and short of another train, by itself,
and never leaves the track. Press `E` to get off when it has stopped. Level crossing barriers lower
for every moving train, with their red lamps flashing, and the traffic waits until they rise.

### Flying

![Flying the light aircraft 77 metres over the city in 3D at 90 km/h, seen from behind: schools, a lake, blocks of flats, an ambulance station and red-roofed houses below, with the speed, altitude and throttle at bottom left and the flying keys in the corner](images/screenshots/explore-plane.webp)

- **Planes.** At the **Airport**, three regional airliners stand at the jet bridges and a light
  aircraft on the hangar apron. Walk up to one and press `E`. `W` and `S` move the throttle, `↑`
  and `↓` raise and lower the nose, `A` and `D` (or `←` and `→`) bank to turn and, on the ground,
  steer the nose wheel; `Space` holds the wheel brakes. Open the throttle, roll until you are fast
  enough, raise the nose and you are away. Touch down gently on open ground (the runway, a road or a
  field) to land. Pulling the throttle back from idle on the ground eases the plane backwards, out
  of its stand.
- **Rocket, balloons and biplanes.** At the **Rocket pad** board the rocket and fire its engines
  (`↑`) to climb on a column of flame and smoke; at the **Balloon field** climb into a basket and
  fire the burner to rise and drift over the city. Both fly as a helicopter does. The
  **Aerodrome**'s biplanes take off from its grass strip and fly as the airport's plane does.
- **Helicopters.** The air ambulance on the pad at every **Air ambulance base**, the police
  helicopter by the Airport's hangar, and the helicopters on the rooftop helipads of the **Police
  headquarters** and the **Hospital**. For a rooftop one, press `E` on the Building's grounds or the
  pavement beside it (**up to the helicopter on the roof**) to take the stairs. The rotor runs up
  when you get in; then `↑` and `↓` climb and descend, `W` and `S` fly forwards and back, and `A`
  and `D` turn. A helicopter hovers in place, stops against walls rather than crash, and can land
  on any open ground or flat roof. Getting out on a roof brings you down the stairs to the ground
  beside the Building, and the helicopter waits up there.
- Fly anywhere over the city, up to 320 m; the map's edge turns you back. Flying into a Building, a
  tree or the ground too hard is a crash: no damage, the aircraft is put back where it last stood
  safely. You can get out once you have landed and stopped.
- The speedometer shows your height above the ground and a plane's throttle, and a card in the
  corner lists the keys that fly it. Propellers, engine fans and rotors turn and blur into a disc at
  speed, and each aircraft has its own sound.

![Flying the red air ambulance 43 metres over the city in 3D, above a fire station, a clinic and a town hall with a clock tower, rows of red-roofed houses and a motorway running to the river; the flying keys sit in the corner](images/screenshots/explore-helicopter.webp)

### Rides and ways in

![Riding the observation wheel in 3D near the top of its turn, a blue and teal capsule hanging from the white spokes, with the fire station, offices, a factory, a stadium and the sea spread out below](images/screenshots/explore-wheel.webp)

- **Observation wheel.** Walk up the steps to the boarding platform and press `E` (**ride the
  observation wheel**): you sit in a capsule as the rim turns, carrying you up over the city and
  back down to the platform in two minutes.
- **Funfair.** Ride the **roller coaster** (up the lift hill, round the drop, the loop and the
  camelback, and back to the station), the **drop tower** (hauled up the mast, held, then dropped),
  the **carousel** (on a horse; get off whenever you like) and the **helter-skelter** (up the tower
  and round and round down the slide).
- **Miniature railway, zip wire and water slides.** Wait on the **Miniature railway**'s platform
  for the little train and ride a lap past the pond and through the tunnel. At the **Zip wire**
  climb the tower and zip down to the landing platform, hanging from the trolley. At the **Water
  park** climb the slide tower and go down any of its four flumes, on your back, into the pool.
- Look round as a ride carries you; `V` gives the view from your seat. Press `E` to get off once it
  stops. The wheels, carousel, gondola and coaster train move all the time, ridden or not.
- **Ways in.** The **Velodrome**'s pavilion has a passage through to the concourse and a gate in
  the track rail opposite, so you can cross the track to the infield; the **Amphitheatre ruins**
  have two passages into the arena, with steps up to its timber deck.

### The streets round you

- **Pedestrians.** People walk the pavements round you, each one dressed differently, from the same
  Figures, hair, clothes and held items as your Explorer. They step round parked cars and each
  other, wait at the kerb for traffic before crossing, and the traffic stops for them. You and your
  vehicle can't go through them, and they make way for you.
- **Traffic.** Cars, vans, buses, motorbikes, cyclists and tractors drive the roads and motorways
  round you, keeping left, busier where the city's traffic is heavy. They stop for you and your
  vehicle, at red traffic lights and crossings, and at level crossing barriers, and drive round
  roundabouts. At a junction with no lights they give way: at a crossroads each stops at the line
  and they take turns, and at a T-junction the side road waits for a gap. They are decoration, like the traffic on the map.
- **People at Buildings.** Visitors stroll round parks, gardens, attractions and landmarks, BMX
  riders race round their course, cyclists lap the Velodrome and karts race round the track.
- **Street furniture.** Street lights, traffic signals, Belisha beacons and the red and green men
  at crossings, speed cameras, and level crossing barriers that lower for passing trains.

### Smoke, fire and disasters

![The Explorer walking down a street in 3D towards a burning block of flats: flames up its side and a column of dark smoke above the street](images/screenshots/explore-fire.webp)

Factories and the smoking power plants send up smoke from their chimneys, as on the map. Any
disaster under way when you open Explore is there too: burning Buildings blaze, with dark smoke,
embers and a flickering glow on the street; floodwater covers the flooded streets; a failed power
plant throws sparks; the chaos monster stomps on the spot; and rubble lies where Buildings were
lost. The city is paused, so fires neither spread nor go out. With reduced motion on, the smoke and
flames hold still.

### Sound

Footsteps change with the ground underfoot (road, grass, paving, or a splash in water), the engine
of whatever you drive or fly climbs with your speed (a train rumbles and clacks over the rail
joints; a propeller buzzes, jets whine and a helicopter's blades slap), a nearby fire crackles, and
the background follows the streets round you: birdsong in the parks and the countryside, the hum of
a built-up centre, and traffic where the roads are busy. It is all made in the browser, uses the
volume sliders and the sound effects switch in Settings, and stops when you leave Explore.

### Touch, gamepad and the speedometer

![Explore on a phone held sideways: a city street with glass offices and parked police cars, a thumbstick at bottom left, a Drag to look hint and round 3rd, Run and Get in buttons at bottom right](images/screenshots/explore-touch.webp)

- **Touch.** On a touch screen, on-screen controls appear, clear of the screen's notch and rounded
  corners: put your left thumb down anywhere on the left of the screen and push to walk (or drive:
  up accelerates, down brakes and reverses, sideways steers; or fly), and drag on the right to look
  round. The big button gets in and out of vehicles, trains, aircraft and rides (it says what it
  will do), and the smaller ones switch the camera, run, hold the brake, sound the horn, switch an
  emergency vehicle's lights and siren, work a plane's throttle or a helicopter's climb, or pick the
  left or right branch on a train.
- **Gamepad.** A standard gamepad works everywhere: the sticks move and look, the triggers drive (or
  work a plane's throttle and a helicopter's climb), `A` gets in, `Y` switches the camera, `Start`
  opens the Explorer panel and `Back` returns to the map.
- **Speedometer.** It shows km/h; click it to switch to mph (and back; heights then show in feet).
  The choice is remembered.

### Picture quality

Explore starts at its best picture (a sharper image, larger shadows, grass round you and finishing
passes for ambient occlusion and colour) and steps down a level at a time if the frame rate drops,
drawing a little less far and fewer people, so it stays smooth on slower devices.

### Your Explorer

![The Explorer panel's Face tab: a close-up preview of Amara with long braids, a blue bomber jacket and an orange knitted scarf, above the choices for eyes and eye colour, with tabs for Figure, Hair, Face, Top, Bottom, Shoes, Headwear, Accessories and In hand](images/screenshots/explorer-face.webp)

Press `O` in Explore, the shirt button beside the Explorer pin, or **Explorer** in the City menu,
to dress your Explorer: choose one of twelve **Figures** (six builds, each with its own skin, hair
and face to start from) and any **skin colour**, then on the **Hair** tab any of 22 **hairstyles**
and any **hair colour**. On the **Face** tab the preview moves in close while you choose the eyes
and eye colour, eyebrows, nose, mouth, facial hair, glasses and details such as freckles or blush.
Choose a style and colours for each part of the **Outfit** (top, bottom, shoes and headwear, which
can be none; a dress replaces the bottom), add **Accessories** (earrings, a necklace or scarf, a
bag, something on the wrist and gloves, each optional), and on the **In hand** tab one of 26
**held items** to carry, from a takeaway coffee
or an umbrella to a guitar case or a picnic basket. The preview turns as you choose. **Random**
tries on a random look: **Keep** it, press **Another** for a different one, or **Discard** it to go
back to the look you had (closing the panel discards it too). Your Explorer is kept in this browser
and is the same in every city: it is
not part of any save. In Explore the scene waits, frozen, until you close the panel.

## Disasters

Fires, floods, power outages and the optional chaos monster each warn, strike and then recover
(data in [`src/data/disasters.ts`](../src/data/disasters.ts)). Fire stations put fires out, flood
walls (`Shift+G`) hold floods back, a failed plant can be repaired from the query panel, and rubble
can be bulldozed to rebuild sooner. The disasters menu (`Shift+D`) can also start one on purpose.

## Overview

The **Overview** button opens the City menu at its first tab: the city at a glance. It shows the
population, jobs and zoned tiles; which zones the city wants more of (demand, either way from a
centre line); how much of each zone is built on and how much is still empty; population and jobs
month by month (hover the chart for a month's figures); power and water used against supply; the
buildings by kind; and the average land value, happiness, pollution and crime where people live
and work.

At the top, **Taxes and season** puts two everyday choices in reach: `−` and `+` lower or raise
the tax rate a percent at a time (as the slider in the Budget does; a new rate applies from the
next month), and **Spring**, **Summer**, **Autumn** and **Winter** show the map in that season,
like clicking the season in the top bar. The seasons still turn as time passes.

## Advisors, notifications and the guide

**Advisors** (`Shift+V`) explain the city's biggest problems, most urgent first. **Notifications**
report power and water shortfalls, services over capacity, congestion, abandoned buildings, low
funds and unlocks. **Show me** points an arrow at the place a notice is about.

## Saving, loading and sharing

Cities save to named slots in the browser (IndexedDB, `Ctrl+S` / `⌘S`), autosave every three
in-game months and when the tab is hidden, and export to and import from `.citybuilder` files
(gzip-compressed JSON). Drop a `.citybuilder` file on the page to import it. Opening the game
without a seed offers to continue the autosaved city. **Share** copies a link to the same starting
map (for a Planned city, the same layout).

## Settings

Settings (`,`) cover colour mode (System, Light or Dark) and six themes (Harbour, Parkland,
Terracotta, Twilight, Graphite and High contrast), interface size, reduced motion, key bindings,
and volumes. Sound is generated in the browser and stays silent until the
first interaction.
