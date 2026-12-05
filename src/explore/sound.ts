/**
 * Sound in Explore (#116): what to play, chosen here without Web Audio so the choices are
 * unit-tested; `src/audio/engine.ts` makes the sound. Footsteps follow the surface underfoot and
 * land on each heel strike of the walk cycle; the vehicle's engine follows its speed through the
 * gears; and the ambience (birdsong, the city's hum, traffic) follows how built-up and busy the
 * area round the Explorer is, rather than the whole city's population as on the map.
 */
import type { AmbienceMix } from '../audio/select';
import { BuildingKind, Density, Terrain } from '../sim/world';
import type { City3D } from './city';
import { vehicleKind } from './driving';
import { METRES_PER_TILE } from './units';

const M = METRES_PER_TILE;

/** What a footstep sounds like. */
export type FootSurface = 'road' | 'grass' | 'water' | 'hard';

/** Building kinds that are open, paved ground underfoot (a footstep there is `hard`). */
const PAVED: ReadonlySet<number> = new Set([BuildingKind.Plaza, BuildingKind.Rubble]);
/** Building kinds that are grass underfoot. */
const GREEN: ReadonlySet<number> = new Set([
  BuildingKind.SmallPark,
  BuildingKind.LargePark,
  BuildingKind.PicnicArea,
  BuildingKind.WildflowerMeadow,
]);

/**
 * The surface under the Explorer's feet at (x, z) metres. `on` is the walker's own surface kind:
 * wading in water (or a flood) splashes, a Bridge deck and a Tunnel's floor are hard, and on the
 * ground a road, rail or Motorway tile is `road`, a plaza is `hard` and anything else is grass.
 */
export function footSurface(
  city: Pick<City3D, 'width' | 'height'> & {
    readonly tiles: Pick<
      City3D['tiles'],
      'road' | 'rail' | 'motorway' | 'junction' | 'building' | 'terrain' | 'flood'
    >;
  },
  on: 'ground' | 'water' | 'deck' | 'tunnel',
  x: number,
  z: number,
): FootSurface {
  if (on === 'water') return 'water';
  if (on === 'deck' || on === 'tunnel') return 'hard';
  const tx = Math.floor(x / M);
  const ty = Math.floor(z / M);
  if (tx < 0 || ty < 0 || tx >= city.width || ty >= city.height) return 'grass';
  const t = city.tiles;
  const i = ty * city.width + tx;
  if (t.flood[i] === 1 || t.terrain[i] === Terrain.Water) return 'water';
  if (t.road[i] || t.rail[i] || t.motorway[i] || t.junction[i]) return 'road';
  const kind = t.building[i]!;
  if (PAVED.has(kind)) return 'hard';
  if (GREEN.has(kind)) return 'grass';
  // Beside a Building is its path and yard: hard.
  if (kind !== BuildingKind.None) return 'hard';
  return 'grass';
}

/**
 * How many heel strikes fall between two walk-cycle phases (0 to 1, one cycle is two steps: the
 * left heel at 0, the right at 0.5). The phase only moves forward, wrapping at 1.
 */
export function heelStrikes(before: number, after: number): number {
  const a = before;
  const b = after < before ? after + 1 : after;
  let n = 0;
  for (const strike of [0.5, 1, 1.5]) if (a < strike && b >= strike) n += 1;
  return n;
}

/** How loud a step is: soft walking, firmer running. */
export function stepLoudness(speed: number): number {
  return Math.min(1, 0.45 + speed * 0.11);
}

/** The local mix's reach: tiles either side of the Explorer's that count. */
export const AMBIENCE_RADIUS = 4;

/** The Layers the local ambience reads. */
export type AmbienceTiles = Pick<
  City3D['tiles'],
  'width' | 'height' | 'building' | 'level' | 'density' | 'traffic' | 'terrain' | 'road'
>;

/**
 * The ambient mix round the Explorer at tile (tx, ty): `hum` grows with how built up the nearby
 * tiles are (taller and denser Buildings count more), `traffic` with the traffic on nearby roads
 * plus the vehicles moving close by (`vehiclesNear`), and `birds` with the green (trees, parks,
 * open grass) round about. `alarm` carries the city-wide alarm while a disaster strikes.
 */
