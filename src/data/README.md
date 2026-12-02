# `src/data`

Data-driven content definitions with typed schemas (PRD §6.3): building types, zones, services
and disasters.

- [`services.ts`](services.ts): Service building types (footprint, range, capacity, cost, upkeep).
- [`leisure.ts`](leisure.ts): Leisure venues (footprint, unlock population, effects, cost, upkeep).
- [`transport.ts`](transport.ts): the road, rail and motorway networks (cost, upkeep, capacity),
  the 10 Bridge types (network, maximum span, cost, upkeep, landmark bonus), the Station, the
  Junction, the Airport, and the traffic controls: traffic lights, roundabouts and speed cameras
  (cost, upkeep, capacity bonus, noise reduction).
- [`validate.ts`](validate.ts): value checks, run at build time by `pnpm data:check` and in the
  unit tests.

Data files have no runtime imports, so the build-time check can load them directly with Node.
