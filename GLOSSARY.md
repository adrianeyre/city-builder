# City Builder

A browser-based city-building simulation where the player designates land use and the city decides what gets built.

## World

**Tile**:
One square cell of the logical map grid. The simulation only knows tiles; isometric projection is a rendering concern.
_Avoid_: Cell, square, diamond (diamond is the on-screen shape, not the concept)

**Seed**:
The value a city is generated from. The same seed always produces the same starting map (and, for a Planned city, the same layout), and the same seed plus the same commands produces the same city.
_Avoid_: Map code, world ID

**Elevation**:
The height of a tile in whole steps, part of the world itself (not just its look). Water and the shore sit at the lowest step; hills rise from it, never more than one step between neighbouring tiles, except at a Rock face. Floods use it, and roads and rail climb it one step at a time. The player can raise or lower bare land a step at a time with the terrain tools.
_Avoid_: Height (ambiguous with building height)

**Rock face**:
A sheer drop of more than one Elevation step between neighbouring tiles, made with the rock face tool. Nothing climbs it; a Tunnel entrance can be cut into one at least two steps high (ADR-0013).
_Avoid_: Cliff (in player-facing text), wall (that is a flood wall)

**Ramp**:
A straight piece of road or rail that climbs one Elevation step to the next tile along it. Motorways have no ramps: they need level ground.
_Avoid_: Slope tile, incline

**Cutting**:
In Explore, a Ramp cut down into the higher tile when the tile at the foot of the step is a corner or Junction and cannot slope: a straight piece one step up, with retaining walls holding back the hill either side.
_Avoid_: Trench, sunken ramp

