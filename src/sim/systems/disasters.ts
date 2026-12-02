/**
 * Disasters (PRD §4.2, §5.8; glossary: Disaster): fire, flood, power outage and the optional chaos
 * monster. Each one has a warning, an impact and a recovery phase. A seeded scheduler starts
 * random ones at Month boundaries (when the player allows them), Scenarios schedule their own,
 * and the disasters menu starts any of them on purpose. Every roll uses the seeded PRNG, derived
 * from the Tick, so the same seed and Commands always give the same disasters.
 *
 * - Fire: starts in a Building chosen by fire risk and spreads to neighbouring Buildings and trees
 *   each day. Fire Coverage slows it and puts it out. A Building that burns out becomes rubble.
 * - Flood: water rises over connected land at or below the flood level, a ring a day, within a
 *   radius of where it starts. Flood walls hold it back. Flooded Buildings lose power and water;
 *   when the water recedes some of them are wrecked.
 * - Power outage: a power plant fails and supplies nothing until it is repaired (at the end of the
 *   impact, or at once for a fee).
 * - Chaos monster: walks from one edge of the map to the opposite one, wrecking what it treads on.
 *
 * When a disaster's recovery ends, the city clears the rubble. Rubble keeps its tiles' Zone, so the
 * city grows back.
 */
import {
  DISASTER_IDS,
  DISASTER_TYPES,
  FIRE,
  FLOOD,
  MONSTER,
  type DisasterTypeId,
} from '../../data/disasters';
import { clearStrandedControls } from '../trafficControl';
import { scenarioById } from '../../data/scenarios';
import { isPowerPlantKind } from '../placeables';
import { createRng, deriveSeed, type Rng } from '../rng';
import { regionOf, regionPhrase } from '../regions';
import {
  BuildingKind,
  inBounds,
  lotTiles,
  NEIGHBOURS,
  Terrain,
  tileIndex,
  type ActiveDisaster,
  type DisasterPhase,
  type World,
} from '../world';
import { bridgeTiles, deckNetworkAt, NETWORK_LAYER } from '../networks';

export type StartableDisaster = DisasterTypeId;

/** Salts for the disaster random streams. */
const SALT = { schedule: 0x64697361, start: 0x73746172, tick: 0x7469636b } as const;

/** Something that happened to a disaster this Tick, for a notification. */
export interface DisasterEvent {
  readonly disaster: ActiveDisaster;
  /** The phase it entered, or `ended` when its recovery is over, or `cancelled`. */
  readonly phase: DisasterPhase | 'ended' | 'cancelled';
  readonly message: string;
  readonly severity: 'info' | 'warning' | 'danger';
}

function rngFor(world: World, salt: number, extra: number): Rng {
  return createRng(deriveSeed(deriveSeed(deriveSeed(world.seed, salt), world.tick), extra));
}

function placeName(world: World, x: number, y: number): string {
  return regionPhrase(regionOf(world, x, y));
}

/** True when tile `i` holds a Building that can burn or be wrecked (not rubble). */
function isBuilding(world: World, i: number): boolean {
  const kind = world.building[i]!;
  return kind !== BuildingKind.None && kind !== BuildingKind.Rubble;
}

/** Every Building's Lot origin, in index order. */
function buildingOrigins(world: World): number[] {
  const out: number[] = [];
  for (let i = 0; i < world.lot.length; i++)
    if (world.lot[i] === i + 1 && isBuilding(world, i)) out.push(i);
  return out;
}

