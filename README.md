# City Builder

[![CI](https://github.com/adrianeyre/city-builder/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/adrianeyre/city-builder/actions/workflows/ci.yml?query=branch%3Amain)
[![Coverage](https://codecov.io/gh/adrianeyre/city-builder/graph/badge.svg?branch=main)](https://codecov.io/gh/adrianeyre/city-builder)
[![Release](https://github.com/adrianeyre/city-builder/actions/workflows/release.yml/badge.svg?branch=main)](https://github.com/adrianeyre/city-builder/actions/workflows/release.yml)
[![Pages](https://github.com/adrianeyre/city-builder/actions/workflows/pages.yml/badge.svg)](https://github.com/adrianeyre/city-builder/actions/workflows/pages.yml)
[![Latest release](https://img.shields.io/github/v/release/adrianeyre/city-builder?sort=semver)](https://github.com/adrianeyre/city-builder/releases/latest)
[![Node](https://img.shields.io/badge/node-%3E%3D26-339933?logo=node.js&logoColor=white)](package.json)
[![pnpm](https://img.shields.io/badge/pnpm-%3E%3D12-F69220?logo=pnpm&logoColor=white)](package.json)
[![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-FE5196?logo=conventionalcommits&logoColor=white)](https://www.conventionalcommits.org)
[![semantic-release](https://img.shields.io/badge/semantic--release-conventionalcommits-e10079?logo=semantic-release)](https://github.com/semantic-release/semantic-release)

A free, open-source isometric city-building game that runs in your browser. You designate land use
and the city decides what gets built: zone the land, lay roads, rail and motorways, keep everyone
powered, watered, safe and happy, and keep the budget in the black.

**Play it at https://city-builder.adrianeyre.co.uk** · [About the game](https://city-builder.adrianeyre.co.uk/about/)

![A Planned city in its seventh summer: a centre of glass towers among landmarks and services, blocks of flats, houses, factories by a lake, a motorway, railways and an airport, with the top bar, tool menu and view options round the map](docs/images/screenshots/overview.webp)

## Features

- **A city that grows itself.** Paint residential, commercial and industrial zones at low or high
  density; Buildings appear where there is demand, road access, power and water, and rise through
  three levels with land value.
- **Power and water networks** with capacity: 14 power plants from a diesel generator to a fusion
  reactor, 9 ways to supply water, power lines, and underground water pipes and power cables.
- **Services and venues**: 29 fire, police, health and education buildings with range and capacity,
  and 37 leisure venues that unlock as the city grows, ten of them attractions to play in.
- **57 parks and landmarks** that raise land value and happiness.
- **Explore your city in 3D**: drop the Explorer pin anywhere on the map and walk the streets you
  built at street level. Drive any parked car, bus, bike or fire engine (blue lights and siren
  included), take a train along your railway, fly an airliner, the light aircraft or a helicopter
  over the rooftops, and ride the observation wheel and the funfair. The attraction venues add
  tanks to drive and fire, a rocket and balloons to fly, monster trucks, quads, dodgems, jet skis,
  biplanes, a zip wire and a miniature railway. Everything you built is there,
  from the same 3D models as the map; [more below](#explore-in-3d).
- **Streets full of people**: pedestrians walk the pavements on the map and in Explore, each one
  dressed differently, more of them where the shops and flats are.
- **Transport**: roads with pavements and street lights, traffic lights, roundabouts, zebra, pelican,
  puffin, toucan and pegasus crossings, central reservations, speed cameras and camera vans, rail with
  stations and level crossings, motorways and junctions, bus stops,
  an airport, ten types of bridge, tunnels through rock faces, and traffic that finds other routes
  when roads fill up.
- **Read the city**: heatmaps of land value, pollution, noise, crime, fire risk, happiness and
  traffic, a query tool that explains every value, and advisors that name the biggest problems.
- **Money**: property tax, upkeep, a budget with next month's projection, and bankruptcy if you
  stay in debt.
- **Land and seasons**: stepped hills you can raise and lower, a map that rotates in quarter turns,
  and seasons that change the grass and trees.
- **Disasters**: fires, floods, power outages and an optional chaos monster, each with a way to
  recover.
- **Standard, Sandbox and scenarios**, browser saves with autosave, `.citybuilder` file export, and
  shareable map links.
- **Create City**: a whole working city laid out for you from the seed (roads, railways, a
  motorway, tunnels, every zone, power, water, services and a random choice of parks and
  landmarks), ready to grow.
- **Accessible and adjustable**: every key can be rebound, colour-blind-safe heatmaps, light and
  dark modes with six themes, interface sizes and reduced motion.
- **Over 400 original 3D models**, made in Blender: see them all in the
  [3D model catalogue](docs/3d-models/README.md).

## Screenshots

|                                                                                                                                                                                                                                                                                                                                                                                                   |                                                                                                                                                                                                                                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![The Leisure venues menu open beside the tool rail, listing the bowling alley, cinema, lido, ice rink, art gallery, theatre, football stadium, museum and funfair, each with a 3D picture, its cost and upkeep, beside a city centre of glass towers, a hospital, a lido and a circus tent](docs/images/screenshots/tool-menu.webp) **Tool menus** with a 3D picture of everything you can build | ![The tile details for a hospital with a rooftop helipad: capacity use, range, upkeep, land value, happiness, crime, pollution and noise, and a Why list breaking each value down](docs/images/screenshots/query-panel.webp) **Query tool**: what every tile is, and why                             |
| ![The land value heatmap over the whole city, yellow round the towers and landmarks in the centre and purple towards the industry and the edges, with its legend](docs/images/screenshots/land-value-heatmap.webp) **Heatmaps** for land value, pollution, noise, crime, fire risk, happiness and traffic                                                                                         | ![The Budget tab of the City menu: funds, next month's balance, the tax rate slider and a table of last month's and next month's tax income against services, leisure venues, transport, roads and utilities](docs/images/screenshots/budget.webp) **Budget** with taxes and next month's projection |
| ![The Advisors tab of the City menu naming the city's biggest problems, most urgent first: traffic in the centre, air pollution from industry and noise, each with a Show me button](docs/images/screenshots/advisors.webp) **Advisors** name the city's biggest problems                                                                                                                         | ![The City overview: population, jobs and zoned tiles, the tax rate and season buttons, the land the city needs, how much of each zone is built on, and power and water use](docs/images/screenshots/city-overview.webp) **City overview**: the city at a glance                                     |
| ![The airport with its terminal, control tower, hangar and runway in a block of grass, among tower blocks, hospitals with helipads and the city's grid of roads](docs/images/screenshots/transport.webp) **Transport**: roads, rail, motorways and the airport                                                                                                                                    | ![The underground view: the power cables under the city in yellow over the darkened map](docs/images/screenshots/underground.webp) **Underground view** for pipes, cables and tunnels                                                                                                                |
| ![The same city centre in winter, after clicking the season: snow over the open ground and bare trees round the glass towers](docs/images/screenshots/winter.webp) **Seasons**: click the season to see the city in winter                                                                                                                                                                        | ![The city centre in dark mode, with the top bar, tool menu and view options in dark colours](docs/images/screenshots/dark-mode.webp) **Dark mode** and six themes                                                                                                                                   |

## Explore in 3D

![The Explorer, seen from behind in a blue bomber jacket and knitted scarf with a takeaway coffee, walking down a city street in 3D between brick offices and houses, a parked car on the left, with glass towers, a monument and people on the pavements at the junction ahead](docs/images/screenshots/explore-street.webp)

Drag the **Explorer pin** onto the map and you are standing in your own city at street level, in
full 3D: every Building, road, railway, Bridge, tree and hill you built, from the same models as
the map. The city pauses while you explore, and nothing you do there changes it.

- **Walk and run** the pavements among people who each dress differently, and through Tunnels,
  parks, the Velodrome and the Amphitheatre ruins.
- **Drive** any parked car, van, bus, bike, kart, tractor or fire engine, or anything in the
  traffic; police cars, ambulances and fire engines have blue lights and British sirens, and every
  vehicle has a horn. At the attractions drive any of eight tanks (the turret follows your view and
  `H` fires), monster trucks, quads, dirt bikes, dodgems, jet skis and speedboats, and the
  racecourse's motorhomes and horse van. Speed cameras flash you above 30 mph.
- **Drive a train** from any Station along your railway, choosing the branch at the points, while
  level crossing barriers come down for you.
- **Fly** an airliner or the light aircraft from the Airport, or a helicopter from an Air ambulance
  base, the Airport or the rooftop helipad of a Police headquarters or Hospital; or the rocket from
  the Rocket pad, a hot-air balloon from the Balloon field or a biplane from the Aerodrome.
- **Ride** the Observation wheel, the Funfair's roller coaster, drop tower, carousel and
  helter-skelter, the Miniature railway, the Zip wire and the Water park's slides.
- **See the city live**: traffic that keeps left and stops at lights and crossings, smoke from the
  chimneys, and any fire, flood or monster under way.
- **Dress your Explorer**: twelve Figures, any skin and hair colour, 22 hairstyles, faces, outfits,
  accessories and 26 things to carry.
- Keyboard and mouse, **gamepad** or **touch**, with footsteps, engines and city sounds made in the
  browser. The full guide is in [How to play](docs/how-to-play.md#explore-walk-drive-ride-and-fly-through-your-city-in-3d)
  and every key is in [Controls](docs/controls.md#explore-3d).

|                                                                                                                                                                                                                                                                                                                                                                             |                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ![Sitting in a police car in the police station's car park in 3D, its blue lights on, with more police cars and a police motorbike beside it, the railway beyond the fence and the speedometer with its Lights and Siren buttons at bottom left](docs/images/screenshots/explore-police-car.webp) **Drive** anything, with blue lights and sirens on the emergency services | ![Flying the light aircraft 77 metres over the city in 3D at 90 km/h, seen from behind: schools, a lake, blocks of flats, an ambulance station and red-roofed houses below, with the speed, altitude and throttle at bottom left and the flying keys in the corner](docs/images/screenshots/explore-plane.webp) **Fly** a plane or a helicopter over the city                                                                                |
| ![The police helicopter lifting off the helipad on the roof of the Police headquarters in 3D, the air ambulance on the next roof, with tower blocks, trees, a castle and busy roads all round](docs/images/screenshots/explore-rooftop.webp) **Rooftop helipads** on the Police headquarters and the Hospital                                                               | ![Riding the observation wheel in 3D near the top of its turn, a blue and teal capsule hanging from the white spokes, with the fire station, offices, a factory, a stadium and the sea spread out below](docs/images/screenshots/explore-wheel.webp) **Ride** the observation wheel and the funfair                                                                                                                                          |
| ![Driving a two-car train past a station in 3D at 20 km/h, people waiting under the platform canopy, a road with a van and parked cars in front and tower blocks among the trees behind; the panel at bottom left shows the speed and the next points](docs/images/screenshots/explore-train.webp) **Drive a train** along your railway                                     | ![The Explorer walking down a street in 3D towards a burning block of flats: flames up its side and a column of dark smoke above it, shops on the right and a pedestrian on the pavement](docs/images/screenshots/explore-fire.webp) **Disasters** in 3D: fires, floods and the monster                                                                                                                                                      |
| ![Explore on a phone held sideways: a city street with glass offices and parked police cars, a thumbstick at bottom left, a Drag to look hint and round 3rd, Run and Get in buttons at bottom right](docs/images/screenshots/explore-touch.webp) **Touch controls** on phones and tablets                                                                                   | ![The Explorer panel open on its In hand tab beside the street: a preview of Amara in a blue bomber jacket and knitted scarf holding a takeaway coffee, and the choices of what to carry, from a smartphone and umbrella to a balloon and tennis racket, with tabs for Figure, Hair, Face, Top, Bottom, Shoes, Headwear, Accessories and In hand](docs/images/screenshots/explorer-panel.webp) **Dress your Explorer** in the Explorer panel |

## Quick start

You need [Node.js](https://nodejs.org/) 26.13.1 or newer and [pnpm](https://pnpm.io/) 12.23.0.

```sh
git clone https://github.com/adrianeyre/city-builder.git city-builder
cd city-builder
pnpm install
pnpm dev
```

Then open **http://localhost:5184** and choose **Start a new city**.

Step-by-step setup for **macOS, Windows and Linux** (installing Node and pnpm, line endings on
Windows, troubleshooting) is in [Getting started](docs/getting-started.md).

## Documentation

| Guide                                      | What is in it                                                                                                                                                                                     |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Getting started](docs/getting-started.md) | Install and run locally on macOS, Windows or Linux; URL options; production build; browser tests; troubleshooting                                                                                 |
| [How to play](docs/how-to-play.md)         | Zones and growth, power and water, the underground, services, parks, heatmaps, money, transport, land, Explore in 3D (walking, driving, trains, flying and rides), disasters, saving and settings |
| [Controls](docs/controls.md)               | Every key and mouse action, and Explore's keyboard, gamepad and touch controls                                                                                                                    |
| [3D models](docs/3d-models/README.md)      | Every 3D model in the game, one page per category, as the map and Explore draw it, with a description, cost and effects                                                                           |
| [Development](docs/development.md)         | Tech stack, architecture, project layout, scripts, tests, the art pipeline and data files                                                                                                         |
| [Deployment](docs/deployment.md)           | CI, pull request previews and GitHub Pages hosting                                                                                                                                                |
| [All documentation](docs/README.md)        | The index, including the PRD, decision records, art bible, asset licences and performance budget                                                                                                  |

## Built with

TypeScript, [PixiJS](https://pixijs.com/) for WebGL rendering, [Svelte](https://svelte.dev/) for
the interface, a deterministic simulation in a Web Worker, [Vite](https://vite.dev/),
[Vitest](https://vitest.dev/) and [Playwright](https://playwright.dev/). The art is modelled in code
and rendered in [Blender](https://www.blender.org/).

## Licence

Code is [MIT](LICENSE). The sprites are original work dedicated to the public domain under CC0 1.0;
every asset and its licence is listed in [docs/ASSETS.md](docs/ASSETS.md).
