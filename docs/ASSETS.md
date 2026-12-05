# Assets

Every asset shipped in the public repository, with its source and licence (PRD §6.1, §7; art
bible review checklist). Code is MIT; assets are licensed separately and listed here.

## Final art

Every sprite is **original work, modelled in code with Blender's Python API and rendered through
the template scene** in the private `city-builder-art` repo
([ADR-0006](architectural-decision-record/0006-pre-rendered-3d-sprites.md),
[ADR-0008](architectural-decision-record/0008-private-art-source-repo.md),
[ADR-0009](architectural-decision-record/0009-sprites-modelled-in-code.md)). No bought, commissioned
or third-party models, textures or sprites are used. Each sprite is rendered with Cycles as a 4x
master (kept in the art repo) and downscaled to the `@2x` and `@1x` PNGs committed here, which are
dedicated to the public domain under **CC0 1.0**
([legal code](https://creativecommons.org/publicdomain/zero/1.0/legalcode)).

### Explore's 3D models (GLB)

Explore ([ADR-0014](architectural-decision-record/0014-explore-in-real-time-3d.md)) draws the
city from GLB files exported by the same `bpy` model scripts as the sprites, in the private
`city-builder-art` repo (`pnpm glb` there: meshopt-compressed geometry and KTX2 textures). Only the
exported files and their manifest are in this repository, never the sources
([ADR-0008](architectural-decision-record/0008-private-art-source-repo.md)). They are original
work, dedicated to the public domain under **CC0 1.0** like the sprites, and load only when the
player explores.

The GLB export builds each model with more street-level detail than its sprite has (the switch
is `geo.HQ`, which only the export turns on, so the sprites never change). It never changes a
model's footprint, height or silhouette:

- Round parts get more segments. Every mesh is smooth-shaded with a 35 degree crease and normals
  weighted by face area, so bevelled edges and curves catch the light.
- Every Building's bare window panes get a frame standing proud of the glass, glazing bars and a
  sill (`cbart/detail.py`, which reads the finished model, so it works on every family). Plain
  doors get panels and a handle.
- Pitched and hipped roofs get a covering with depth, soffits under the eaves, and ridge and hip
  tiles. Houses get gutters and downpipes, parapets get copings, shop fronts get stall risers,
  pilasters and a cornice, and curtain-wall towers get a crown.
- Trees get clustered leaf clumps, flared and tapering trunks, and spruces drooping tiers.
  Hedges, shrubs and flower beds are modelled leaf by leaf.
- Roads get rounded kerbs, gutters and drain grates. Rail gets profiled rails with chairs on
  concrete sleepers. Motorways get barriers on posts. Bridges, street lamps, benches and bollards
  get their real parts.

This detail is drawn only near the camera: the distance copies (`.lod.glb`) are built without it,
so they stay as light as before.

| Asset | Files (`public/explore/`) | Model source (`city-builder-art/blender/`) | Licence |
| --- | --- | --- | --- |
| Manifest: every map frame to its GLB, sizes, wheels and train cars, and the Explorer's Figures, Outfits and palette | `manifest.json` | `tools/export-glb.mjs` | CC0 1.0 |
| Every sprite's model in 3D: terrain and seasonal grass, roads, rail, Level crossings, motorways, Junctions, power lines, flood walls, zone tints, Bridge pieces, every Building at every level and density, trees in every Season, effects and every vehicle; Buildings and trees with simplified stand-ins (`.lod.glb`) for distant views | `models/<category>/<frame>.glb` | `models/*.py`, exported by `export_glb.py` | CC0 1.0 |
| Explore-only pieces: Rock face and its grassy lip, retaining wall, road and rail Tunnels (16 shapes each) and their portals | `models/explore/*.glb` | `models/explore.py` | CC0 1.0 |
| The attraction venues and what is driven, flown and ridden at them: eight tanks (each with a turret that turns), a rocket, three hot-air balloons, jet skis, speedboats, dodgems, quad bikes, dirt bikes, biplanes and monster trucks; the miniature railway's train; the racecourse's motorhome and horse van; and the 105 road vehicles; each with its distance copy (`.lod.glb`) | `models/{buildings,vehicles,rides}/*.glb` | Generated in this repository by [`tools/attractions/`](../tools/attractions/README.md) | CC0 1.0 |
| The Explorer and every person dressed like them: 12 Figures over 6 builds (each with every face choice), 28 hair styles on every Figure, and 154 Outfit and accessory styles (tops, bottoms, shoes, headwear, neckwear, bags, wristwear and gloves) for every build; held items | `models/explorer/*.glb` | Figures, hair and wardrobe: generated in this repository by `tools/people/` ([ADR-0019](architectural-decision-record/0019-people-generated-in-the-public-repo.md)), from the MakeHuman base mesh, morph targets, skeleton and weights ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/), makehumancommunity.org); held items: `explorer/`, exported by `export_explorer.py` | CC0 1.0 |