export function localAmbience(
  tiles: AmbienceTiles,
  tx: number,
  ty: number,
  vehiclesNear: number,
  alarm: number,
): AmbienceMix {
  const r = AMBIENCE_RADIUS;
  let built = 0;
  let green = 0;
  let traffic = 0;
  let roads = 0;
  let count = 0;
  for (let dy = -r; dy <= r; dy++)
    for (let dx = -r; dx <= r; dx++) {
      const x = tx + dx;
      const y = ty + dy;
      if (x < 0 || y < 0 || x >= tiles.width || y >= tiles.height) continue;
      // Nearer tiles count more.
      const w = 1 / (1 + Math.hypot(dx, dy) * 0.35);
      const i = y * tiles.width + x;
      count += w;
      const kind = tiles.building[i]!;
      if (kind !== BuildingKind.None && !GREEN.has(kind)) {
        const level = tiles.level[i] || 1;
        const dense = tiles.density[i] === Density.High ? 1.4 : 1;
        built += w * Math.min(1, 0.45 + 0.2 * level) * dense;
      } else if (
        GREEN.has(kind) ||
        tiles.terrain[i] === Terrain.Trees ||
        (kind === BuildingKind.None && !tiles.road[i] && tiles.terrain[i] !== Terrain.Water)
      )
        green += w;
      if (tiles.road[i]) {
        roads += w;
        traffic += w * Math.min(1, (tiles.traffic[i] ?? 0) / 160);
      }
    }
  if (count === 0) return { birds: 0, hum: 0, traffic: 0, alarm };
  const builtShare = Math.min(1, built / count);
  const greenShare = green / count;
  const roadTraffic = roads > 0 ? traffic / roads : 0;
  const busy = Math.min(1, roadTraffic * 0.7 + Math.min(1, vehiclesNear / 6) * 0.6);
  return {
    birds: Math.min(1, 0.15 + greenShare * 1.1) * (1 - 0.6 * builtShare),
    hum: Math.min(1, builtShare * 1.25),
    traffic: busy,
    alarm,
  };
}

/** The kind of engine heard. */
/** Road and rail engines, and aircraft: a piston propeller, jet engines and a helicopter's rotor. */
export type EngineKind = 'car' | 'van' | 'bus' | 'motorbike' | 'train' | 'prop' | 'jet' | 'rotor';

/** What the engine voice plays: how fast it turns (0 idle to 1 the red line) and how hard. */
export interface EngineNote {
  readonly kind: EngineKind;
  readonly rpm: number;
  /** 0 coasting to 1 full throttle. */
  readonly load: number;
  /** Road speed (m/s), for the tyres and the wind. */
  readonly speed: number;
}

/** Top speed (m/s) of each gear, for each engine; a train has one long gear. */
const GEARS: Readonly<Record<EngineKind, readonly number[]>> = {
  car: [5, 10, 16, 23, 31, 40],
  van: [4.5, 9, 14, 20, 28, 36],
  bus: [4, 8, 13, 19, 25],
  motorbike: [6, 12, 19, 27, 35, 44],
  train: [45],
  prop: [70],
  jet: [100],
  rotor: [50],
};

/**
 * The engine kind of a vehicle model (fleet ids such as `car-hatch-red`, `bus`, `train`), or null
 * for one with no engine to hear (a bicycle, the electric golf buggy).
 */
export function engineKind(model: string): EngineKind | null {
  if (model === 'train' || model.startsWith('train')) return 'train';
  if (model.startsWith('heli-')) return 'rotor';
  if (model.startsWith('airliner-')) return 'jet';
  if (model.startsWith('aircraft-')) return 'prop';
  // The rocket roars as a jet does; a balloon only hisses when its burner fires (no engine).
  if (model.startsWith('rocket-')) return 'jet';
  if (model.startsWith('balloon-')) return null;
  switch (vehicleKind(model)) {
    case 'bicycle':
    case 'buggy':
    case 'boat':
    case 'dodgem':
      return null;
    case 'motorbike':
    case 'kart':
    case 'quad':
    case 'jetski':
      return 'motorbike';
    case 'van':
    case 'tractor':
      return 'van';
    case 'bus':
    case 'truck':
    case 'tank':
    case 'monster':
      return 'bus';
    default:
      return 'car';
  }
}

/**
 * The engine note at a road speed: the gear that speed falls in, and how far through it the
 * revs are (an automatic gearbox, so the note climbs, drops at each change, and climbs again).
 * Reversing uses first gear.
 */
export function engineNote(
  kind: EngineKind,
  speed: number,
  throttle: number,
  brake: number,
): EngineNote {
  const v = Math.abs(speed);
  const gears = GEARS[kind];
  let low = 0;
  let rpm = 1;
  for (const top of gears) {
    if (v <= top) {
      rpm = (v - low) / (top - low);
      break;
    }
    low = top;
  }
  // The revs never fall below idle, and drop most of the way back in each new gear.
  const idle = 0.12;
  const turning = idle + (1 - idle) * (low === 0 ? rpm : 0.32 + 0.68 * rpm);
  const load = Math.max(0, Math.min(1, throttle - brake * 0.5));
  return { kind, rpm: Math.min(1, turning + load * 0.06), load, speed: v };
}