/** Picks where a new disaster of this type happens, or null when it has nowhere to happen. */
function pickSite(
  world: World,
  type: DisasterTypeId,
  rng: Rng,
): { x: number; y: number; tx: number; ty: number } | null {
  const { width, height } = world;
  const at = (i: number): { x: number; y: number; tx: number; ty: number } => {
    const x = i % width;
    const y = (i - x) / width;
    return { x, y, tx: x, ty: y };
  };
  switch (type) {
    case 'fire': {
      // Weighted by fire risk: the riskier the Building, the likelier it catches.
      const origins = buildingOrigins(world).filter(
        (o) => world.building[o] !== BuildingKind.FireStation,
      );
      if (origins.length === 0) return null;
      let total = 0;
      for (const o of origins) total += world.fireRisk[o]! + 1;
      let roll = rng.nextInt(total);
      for (const o of origins) {
        roll -= world.fireRisk[o]! + 1;
        if (roll < 0) return at(o);
      }
      return at(origins[origins.length - 1]!);
    }
    case 'flood': {
      // A low shore tile: land at or below the flood level, next to water. Prefer one with
      // Buildings nearby, so the flood matters.
      const shore: number[] = [];
      const near: number[] = [];
      for (let i = 0; i < world.terrain.length; i++) {
        if (world.terrain[i] === Terrain.Water || world.elevation[i]! > FLOOD.level) continue;
        const x = i % width;
        const y = (i - x) / width;
        const wet = NEIGHBOURS.some(
          (n) =>
            inBounds(world, x + n.x, y + n.y) &&
            world.terrain[tileIndex(world, x + n.x, y + n.y)] === Terrain.Water,
        );
        if (!wet) continue;
        shore.push(i);
        let buildings = false;
        for (let dy = -6; dy <= 6 && !buildings; dy++)
          for (let dx = -6; dx <= 6 && !buildings; dx++)
            if (
              inBounds(world, x + dx, y + dy) &&
              isBuilding(world, tileIndex(world, x + dx, y + dy))
            )
              buildings = true;
        if (buildings) near.push(i);
      }
      const pool = near.length > 0 ? near : shore;
      if (pool.length === 0) return null;
      return at(pool[rng.nextInt(pool.length)]!);
    }
    case 'outage': {
      const plants = buildingOrigins(world).filter(
        (o) => isPowerPlantKind(world.building[o]!) && world.outage[o] === 0,
      );
      if (plants.length === 0) return null;
      return at(plants[rng.nextInt(plants.length)]!);
    }
    case 'monster': {
      // From a point on one edge to a point on the opposite edge.
      const side = rng.nextInt(4);
      const a = rng.nextInt(side % 2 === 0 ? width : height);
      const b = rng.nextInt(side % 2 === 0 ? width : height);
      switch (side) {
        case 0:
          return { x: a, y: 0, tx: b, ty: height - 1 };
        case 1:
          return { x: width - 1, y: a, tx: 0, ty: b };
        case 2:
          return { x: a, y: height - 1, tx: b, ty: 0 };
        default:
          return { x: 0, y: a, tx: width - 1, ty: b };
      }
    }
  }
}

/**
 * Starts a disaster of this type in its warning phase. Returns it, or null when it has nowhere to
 * happen (no Buildings to burn, no low shore, no power plant) or one of its type is under way.
 */
export function startDisaster(world: World, type: DisasterTypeId): ActiveDisaster | null {
  if (world.disasters.some((d) => d.type === type)) return null;
  const rng = rngFor(world, SALT.start, world.nextDisasterId);
  const site = pickSite(world, type, rng);
  if (!site) return null;
  const disaster: ActiveDisaster = {
    id: world.nextDisasterId,
    type,
    phase: 'warning',
    ticksLeft: DISASTER_TYPES[type].warningTicks,
    ...site,
  };
  world.nextDisasterId += 1;
  world.disasters.push(disaster);
  return disaster;
}

/**
 * At a Month boundary: starts the Scenario's scheduled disasters for this Month, then rolls for a
 * random one of each type (when random disasters are on and the city is big enough). Returns the
 * disasters started.
 */