The texture atlas (`public/atlas/`) is **generated by the build** (`pnpm atlas`, which runs as part
of `pnpm dev` and `pnpm build`) from these PNGs and is never committed.

| Asset | Files (`@1x.png` and `@2x.png`) | Model source (`city-builder-art/blender/models/`) | Licence |
| --- | --- | --- | --- |
| Grass (2 variants), water | `terrain/{grass_l1_1x1_{a,b},water_l1_1x1_a}` | `terrain.py` | CC0 1.0 |
| Seasonal grass: spring, autumn and winter versions of both grass variants | `terrain/grass-{spring,autumn,winter}_l1_1x1_{a,b}` | Recoloured from the summer grass (`seasons_recolour.mjs`) | CC0 1.0 |
| Trees: broadleaf, conifer, light broadleaf | `trees/tree_l1_1x1_{a,b,c}` | `trees.py` | CC0 1.0 |
| Trees: silver birch, English oak, cherry, Lombardy poplar, Scots pine | `trees/tree_l1_1x1_{d,e,f,g,h}` | `trees_seasons.py` | CC0 1.0 |
| Seasonal trees: every tree in spring, autumn and winter | `trees/tree-{spring,autumn,winter}_l1_1x1_{a..h}` | `trees_seasons.py` (the five new trees in every season, and the bare winter broadleaves `a` and `c`); spring and autumn `a` to `c` and winter `b` recoloured from their summer sprites (`seasons_recolour.mjs`) | CC0 1.0 |
| Road, 16 auto-tile variants | `roads/road_l1_1x1_m00` to `m15` | `roads.py` | CC0 1.0 |
| Rail track and level crossings, 16 variants each | `rail/{rail,crossing}_l1_1x1_m00` to `m15` | `rail.py` | CC0 1.0 |
| Motorway and junction slip roads, 16 variants each | `motorway/{motorway,junction}_l1_1x1_m00` to `m15` | `motorway.py` | CC0 1.0 |
| Power lines and flood walls, 16 variants each | `utilities/{powerline,floodwall}_l1_1x1_m00` to `m15` | `utilities.py` | CC0 1.0 |
| Zone tints, low and high density (hatched) | `zones/{residential,commercial,industrial}{,-dense}_l1_1x1_a` | `zones.py` | CC0 1.0 |
| Growable homes, shops and industry at levels 1 to 3, low and high density, 1x1 to 3x3 | `buildings/{house,apartments,flats,shop,office,offices,mall,tower,workshop,factory,works}_l*_*_a` (and `house_l1_1x1_b`) | `growable.py` | CC0 1.0 |
| Power plant (coal power station), water pump, rubble | `buildings/{powerplant_l1_2x2_a,pump_l1_1x1_a,rubble_l1_1x1_a}` | `growable.py` | CC0 1.0 |
| Service buildings: fire station, police station, clinic, hospital, school | `buildings/{firestation_l1_2x2_a,policestation_l1_2x2_a,clinic_l1_2x2_a,hospital_l1_4x4_a,school_l1_3x3_a}` | `services.py` | CC0 1.0 |
| Leisure venues: football stadium, ice rink | `buildings/{stadium_l1_8x10_a,icerink_l1_5x6_a}` | `leisure.py` | CC0 1.0 |
| Parks and landmarks: small park, plaza, large park, monument, clock tower, observation wheel | `buildings/{smallpark_l1_1x1_a,plaza_l1_2x2_a,largepark_l1_3x3_a,monument_l1_2x2_a,clocktower_l1_2x2_a,observationwheel_l1_4x4_a}` | `parks.py` | CC0 1.0 |
| Fire and police: fire headquarters, fire post, police headquarters, police box, courthouse, prison, ambulance station | `buildings/{firehq_l1_3x3_a,firepost_l1_1x2_a,policehq_l1_3x3_a,policebox_l1_1x1_a,courthouse_l1_3x2_a,prison_l1_4x4_a,ambulance_l1_2x2_a}` | `safety.py` | CC0 1.0 |
| Health and education: care home, pharmacy, library, nursery, college, university | `buildings/{carehome_l1_3x2_a,pharmacy_l1_1x1_a,library_l1_2x2_a,nursery_l1_2x1_a,college_l1_3x3_a,university_l1_5x5_a}` | `care_learning.py` | CC0 1.0 |
| Parks: playground, picnic area, community garden, splash pad, basketball court, allotments, skate park, tennis courts, bowling green, duck pond, rose garden, bandstand, wildflower meadow, dog park, rock garden, hedge maze | `buildings/{playground,picnic,communitygarden,splashpad}_l1_1x1_a`, `buildings/basketball_l1_1x2_a`, `buildings/{allotments,skatepark,tennis,bowlinggreen,duckpond,rosegarden,bandstand,meadow,dogpark,rockgarden}_l1_2x2_a`, `buildings/hedgemaze_l1_3x3_a` | `parks_more.py` | CC0 1.0 |
| Landmarks: town hall, cathedral, parish church, castle keep, windmill, lighthouse, pagoda, memorial arch, broadcast tower, observatory, palm house | `buildings/{townhall_l1_3x3_a,cathedral_l1_3x4_a,church_l1_2x2_a,castle_l1_4x4_a,windmill_l1_2x2_a,lighthouse_l1_1x1_a,pagoda_l1_2x2_a,arch_l1_2x2_a,broadcasttower_l1_2x2_a,observatory_l1_2x2_a,palmhouse_l1_3x2_a}` | `landmarks.py` | CC0 1.0 |
| Leisure venues: cinema, theatre, concert hall, museum, art gallery, aquarium, zoo, lido, bowling alley, funfair | `buildings/{cinema_l1_2x2_a,theatre_l1_3x2_a,concerthall_l1_3x3_a,museum_l1_3x3_a,gallery_l1_2x2_a,aquarium_l1_3x3_a,zoo_l1_5x5_a,lido_l1_3x3_a,bowlingalley_l1_2x2_a,funfair_l1_4x4_a}` | `venues.py` | CC0 1.0 |
| More fire, police, health and education: fire training ground, fire lookout tower, mounted police stables, police training college, dental surgery, children's hospital, air ambulance base, secondary school, art school, research institute, music conservatoire | `buildings/{firetraining_l1_3x3_a,firewatch_l1_1x1_a,mountedpolice_l1_3x2_a,policecollege_l1_3x3_a,dentist_l1_1x1_a,childrenshospital_l1_3x3_a,airambulance_l1_2x2_a,secondaryschool_l1_4x3_a,artschool_l1_2x2_a,research_l1_3x3_a,conservatoire_l1_3x2_a}` | `services_more.py` | CC0 1.0 |
| More leisure venues: sports centre, velodrome, racecourse, golf course, amusement arcade, casino, nightclub, planetarium, science centre, opera house | `buildings/{sportscentre_l1_3x3_a,velodrome_l1_5x4_a,racecourse_l1_8x6_a,golf_l1_6x6_a,arcade_l1_2x1_a,casino_l1_3x3_a,nightclub_l1_2x2_a,planetarium_l1_3x3_a,sciencecentre_l1_4x3_a,operahouse_l1_4x4_a}` | `venues_more.py` | CC0 1.0 |
| Water park, climbing centre, cricket ground, go-kart track, circus big top; fountain, Japanese garden, sculpture garden, boating lake, crazy golf | `buildings/{waterpark_l1_5x5_a,climbing_l1_2x2_a,cricket_l1_6x6_a,gokart_l1_4x4_a,circus_l1_3x3_a,fountain_l1_1x1_a,japanesegarden_l1_3x3_a,sculpturegarden_l1_2x2_a,boatinglake_l1_3x3_a,minigolf_l1_2x2_a}` | `leisure_parks_more.py` | CC0 1.0 |
| Outdoor gym, adventure playground, orchard, city farm, arboretum, BMX track, butterfly house; victory column, obelisk, abbey ruins | `buildings/{outdoorgym_l1_1x1_a,adventureplay_l1_2x2_a,orchard_l1_2x2_a,cityfarm_l1_3x3_a,arboretum_l1_3x3_a,bmx_l1_2x3_a,butterflyhouse_l1_2x2_a,column_l1_2x2_a,obelisk_l1_1x1_a,abbeyruins_l1_3x3_a}` | `parks_landmarks_more.py` | CC0 1.0 |
| More landmarks: stone circle, market cross, observation tower, mosque, synagogue, Hindu temple, biodome, stately home, amphitheatre ruins | `buildings/{stonecircle_l1_3x3_a,marketcross_l1_1x1_a,obstower_l1_2x2_a,mosque_l1_3x3_a,synagogue_l1_2x2_a,mandir_l1_3x3_a,biodome_l1_4x4_a,statelyhome_l1_4x3_a,amphitheatre_l1_4x4_a}` | `landmarks_more.py` | CC0 1.0 |
| Power plants: nuclear power station, gas power station, diesel generator, biomass power station, energy-from-waste plant, geothermal power station, fusion reactor | `buildings/{nuclear_l1_4x4_a,gasplant_l1_3x2_a,diesel_l1_1x1_a,biomass_l1_3x3_a,wasteplant_l1_3x3_a,geothermal_l1_3x3_a,fusion_l1_5x5_a}` | `power_thermal.py` | CC0 1.0 |
| Power plants: wind turbine, wind farm, solar farm, solar power tower, hydroelectric power station, tidal power station | `buildings/{windturbine_l1_1x1_a,windfarm_l1_3x3_a,solarfarm_l1_3x3_a,solartower_l1_4x4_a,hydro_l1_3x2_a,tidal_l1_2x2_a}` | `power_renewable.py` | CC0 1.0 |
| Water pumps: borehole pump, wind pump, water tower, rainwater harvesting tanks, reservoir intake, Victorian pumping station, water treatment works, desalination plant | `buildings/{borehole_l1_1x1_a,windpump_l1_1x1_a,watertower_l1_1x1_a,raintanks_l1_2x2_a,intaketower_l1_1x1_a,pumpingstation_l1_2x2_a,treatmentworks_l1_3x3_a,desalination_l1_3x2_a}` | `water_more.py` | CC0 1.0 |
| Station (along x and y), bus stop, airport | `buildings/{station_l1_1x1_{x,y},busstop_l1_1x1_a,airport_l1_6x10_a}` | `transport_buildings.py` | CC0 1.0 |
| Bridges: 10 types, start, middle and end deck pieces along x and y | `bridges/<type>_l1_1x1_{x,y}{s,m,e}` | `bridges.py` | CC0 1.0 |
| Train, bus (along x and y), plane, chaos monster (2 frames) | `vehicles/{train,bus}_l1_1x1_{x,y}`, `vehicles/plane_l1_1x1_y`, `vehicles/monster_l1_1x1_{a,b}` | `vehicles.py` | CC0 1.0 |
| British trains: steam, electric, high-speed diesel, diesel multiple unit, freight; each heading +x, -x, +y and -y | `vehicles/train-{steam,electric,highspeed,sprinter,freight}_l1_1x1_{xp,xn,yp,yn}` | `uk_trains.py` (helpers in `_vehicle_lib.py`) | CC0 1.0 |
| Road traffic: 20 cars, 8 vans, 6 buses and 6 motorbikes with riders (the ids are listed in `src/render/fleet.ts`); each heading +x, -x, +y and -y | `vehicles/{car,van,bus,moto}-<id>_l1_1x1_{xp,xn,yp,yn}` | `uk_road.py` (helpers in `_vehicle_lib.py`) | CC0 1.0 |
| Aircraft to fly in Explore: a regional airliner in three liveries, a light aircraft, the air ambulance and the police helicopter (GLB only: the map draws the Buildings' own aircraft); each heading +x, -x, +y and -y | `public/explore/models/vehicles/{airliner-blue,airliner-red,airliner-teal,aircraft-light-white,heli-air-ambulance,heli-police}_l1_1x1_xp.glb` | `aircraft.py` (the helicopters from `_safety_a_lib.py` and `_safety_b_lib.py`) | CC0 1.0 |
| Rides' moving parts in Explore: the observation wheel's rim and its capsules (one of each colour), and the funfair's carousel, drop-tower gondola and coaster cars; each in its Building's coordinates, moved by the game (GLB only: the map draws them in the Buildings' sprites) | `public/explore/models/rides/{observationwheel_l1_4x4_a-wheel,observationwheel_l1_4x4_a-cab0..5,funfair_l1_4x4_a-carousel,funfair_l1_4x4_a-drop,funfair_l1_4x4_a-car,funfair_l1_4x4_a-carnose}.glb` | `parks.py` and `_parks_small_lib.py` (the wheel), `venues.py` (the funfair) | CC0 1.0 |
| Emergency vehicles: four police cars, three ambulance cars, an ambulance and four fire engines; each heading +x, -x, +y and -y | `vehicles/{car,van,truck}-<id>_l1_1x1_{xp,xn,yp,yn}` | `uk_emergency.py` | CC0 1.0 |
| Pedestrians: 12 figures (the Explorer's Figures and wardrobe), each heading +x, -x, +y and -y, 8 walking frames and a standing frame, split into tintable layers and a shadow | `people/p<NN>_{xp,xn,yp,yn}_<frame>_{shadow,skin,hair,top,bottom,shoes,extra}` | `render_people.py` (gait in `explorer/gait.py`) | CC0 1.0 |
| Effect particles: smoke, flame, water glint | `effects/{smoke,flame,glint}_l1_1x1_a` | `effects.py` | CC0 1.0 |
| Tool menu icons: a square 3D render of every tool, rail group and Bridge type, and the underground view ([ADR-0012](architectural-decision-record/0012-3d-tool-icons.md)) | `assets/icons/<name>@{1x,2x}.webp` (not in the atlas) | `blender/icons.py`, rendered by `blender/render_icons.py`, exported by `tools/export-icons.mjs` | CC0 1.0 |
| The ten attraction venues (each from all four sides) and their tool icons; 105 road vehicles (a hundred cars, vans, motorhomes and motorbikes, and five hypercars), each heading +x, -x, +y and -y; and the racecourse's motorhome and horse van | `buildings/{tankmuseum,rocketpad,balloonfield,watersports,dodgems,motocross,minirailway,zipwire,aerodrome,monsterarena}_*`, `vehicles/<id>_l1_1x1_{xp,xn,yp,yn}`, `assets/icons/<venue>@{1x,2x}.webp` | Generated in this repository by [`tools/attractions/`](../tools/attractions/README.md) (`venues.py`, `catalogue.py`, `lib/`), rendered by `render_job.py` | CC0 1.0 |
| Icon, favicons, app icons and share image | `src/brand/*.svg`, rendered to `public/` by `scripts/build-brand.ts` | Original, drawn for this project | MIT, like the code |

All sprite paths are under `assets/sprites/`, and tool icons under `assets/icons/`. The chaos monster is an original creature. Every
Building and the plane also has `_r1` to `_r3` frames, the same model rendered from the other three
sides for camera rotation (ADR-0010), from the same modules and under the same licence.

### Notes

- The atlas ships at 1x (loaded for first play) and 2x (streamed in after first play on HiDPI
  screens), each as KTX2 (Basis Universal UASTC) and lossless WebP
  ([ADR-0007](architectural-decision-record/0007-ktx2-compressed-sprite-atlases.md)). Sizes are in
  [`performance-budget.md`](performance-budget.md). The KTX2 encoder is the `ktx2-encoder` npm
  package (MIT, bundling the Apache-2.0 Basis Universal encoder), a build-time tool only. The site
  serves Pixi's KTX2 transcoder (`libktx.js` and `libktx.wasm`, from the MIT `pixi.js` package,
  built from the Apache-2.0 KTX-Software) beside the atlas; `pnpm atlas` copies it there.
- Sprites are rendered tight to their footprint and are not trimmed afterwards: buildings must keep
  their full footprint width so the renderer can cut them into half-tile slices for depth sorting.
  An `nu` x `nv` footprint (tiles along x and y) gives a sprite `(nu + nv) * 64` px wide, with the
  anchor (the bottom corner of the footprint) `nu * 64` px from its left edge. Object sprites are as
  tall as their model plus a few pixels; ground tiles keep a fixed height (64 px, or a little more
  for barriers and crossing posts) because the renderer maps their diamond onto ramps.
- Bridge decks are object sprites with their running surface 30 px above the ground on piers, so
  the water or network under them stays visible and trains on a deck line up with it.
- The effect sprites are small particles drawn in real time, not baked into other sprites.
- Seasons: summer is the base art. A seasonal frame puts the season after the family name
  (`trees/tree-winter_l1_1x1_d` beside `trees/tree_l1_1x1_d`), and `src/render/seasons.ts` picks
  the frame for the season of the in-game month.
- Until v1.0 the game shipped CC0 SVG placeholders generated by `scripts/placeholder-art.ts`
  (M1 to M7). They are gone: every frame was replaced by final art under the same name.

### Sound and effects

Every sound in the game, Explore's included, is synthesised in the browser with the Web Audio API
from oscillators, filters, envelopes and white noise (`src/audio/engine.ts`). No recording or
sample of any kind ships, so there is nothing to license: all of it is original to this project
(MIT, like the code).

| Sound | How it is made |
| --- | --- |
| Footsteps on road, grass, hard ground and water | Short bursts of filtered noise (a gritty scuff, a soft brush, a crisp click, a wet splash) over a low enveloped thump, varied a little each step |
| Vehicle engines (car, van, bus, motorbike, train) | Three detuned sawtooth and square oscillators at the engine's firing pitch through a lowpass that opens with the throttle, with band-passed noise for tyres and wind; gears change automatically |
| Train wheels | A pair of short noise clacks at each rail joint (every 18 m), one per bogie |
| Fire | Random crackles and pops of high-passed noise over a low roar |
| Ambience (birdsong, city hum, traffic, alarm) | The map's own beds, mixed from the Explorer's surroundings |

Explore's smoke, flame, ember, spark and glow particles use one 512 x 512 texture generated in code
when Explore opens (`src/explore/scene/particles.ts`): fractal noise for billowing smoke lit from
above, a flickering tongue of flame and a soft glow. The chaos monster and rubble are the Blender
models listed above.

## Landing page pictures

The pictures on the landing page (`about/images/`) are real screenshots of the game, never mock-ups.

- **Screenshots** (`about/images/*.webp`, 1280 x 800): the game captured headlessly with audio
  muted at 2x and scaled to 1280 wide. The town is the reference city's commands
  (`src/render/debug/referenceCity.ts`) without its south-west transport showcase, plus four more
  water pumps, a second power plant and a little rezoning, built as a save file and imported
  through Save and load, then run in Standard mode at an 11% tax rate to 1 July, Year 4 (1,428
  residents, £91,058 in funds, +£1,346 a month), so nothing is short of power or water. The winter
  shot is the season button clicked twice; the dark one uses the dark colour scheme.
- **Hero and feature stills** (`about/images/feature/`): composed from those screenshots with the
  [stageshow](https://github.com/benjitaylor/skills) kit and its framing rules, and filmed with its
  rehearsal gate (`film.mjs --gate`, every picture passing in light, dark and at phone width). The
  hero is the game in a browser window, inset top-left and run off the right and bottom, with the
  real tile-details panel straddling its left edge over the tool menu; the phone gets its own
  closer crop. The feature tiles are a bento in the "hero and strip" layout: the town close up, a
  stat in large type, the real budget panel, the land value heatmap with its real legend, and
  winter. Each is a transparent 2x WebP, with a dark twin where it shows interface, so the page's
  own tile colour shows through and `<picture>` picks the scheme.