**View**:
How the map is turned on screen: unturned, or one, two or three quarter turns clockwise. The player turns it all the way round in quarter turns. Only the picture turns; the city, its tiles and its saves are the same in every view.
_Avoid_: Angle, camera rotation (in player-facing text), facing (that is a sprite's side)

**Explore**:
Walking and driving through the city in 3D at street level, without changing it. The simulation is paused while the player explores, and nothing done there changes the city or its save.
_Avoid_: Street view, walk mode, first-person mode (first-person is only one of its cameras)

**Explorer**:
The character the player controls while they Explore. The Explorer walks, and can get into a vehicle and drive it.
_Avoid_: Avatar, player (the player is the person playing), citizen (citizens are simulated residents)

**Explorer pin**:
The person-shaped marker the player drops on a tile of the map to Explore from there.
_Avoid_: Spawn point, marker, Explore button

**Face**:
The Explorer's eyes, eye colour, eyebrows, nose, mouth, facial hair and glasses, each one of a set of choices. Each Figure comes with its own; the player can change any of them.
_Avoid_: Avatar, expression, head

**Figure**:
The Explorer's body: one of a set of builds and hairstyles, each with its own skin colour, hair colour and Face to start from. The player chooses it, can recolour its skin and hair, and it is the same in every city.
_Avoid_: Avatar, character, body, skin

**Held item**:
Something the Explorer carries in their right hand, such as an umbrella or a briefcase, or nothing. The player chooses it, and it is the same in every city.
_Avoid_: Prop, accessory, inventory

**Outfit**:
What the Explorer wears: a top, a bottom, shoes and headwear, each in a chosen style and colour. The player chooses it, and it is the same in every city.
_Avoid_: Costume, clothes, skin

**Pedestrian**:
A person walking the pavements, on the map and in Explore, each dressed at random from the Explorer's own Figures, hair styles and Outfits (and, in Explore, held items). Decoration only, like the moving vehicles: pedestrians are not simulated residents, never issue a Command and are not saved.
_Avoid_: Citizen (citizens are simulated residents), NPC, walker (the Explorer walks), passer-by

**Visitor**:
A person at a Building in Explore, standing, sitting or queueing where the Building's model shows people, or in the Room inside it. Visitors queue, chat, dance, cheer, play, sit and stroll as suits the Building, and answer the Explorer who chats to them. Decoration only, like Pedestrians: not simulated residents and not saved.
_Avoid_: NPC, citizen (citizens are simulated residents), Pedestrian (Pedestrians walk the pavements)

**Room**:
The inside of a Building in Explore, which the Explorer walks into from its wall: furnished for the kind of Building (a club's dance floor and bar, a theatre's seats and stage, a shop's aisles and till), with Visitors in it, seats to sit on and things to do. It is made up as the Explorer goes in, the same each time, and is not part of the city or its save. Open-air places (parks, pitches, plazas) have none: they are walked round.
_Avoid_: Interior level, scene, indoor map

**Layer**:
A city-wide per-tile measure such as land value, pollution, crime or happiness, shown to the player as a heatmap.
_Avoid_: Overlay (that is the visual of a layer), map

## Land use

**Zone**:
A land-use designation (residential, commercial or industrial, at low or high density) that the player paints onto tiles.
_Avoid_: Plot, district, area

**Lot**:
A group of contiguous tiles with the same zone that is occupied by exactly one building.
_Avoid_: Plot, parcel, developed zone tile

**Building**:
A structure the city grows on a lot (or the player places, for services and utilities). Destroying any tile of its lot destroys the whole building; the tiles keep their zone.
_Avoid_: Structure, property

**Density**:
Whether a zone is built up low (houses, small shops and workshops) or high (flats, offices and heavy works). High-density buildings hold far more people and jobs but bring more crime, fire risk and pollution, and only grow where land value is high enough. A building has the density of the tiles it grew on.
_Avoid_: Tier, zone level

**Building level**:
How developed a growable building is: small, medium or large (levels 1 to 3). Buildings move up a level when land value is high enough and down when it falls; a higher level holds more people or jobs and pays more tax.
_Avoid_: Upgrade (that is the change, not the level), tier, density

**Demand**:
How much the city currently wants more of each zone type (residential, commercial, industrial).
_Avoid_: RCI bars (that is the UI), need

## Networks

**Road network**:
Connected road tiles. Every lot needs road access, and roads also carry water to the tiles they touch.
_Avoid_: Street grid

**Power network**:
Power plants, power lines, underground power cables and the powered buildings they connect, which pass power on to their neighbours.
_Avoid_: Grid (ambiguous with the tile grid)

**Water network**:
Pumps, and the roads and underground water pipes that distribute their water (ADR-0011).
_Avoid_: Water mains

**Power plant**:
Any player-placed building that supplies power: coal, diesel, wind, solar, gas, biomass, energy-from-waste, geothermal, tidal, hydroelectric, solar tower, nuclear or fusion. Each type has its own capacity, upkeep and pollution (`src/data/utilities.ts`).
_Avoid_: Generator (one type), power station (used in some type names only)

**Water pump**:
Any player-placed building that supplies water. A _surface pump_ draws from the water beside it and must be placed next to water; a _ground pump_ (borehole, wind pump, water tower, rain tanks) draws from wells or rain and goes anywhere.
_Avoid_: Well (one kind of ground pump)

**Underground**:
The view, and the networks in it, that run beneath the map: water pipes, power cables and road and rail Tunnels. They take no room on the surface, so zones and Buildings can sit on top of them.
_Avoid_: Subway, sewers

**Tunnel**:
A road or rail tunnel: a network laid in the Underground, beneath anything on the map. It joins the road or rail on the surface only at a Tunnel entrance (ADR-0013).
_Avoid_: Subway, underpass

**Tunnel entrance**:
A road or rail tile at the foot of a Rock face, cut into it, where the surface network runs into the tunnel under the rock.
_Avoid_: Portal (in player-facing text), tunnel mouth

**Motorway network**:
Connected motorway tiles: a two-tile-wide dual carriageway with far more capacity than roads. No lot can take access from it; it meets the road network only at junctions.
_Avoid_: Highway, freeway, expressway

**Junction**:
A placed piece that links the motorway network to the road network (a slip road).
_Avoid_: Interchange, on-ramp, exit

**Road junction**:
A road tile at ground level where three or four roads meet: a T-junction or a crossroads. It can be run by traffic lights or a roundabout.
_Avoid_: Intersection (and never "Junction", which is the motorway slip road)

**Traffic control**:
What the player puts on a road tile to control its traffic: **traffic lights** or a **roundabout** on a road junction, each letting more traffic through it, or **speed cameras**, a **speed camera van**, a **crossing** or a **central reservation** on a straight road, which quieten the street round them. At most one per tile, stored in the `trafficControl` Layer (ADR-0017, ADR-0018).
_Avoid_: Road furniture, signals (for the whole set)

**Crossing**:
A place on a straight road where people cross, as the UK marks them: a **zebra** (stripes and Belisha beacons, no signals), or a signalled **pelican**, **puffin**, **toucan** (shared with cyclists) or **pegasus** (and horse riders) crossing. A traffic control (ADR-0018).
_Avoid_: Level crossing (where rail crosses a road), pedestrian crossing (for the signalled ones only)

**Central reservation**:
A kerbed island down the middle of a straight road with lit keep-left bollards and traffic signals on it, and a signalled crossing through it. A traffic control (ADR-0018).
_Avoid_: Median, refuge (on its own)

**Street light**:
A lamp column on the pavement. Not placed: every other tile of a plain straight road has one, on alternate sides (ADR-0018).
_Avoid_: Lamp post (for the modern columns)

**Pavement**:
The raised footway either side of a road, from the kerb to the grass verge. Pedestrians walk on it.
_Avoid_: Sidewalk, footpath

**Rail network**:
Connected rail track. It carries passengers only, between stations.
_Avoid_: Railway line, tracks

**Station**:
A building on the rail network where trips can switch between road and rail.
_Avoid_: Stop, depot, terminal

**Bus stop**:
A small building beside a road where trips can board a bus and ride the road network to another bus stop. A full bus is one vehicle on the road.
_Avoid_: Bus station, depot (there is no depot)

**Level crossing**:
A tile where the rail network crosses the road network at the same level, lowering the road's capacity. Motorways never have them.
_Avoid_: Railroad crossing, grade crossing

**Bridge**:
A stretch of road, motorway or rail that passes over water or over another network. A bridge over another network is a flyover.
_Avoid_: Overpass, viaduct (a viaduct is one bridge type)

**Approach**:
The one or two straight tiles of a network on land before each end of a bridge, which climb on a retaining wall from the ground up to the deck. Only how it is drawn: the tiles are ordinary ground-level network.
_Avoid_: Ramp (a ramp is network climbing one step of terrain), embankment

**Bridge type**:
The design a bridge is built in (for example beam, arch, truss or suspension). It sets the bridge's maximum span, cost, upkeep and look.
_Avoid_: Bridge style, bridge model

**Span**:
The number of tiles a bridge crosses between its two ends on land.
_Avoid_: Length, gap

**Coverage**:
Whether a tile is served by a network or a service building within its range.
_Avoid_: Reach, radius (radius is just one way of computing coverage)

## Services

**Service building**:
A player-placed building with road access that serves the tiles in its coverage, up to its capacity, for a monthly upkeep. Fire station, police station, clinic, hospital and school are service buildings.
_Avoid_: Amenity, facility, public building

**Capacity**:
How many residents a service building can serve. Over capacity, its coverage weakens.
_Avoid_: Beds, places, slots

**Clinic**:
A small, cheap health service building with a short coverage range.
_Avoid_: Doctors, surgery, GP, health centre

**Hospital**:
A large health service building with a wide coverage range.
_Avoid_: Medical centre

**School**:
The single education service building.
_Avoid_: Academy, primary, secondary (no tiers)

## Destinations

**Leisure venue**:
A large building with road access that raises happiness and land value around it but adds noise and traffic, unlocked by population. The football stadium and the ice rink are leisure venues.
_Avoid_: Attraction, entertainment building, landmark (a landmark is placed for looks and land value only)

**Park**:
A small player-placed green space (small park, plaza, large park) that raises land value and happiness around it, for a monthly upkeep. It needs no road.
_Avoid_: Garden, green

**Landmark**:
A larger, showier player-placed place (monument, clock tower, observation wheel) that raises land value and happiness over a wide area, unlocked by population. Long showy Bridge types count like a landmark for land value.
_Avoid_: Attraction, wonder

**Airport**:
One large, flat building per city, unlocked by population, that raises commercial and industrial demand and makes heavy noise around it.
_Avoid_: Airfield, aerodrome

## Money

**Funds**:
The city's money, in whole pounds. Building charges it; the monthly budget adds to or takes from it.
_Avoid_: Cash, balance, treasury

**Cost**:
What a command charges to the funds when it is applied (per tile for networks, zones and demolition). Undo refunds it exactly.
_Avoid_: Price tag, fee

**Budget**:
One month's income (property tax from growable buildings) and expenses (upkeep of services, venues and transport, and road and utility maintenance), settled at each month boundary.
_Avoid_: Accounts, finances

**Tax rate**:
The percentage of property value the city collects each month. Above the neutral rate it lowers demand and happiness; below it raises them.
_Avoid_: Levy, tax level

**Bankruptcy**:
What happens when funds stay negative for longer than the warning stage allows: time stops and the city accepts no more commands. Only in Standard mode.
_Avoid_: Game over

## Disasters

**Disaster**:
An event that harms the city: a fire, a flood, a power outage or the chaos monster. Every disaster has a warning, an impact and a recovery phase, each announced with a Notification. Random disasters can be switched off; any disaster can be started on purpose from the disasters menu.
_Avoid_: Catastrophe, event (an event is the worker's message)

**Rubble**:
What a fire, flood or the chaos monster leaves of a Building: one tile of rubble per tile of its Lot. It keeps the tiles' Zone. The city clears it when the disaster's recovery ends, or the player can bulldoze it sooner.
_Avoid_: Ruins, debris

**Flood wall**:
A low wall the player draws along a shore. Floods never pass it.
_Avoid_: Levee, dyke, sea wall

**Chaos monster**:
The optional disaster: an original giant that walks across the map from one edge to the other, wrecking what it treads on. Off by default.
_Avoid_: Kaiju, Godzilla (or any other film monster's name)

## Feedback

**Notification**:
A plain-language message from the simulation about a problem or milestone, raised once when the condition starts. One about a place has a "Show me" button that moves the camera there.
_Avoid_: Alert, toast, event

**Advisor**:
The panel that lists the city's biggest problems in plain language, each saying where it is, why it happens and what to do, with a "Show me" button.
_Avoid_: Assistant, tips

**Information panel**:
The movable HUD panel that says why a click or drag built nothing and how to fix it (for example why a water pump cannot go where it was tried), keeping the last few such messages until dismissed. It opens by itself when something cannot be built, unless the player turns that off.
_Avoid_: Toast, popup, error log

**Heatmap**:
The overlay that shows a layer as colours over the map, with a legend. Querying a tile explains its value as the parts that add up to it.
_Avoid_: Layer (the layer is the data; the heatmap is how it is shown)

## Time

**Tick**:
The smallest step of simulated time, equal to one in-game day.
_Avoid_: Frame, turn, step

**Month**:
A fixed number of ticks. At each month boundary the budget is settled and growth is evaluated.
_Avoid_: Period, cycle

**Speed**:
How many ticks run per real second: Paused, 1x, 2x or 4x.
_Avoid_: Slow, Normal, Fast

## Player actions

**Command**:
A single player action (place road, paint zone, bulldoze, ...) applied to the simulation.
_Avoid_: Action, operation, event

**Undo history**:
The commands issued since the last tick. They can be undone exactly with a full refund. Each tick commits and clears the history.
_Avoid_: Rewind, history

**Save**:
A versioned snapshot of the whole city state, migrated forward when the game updates. Kept in a named slot in the browser, in the autosave slot, or in an exported file.
_Avoid_: Replay (a replay is a command log, which is not a save)

**Autosave**:
The save the game writes on its own, every few months and when the page is hidden, into its own slot.
_Avoid_: Quicksave, checkpoint

## Modes

**Sandbox**:
A game mode with unlimited money, no bankruptcy and everything unlocked.

**Standard**:
The normal game mode with a budget, debt and bankruptcy.
_Avoid_: Normal mode, campaign

**Scenario**:
A fixed challenge: a starting map, funds and disaster options, and Goals to meet within a time limit. When the goals are met or the time runs out, the city carries on as a free city.
_Avoid_: Level, mission, campaign

**Planned city**:
A new city whose roads, rail lines, motorway, tunnels, zones, utilities, services and a random choice of parks, leisure venues and landmarks are laid out for the player from the Seed when it is founded. Its zones start empty and grow like any other city's. The player asks for one with "Create City".
_Avoid_: Random city, auto city, generated city

**Goal**:
A figure a Scenario asks for, such as a population, funds, happiness, jobs or a positive monthly budget. A Scenario is won when every goal holds at once.
_Avoid_: Objective, target (the target is the goal's number)