export function scheduleDisasters(
  world: World,
  monthIndex: number,
  population: number,
): ActiveDisaster[] {
  const started: ActiveDisaster[] = [];
  const scenario = world.scenario ? scenarioById(world.scenario.id) : null;
  if (scenario && world.scenario?.status === 'active') {
    for (const scheduled of scenario.disasters) {
      if (scheduled.month !== monthIndex) continue;
      const d = startDisaster(world, scheduled.type);
      if (d) started.push(d);
    }
  }
  if (!world.options.disasters) return started;
  const rng = rngFor(world, SALT.schedule, monthIndex);
  for (const id of DISASTER_IDS) {
    // Always draw, so one type's roll never depends on another's.
    const roll = rng.nextInt(1000);
    if (id === 'monster' && !world.options.monster) continue;
    const type = DISASTER_TYPES[id];
    if (population < type.minPopulation || roll >= type.chancePerMille) continue;
    const d = startDisaster(world, id);
    if (d) started.push(d);
  }
  return started;
}

/** The message for a disaster entering a phase. */
function phaseMessage(world: World, d: ActiveDisaster, phase: DisasterEvent['phase']): string {
  const where = placeName(world, d.x, d.y);
  switch (d.type) {
    case 'fire':
      if (phase === 'warning')
        return `Fire risk is extreme in ${where}: a fire may break out. Check the fire station cover there.`;
      if (phase === 'impact')
        return `Fire! A building is burning in ${where}. Fire stations nearby will fight it; bulldozing a firebreak stops it spreading.`;
      if (phase === 'recovery')
        return `The fire in ${where} is out. Bulldoze the rubble to rebuild sooner, or the city will clear it.`;
      if (phase === 'cancelled') return `The fire risk in ${where} has passed.`;
      return `The rubble from the fire in ${where} has been cleared.`;
    case 'flood':
      if (phase === 'warning')
        return `Flood warning: the water is rising in ${where}. Flood walls hold it back; low land floods first.`;
      if (phase === 'impact')
        return `Flood! Low land in ${where} is under water. Flooded buildings have no power or water, and flooded roads are closed.`;
      if (phase === 'recovery')
        return `The flood in ${where} has gone down. Some buildings were wrecked: clear the rubble to rebuild.`;
      return `The city has recovered from the flood in ${where}.`;
    case 'outage':
      if (phase === 'warning')
        return `A power plant in ${where} is overheating and may fail. A second plant keeps the lights on.`;
      if (phase === 'impact')
        return `Power outage: the plant in ${where} has failed. Repair it now from the query panel, or wait for the engineers.`;
      if (phase === 'recovery') return `The power plant in ${where} is working again.`;
      if (phase === 'cancelled') return 'The overheating power plant has cooled down.';
      return 'The power network has recovered from the outage.';
    case 'monster':
      if (phase === 'warning')
        return `Something huge is stirring beyond ${where} of the map. Keep the fire stations ready.`;
      if (phase === 'impact')
        return `A chaos monster is crossing the city from ${where}, wrecking whatever it treads on!`;
      if (phase === 'recovery')
        return 'The chaos monster has left the map. Clear the rubble to rebuild.';
      return 'The city has recovered from the chaos monster.';
  }
}

function severityFor(phase: DisasterEvent['phase']): DisasterEvent['severity'] {
  if (phase === 'impact') return 'danger';
  if (phase === 'warning') return 'warning';
  return 'info';
}

/** Turns the whole Building on a Lot into rubble: one 1x1 rubble Lot per tile, Zones kept. */
export function wreckLot(world: World, origin: number, changed: Set<number>): void {
  const tiles = lotTiles(world, origin);
  for (const i of tiles) {
    changed.add(i);
    world.building[i] = BuildingKind.Rubble;
    world.lot[i] = i + 1;
    world.lotSize[i] = 1;
    world.lotDepth[i] = 1;
    world.decay[i] = 0;
    world.level[i] = 0;
    world.powered[i] = 0;
    world.watered[i] = 0;
    world.serviceLoad[i] = 0;
    world.fire[i] = 0;
    world.outage[i] = 0;
    world.busRiders[i] = 0;
  }
}

/** Clears every rubble tile on the map, leaving its Zone. */
export function clearRubble(world: World, changed: Set<number>): void {
  for (let i = 0; i < world.building.length; i++) {
    if (world.building[i] !== BuildingKind.Rubble) continue;
    world.building[i] = BuildingKind.None;
    world.lot[i] = 0;
    world.lotSize[i] = 0;
    world.lotDepth[i] = 0;
    changed.add(i);
  }
}

/** Sets every tile of the Building on tile `i` alight. */
function ignite(world: World, i: number, changed: Set<number>): void {
  if (isBuilding(world, i)) {
    for (const t of lotTiles(world, world.lot[i]! - 1)) {
      if (world.fire[t] !== 0) continue;
      world.fire[t] = FIRE.burnTicks;
      changed.add(t);
    }
  } else if (world.terrain[i] === Terrain.Trees && world.fire[i] === 0) {
    world.fire[i] = FIRE.burnTicks;
    changed.add(i);
  }
}

/** Puts out the fire on tile `i` (and on the rest of its Building). */
function extinguish(world: World, i: number, changed: Set<number>): void {
  const tiles = isBuilding(world, i) ? lotTiles(world, world.lot[i]! - 1) : [i];
  for (const t of tiles) {
    if (world.fire[t] === 0) continue;
    world.fire[t] = 0;
    changed.add(t);
  }
}

/** One day of fire: put out, spread and burn out. Returns how many tiles are still burning. */
export function burnFire(world: World, rng: Rng, changed: Set<number>): number {
  const burning: number[] = [];
  for (let i = 0; i < world.fire.length; i++) if (world.fire[i]! > 0) burning.push(i);
  const { width } = world;
  for (const i of burning) {
    if (world.fire[i] === 0) continue; // put out with its Building this day
    const cover = world.fireCover[i]!;
    const putOut = rng.nextInt(100);
    if (
      world.flood[i] === 1 ||
      putOut < Math.floor((FIRE.extinguishPercentAtFullCover * cover) / 100)
    ) {
      extinguish(world, i, changed);
      continue;
    }
    const x = i % width;
    const y = (i - x) / width;
    const spread = Math.floor(
      (FIRE.spreadPercent * (10000 - cover * FIRE.coverSpreadReductionPercent)) / 10000,
    );
    for (const n of NEIGHBOURS) {
      const roll = rng.nextInt(100);
      if (!inBounds(world, x + n.x, y + n.y)) continue;
      const j = tileIndex(world, x + n.x, y + n.y);
      if (world.fire[j] !== 0 || world.flood[j] === 1) continue;
      const fuel = isBuilding(world, j) || world.terrain[j] === Terrain.Trees;
      if (fuel && roll < spread) ignite(world, j, changed);
    }
  }
  // Burn down: a tile whose fire runs out is burnt out (its Building becomes rubble).
  let still = 0;
  for (const i of burning) {
    const left = world.fire[i]!;
    if (left === 0) continue;
    world.fire[i] = left - 1;
    changed.add(i);
    if (left - 1 > 0) {
      still += 1;
      continue;
    }
    if (isBuilding(world, i)) wreckLot(world, world.lot[i]! - 1, changed);
    else if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
  }
  return still;
}

/** Spreads a flood one ring from water and flooded land. Returns how many tiles it newly covered. */
export function riseFlood(world: World, d: ActiveDisaster, changed: Set<number>): number {
  const { width, height } = world;
  const r2 = FLOOD.radius * FLOOD.radius;
  const next: number[] = [];
  const y0 = Math.max(0, d.y - FLOOD.radius);
  const y1 = Math.min(height - 1, d.y + FLOOD.radius);
  const x0 = Math.max(0, d.x - FLOOD.radius);
  const x1 = Math.min(width - 1, d.x + FLOOD.radius);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * width + x;
      const dx = x - d.x;
      const dy = y - d.y;
      if (dx * dx + dy * dy > r2) continue;
      if (world.flood[i] === 1 || world.terrain[i] === Terrain.Water) continue;
      if (world.floodWall[i] === 1 || world.elevation[i]! > FLOOD.level) continue;
      const wet = NEIGHBOURS.some((n) => {
        const nx = x + n.x;
        const ny = y + n.y;
        if (!inBounds(world, nx, ny)) return false;
        const j = ny * width + nx;
        return world.terrain[j] === Terrain.Water || world.flood[j] === 1;
      });
      if (wet) next.push(i);
    }
  }
  for (const i of next) {
    world.flood[i] = 1;
    world.fire[i] = 0;
    changed.add(i);
  }
  return next.length;
}

/** The flood goes down: some flooded Buildings are wrecked, and the water clears. */
function recedeFlood(world: World, rng: Rng, changed: Set<number>): void {
  const flooded = new Set<number>();
  for (let i = 0; i < world.flood.length; i++)
    if (world.flood[i] === 1 && isBuilding(world, i)) flooded.add(world.lot[i]! - 1);
  for (const origin of [...flooded].sort((a, b) => a - b)) {
    const roll = rng.nextInt(100);
    if (roll < FLOOD.destroyPercent) wreckLot(world, origin, changed);
  }
  for (let i = 0; i < world.flood.length; i++) {
    if (world.flood[i] === 0) continue;
    world.flood[i] = 0;
    changed.add(i);
  }
}

function setOutage(world: World, d: ActiveDisaster, value: 0 | 1, changed: Set<number>): boolean {
  const i = tileIndex(world, d.x, d.y);
  if (!isPowerPlantKind(world.building[i]!) || world.lot[i] !== i + 1) return false;
  for (const t of lotTiles(world, i)) {
    if (world.outage[t] === value) continue;
    world.outage[t] = value;
    changed.add(t);
  }
  return true;
}

/** The chaos monster wrecks everything within its reach of tile (x, y). */
function trample(world: World, x: number, y: number, changed: Set<number>): void {
  const r = MONSTER.halfWidth;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (!inBounds(world, x + dx, y + dy)) continue;
      const i = tileIndex(world, x + dx, y + dy);
      if (isBuilding(world, i)) {
        wreckLot(world, world.lot[i]! - 1, changed);
        continue;
      }
      if (world.bridge[i] !== 0) {
        const deck = deckNetworkAt(world, i);
        for (const t of bridgeTiles(world, i)) {
          if (deck) world[NETWORK_LAYER[deck]][t] = 0;
          world.bridge[t] = 0;
          changed.add(t);
        }
      }
      const wrecked =
        world.road[i] === 1 ||
        world.rail[i] === 1 ||
        world.motorway[i] === 1 ||
        world.powerLine[i] === 1 ||
        world.floodWall[i] === 1 ||
        world.terrain[i] === Terrain.Trees;
      if (!wrecked) continue;
      world.road[i] = 0;
      world.rail[i] = 0;
      world.motorway[i] = 0;
      world.junction[i] = 0;
      world.tunnelPortal[i] = 0;
      world.trafficControl[i] = 0;
      world.powerLine[i] = 0;
      world.floodWall[i] = 0;
      if (world.terrain[i] === Terrain.Trees) world.terrain[i] = Terrain.Grass;
      changed.add(i);
    }
  }
  // Traffic lights or a roundabout left without three roads meeting go with the road.
  clearStrandedControls(world, [...changed], (i) => changed.add(i));
}

/**
 * Moves the monster one tile towards its destination, along whichever axis has further to go
 * (x on a tie), so it walks a near-straight staircase. Returns false once it has arrived.
 */
function stepMonster(world: World, d: ActiveDisaster, changed: Set<number>): boolean {
  const dx = d.tx - d.x;
  const dy = d.ty - d.y;
  if (dx === 0 && dy === 0) return false;
  if (Math.abs(dx) >= Math.abs(dy)) d.x += Math.sign(dx);
  else d.y += Math.sign(dy);
  trample(world, d.x, d.y, changed);
  return true;
}

/** Enters the impact phase. Returns false when the disaster has nothing left to hit. */
function beginImpact(world: World, d: ActiveDisaster, changed: Set<number>): boolean {
  switch (d.type) {
    case 'fire': {
      const i = tileIndex(world, d.x, d.y);
      if (!isBuilding(world, i)) return false;
      ignite(world, i, changed);
      return true;
    }
    case 'flood':
      riseFlood(world, d, changed);
      return true;
    case 'outage':
      return setOutage(world, d, 1, changed);
    case 'monster':
      trample(world, d.x, d.y, changed);
      return true;
  }
}

/** One Tick of the disaster's impact. Returns false when the impact is over early. */
function impactTick(world: World, d: ActiveDisaster, rng: Rng, changed: Set<number>): boolean {
  switch (d.type) {
    case 'fire':
      return burnFire(world, rng, changed) > 0;
    case 'flood':
      riseFlood(world, d, changed);
      return true;
    case 'outage':
      return true;
    case 'monster':
      if (d.ticksLeft % MONSTER.ticksPerStep !== 0) return true;
      return stepMonster(world, d, changed);
  }
}

/** Ends the impact phase (the fire is out, the water goes down, the plant is repaired). */
function endImpact(world: World, d: ActiveDisaster, rng: Rng, changed: Set<number>): void {
  switch (d.type) {
    case 'fire':
      for (let i = 0; i < world.fire.length; i++)
        if (world.fire[i] !== 0) {
          world.fire[i] = 0;
          changed.add(i);
        }
      break;
    case 'flood':
      recedeFlood(world, rng, changed);
      break;
    case 'outage':
      setOutage(world, d, 0, changed);
      break;
    case 'monster':
      break;
  }
}

/**
 * Runs one Tick of every disaster under way: its phase's behaviour, then the move to the next
 * phase when the current one ends. Returns what happened, for notifications.
 */
export function updateDisasters(world: World, changed: Set<number>): DisasterEvent[] {
  if (world.disasters.length === 0) return [];
  const events: DisasterEvent[] = [];
  const announce = (d: ActiveDisaster, phase: DisasterEvent['phase']): void => {
    events.push({
      disaster: { ...d },
      phase,
      message: phaseMessage(world, d, phase),
      severity: severityFor(phase),
    });
  };
  const rng = rngFor(world, SALT.tick, 0);
  const remaining: ActiveDisaster[] = [];
  for (const d of world.disasters) {
    const type = DISASTER_TYPES[d.type];
    let alive = true;
    if (d.phase === 'impact' && d.ticksLeft > 0 && !impactTick(world, d, rng, changed))
      d.ticksLeft = 0;
    else d.ticksLeft -= 1;
    if (d.ticksLeft <= 0) {
      if (d.phase === 'warning') {
        if (beginImpact(world, d, changed)) {
          d.phase = 'impact';
          d.ticksLeft = type.impactTicks;
        } else {
          announce(d, 'cancelled');
          alive = false;
        }
      } else if (d.phase === 'impact') {
        endImpact(world, d, rng, changed);
        d.phase = 'recovery';
        d.ticksLeft = type.recoveryTicks;
      } else {
        clearRubble(world, changed);
        announce(d, 'ended');
        alive = false;
      }
      if (alive) announce(d, d.phase);
    }
    if (alive) remaining.push(d);
  }
  world.disasters = remaining;
  return events;
}

/** Announces a disaster that has just started (its warning phase). */
export function warningEvent(world: World, d: ActiveDisaster): DisasterEvent {
  return {
    disaster: { ...d },
    phase: 'warning',
    message: phaseMessage(world, d, 'warning'),
    severity: 'warning',
  };
}
