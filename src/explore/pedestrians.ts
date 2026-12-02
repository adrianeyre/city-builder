/**
 * Pedestrians: people walking the pavements round the Explorer, each dressed at random
 * (`pedestrianLook.ts`). Decoration only, like the ambient traffic: the sim stays paused and
 * nothing here issues a Command.
 *
 * They walk the pavements of roads on the ground (never motorways, Bridge decks or Tunnels), on
 * either side and either way, following the same tile pieces as traffic (`paths.ts`) kept
 * `PEDESTRIANS.pavement` metres to the left of the way they walk (negative: the right-hand
 * pavement). Turning towards their own side takes them round the pavement's corner; turning away,
 * walking on across a side road's mouth or turning round at a dead end crosses the road: they wait
 * at the kerb while traffic is near, and while crossing they are hazards that traffic brakes for.
 * On the pavement they step out towards the verge round anything in their way (vehicles parked
 * half up on the kerb, posts, the Explorer), keep to their left of people coming the other way,
 * follow slower walkers, and stop when there is no way past. There are more of them where the
 * lots beside the road are busier (shops above all), none on empty roads, and never more than the
 * quality tier's budget. Pure: no Three.js.
 */
import type { City3D, Surface } from './city';
import { hash01 } from './parking';
import { across, makePiece, opposite, pointOn, sideNormal, turnOf, type Piece } from './paths';
import { METRES_PER_TILE } from './units';
import { BuildingKind, Density, Zone } from '../sim/world';

export const PEDESTRIANS = {
  /** Most pedestrians at once on each quality tier, best first. */
  budgets: [24, 24, 14, 8] as readonly number[],
  /** Distance of the pavement's middle from the road's centre line (it runs 3.12 to 5.46 m). */
  pavement: 4.3,
  /** Each person keeps this far either side of the pavement's middle. */
  jitter: 0.5,
  /** Walking speeds (metres a second). */
  minPace: 1.25,
  maxPace: 1.5,
  accel: 2,
  /** They appear between these distances from the camera, and go beyond `despawn`. */
  spawnMin: 25,
  spawnMax: 80,
  despawn: 100,
  /** Half-angle of the camera's view cone, which later arrivals keep out of when they can. */
  viewCone: Math.PI / 3,
  /** Furthest they step out towards the verge, and in towards the kerb, from their line. */
  outMax: 1.4,
  inMax: 0.35,
  /** How fast they step sideways (metres a second). */
  sidestep: 1.1,
  /**
   * How far ahead they look for something in the way (time to step out round it), how far ahead
   * it stops them, and how wide they are.
   */
  lookAhead: 2.2,
  stopAhead: 0.6,
  radius: 0.3,
  /** Traffic this close to a crossing keeps them at the kerb, for at most `maxWait` seconds. */
  crossingClear: 14,
  maxWait: 8,
  /** Each lot's share of a road tile's busyness, per kind. */
  busy: { residential: 1, commercial: 2.6, industrial: 0.3, civic: 1.6 },
  /** Busyness that calls for one pedestrian. */
  perPedestrian: 6,
} as const;

export interface Pedestrian {
  readonly id: number;
  /** The seed its look is drawn from. */
  readonly seed: number;
  /** Its own walking pace (metres a second). */
  readonly pace: number;
  piece: Piece;
  s: number;
  /** Sideways step from its line, positive out towards the verge. */
  step: number;
  /** Where its sideways step is heading. */
  stepTarget: number;
  speed: number;
  x: number;
  y: number;
  z: number;
  /** Heading yaw (0 facing +z). */
  yaw: number;
  /** Metres walked in the last update (for the walk cycle). */
  moved: number;
  /** On a piece that crosses the road. */
  crossing: boolean;
  /** Seconds spent waiting at the kerb for the current crossing, or -1 once under way. */
  waited: number;
  /** Seconds it has been stuck with no way past. */
  stuck: number;
}

/** Where the camera is and which way it looks (unit forward on the ground). */
export interface ViewPoint {
  readonly x: number;
  readonly z: number;
  readonly fx: number;
  readonly fz: number;
}

/** What pedestrians walk in: the surfaces to stand on, and what is in their way. */
export interface PedestrianWorld {
  surfaceAt(x: number, z: number, y: number, climb: number): Surface | null;
  /** Something solid within `r` of (x, z) at height `y` (not other pedestrians). */
  blocked(x: number, z: number, y: number, r: number): boolean;
}

/** Something moving to keep clear of at a crossing: a traffic vehicle. */
export interface Mover {
  readonly x: number;
  readonly z: number;
}

const M = METRES_PER_TILE;

/** Building kinds that bring a fair number of people out (services, venues, parks, stations). */
function lotBusyness(city: City3D, i: number): number {
  const t = city.tiles;
  const b = t.building[i]!;
  if (b === BuildingKind.None || b === BuildingKind.Rubble) return 0;
  const high = t.density[i] === Density.High ? 1.8 : 1;
  const level = Math.max(1, t.level[i]!);
  const B = PEDESTRIANS.busy;
  if (b === Zone.Residential) return B.residential * high * (0.7 + 0.3 * level);
  if (b === Zone.Commercial) return B.commercial * high * (0.7 + 0.3 * level);
  if (b === Zone.Industrial) return B.industrial;
  if (b === BuildingKind.PowerPlant || b === BuildingKind.WaterPump) return 0.2;
  return B.civic;
}

/** Whether a tile is road on the ground that pedestrians walk beside. */
export function walkable(city: City3D, i: number): boolean {
  const t = city.tiles;
  return t.road[i] === 1 && t.motorway[i] !== 1 && city.groundNetwork(i) === 'road';
}

/** Whether pedestrians can walk on from road tile `i` across `side`. */
export function walkLink(city: City3D, i: number, side: number): boolean {
  const j = across(city.width, city.height, i, side);
  return j >= 0 && walkable(city, i) && walkable(city, j);
}

/** The side a direction (unit, along the grid) points out of a tile through. */
function sideOf(x: number, z: number): number {
  for (let s = 0; s < 4; s++) {
    const n = sideNormal(s);
    if (Math.round(n.x) === Math.round(x) && Math.round(n.z) === Math.round(z)) return s;
  }
  return 0;
}

/**
 * Whether walking a piece crosses the road: turning round, turning away from one's own pavement,
 * or going straight on past a road that joins on one's own side.
 */
export function crosses(city: City3D, piece: Piece): boolean {
  if (piece.from === piece.to) return true;
  const turn = turnOf(piece.from, piece.to);
  // Positive offsets walk the left-hand pavement: a left turn (-1) keeps to it.
  if (turn !== 0) return turn < 0 !== piece.offset > 0;
  const h = sideNormal(piece.to);
  // Left of the way travelled is (dz, -dx); the pavement is on that side for positive offsets.
  const sign = piece.offset > 0 ? 1 : -1;
  const side = sideOf(h.z * sign, -h.x * sign);
  return walkLink(city, piece.tile, side);
}

/** Busyness of a road tile: the lots on its four sides. */
export function tileBusyness(city: City3D, i: number): number {
  let sum = 0;
  for (let side = 0; side < 4; side++) {
    const j = across(city.width, city.height, i, side);
    if (j >= 0) sum += lotBusyness(city, j);
  }
  return sum;
}

export class Pedestrians {
  readonly people: Pedestrian[] = [];
  /** Most at once (set from the quality tier). */
  budget: number = PEDESTRIANS.budgets[0]!;
  private nextId = 1;
  private spawnTick = 0;
  private filled = false;
  private readonly city: City3D;
  private readonly seed: number;
  private readonly busyness: Float32Array;

  constructor(city: City3D, seed: number) {
    this.city = city;
    this.seed = seed;
    this.busyness = new Float32Array(city.width * city.height);
    for (let i = 0; i < this.busyness.length; i++)
      if (walkable(city, i)) this.busyness[i] = tileBusyness(city, i);
  }

  /** Road tiles within the spawn distance of (x, z) and their busyness. */
  private nearby(x: number, z: number): { tiles: number[]; busy: number } {
    const r = Math.ceil(PEDESTRIANS.spawnMax / M);
    const tx = Math.floor(x / M);
    const ty = Math.floor(z / M);
    const tiles: number[] = [];
    let busy = 0;
    for (let y = Math.max(0, ty - r); y <= Math.min(this.city.height - 1, ty + r); y++)
      for (let xx = Math.max(0, tx - r); xx <= Math.min(this.city.width - 1, tx + r); xx++) {
        const i = y * this.city.width + xx;
        const b = this.busyness[i]!;
        if (b <= 0) continue;
        if (Math.hypot((xx + 0.5) * M - x, (y + 0.5) * M - z) > PEDESTRIANS.spawnMax + M / 2)
          continue;
        tiles.push(i);
        busy += b;
      }
    return { tiles, busy };
  }

  /** How many pedestrians the streets round (x, z) call for. */
  target(x: number, z: number): number {
    const { busy } = this.nearby(x, z);
    return Math.min(this.budget, Math.round(busy / PEDESTRIANS.perPedestrian));
  }

  /** The pieces pedestrians can go on to from tile `i`, entered by `from`. */
  exits(i: number, from: number): number[] {
    const out: number[] = [];
    for (let side = 0; side < 4; side++)
      if (side !== from && walkLink(this.city, i, side)) out.push(side);
    return out;
  }

  /** The ground's height under a pavement point, stepping onto the kerb from `y`. */
  private heightAt(world: PedestrianWorld, x: number, z: number, y: number): number {
    const s = world.surfaceAt(x, z, y + 0.05, 0.45);
    return s && s.kind !== 'tunnel' ? s.y : y;
  }

  /** The ground surface (not a deck or tunnel) at (x, z), lifted onto any kerb. */
  private groundAt(world: PedestrianWorld, x: number, z: number): number {
    const ground = this.city.surfaces(x, z).find((s) => s.kind === 'ground' || s.kind === 'water');
    const y = ground?.y ?? this.city.groundHeight(x, z);
    return this.heightAt(world, x, z, y);
  }

  private nextPiece(p: Pedestrian, r: number): Piece {
    const city = this.city;
    const exit = p.piece.to;
    const n = across(city.width, city.height, p.piece.tile, exit);
    const offset = p.piece.offset;
    if (n < 0 || !walkLink(city, p.piece.tile, exit)) {
      // Off the network (a turn-round piece ends where it began): back the way it came.
      return makePiece(city.width, p.piece.tile, exit, exit, offset);
    }
    const from = opposite(exit);
    const exits = this.exits(n, from);
    if (exits.length === 0) return makePiece(city.width, n, from, from, offset);
    let total = 0;
    const weights = exits.map((side) => {
      const turn = turnOf(from, side);
      // Straight on mostly; round the corner on one's own side more than across the road.
      const own = turn !== 0 && turn < 0 === offset > 0;
      const w =
        (turn === 0 ? 3 : own ? 1.6 : 0.8) *
        (1 + this.busyness[across(city.width, city.height, n, side)]! / 8);
      total += w;
      return w;
    });
    let pick = r * total;
    let chosen = exits[0]!;
    for (let k = 0; k < exits.length; k++) {
      pick -= weights[k]!;
      if (pick < 0) {
        chosen = exits[k]!;
        break;
      }
    }
    return makePiece(city.width, n, from, chosen, offset);
  }

  /** Where a pedestrian stands at `s` along its piece, stepped `step` out from its line. */
  private placeAt(
    piece: Piece,
    s: number,
    step: number,
  ): { x: number; z: number; dx: number; dz: number } {
    const p = pointOn(piece, s);
    // Past the piece's end, straight on along its last heading (for looking ahead).
    const over = Math.max(0, s - piece.length);
    // Out (towards the verge) is the side of the pavement: left of travel for positive offsets.
    const sign = piece.offset > 0 ? 1 : -1;
    return {
      x: p.x + p.dx * over + p.dz * sign * step,
      z: p.z + p.dz * over - p.dx * sign * step,
      dx: p.dx,
      dz: p.dz,
    };
  }

  /** Puts a new pedestrian on a busy pavement in range of the camera. */
  private spawn(view: ViewPoint, world: PedestrianWorld, anywhere: boolean): void {
    const city = this.city;
    const id = this.nextId++;
    const { tiles } = this.nearby(view.x, view.z);
    const near = anywhere ? 4 : PEDESTRIANS.spawnMin;
    const cos = Math.cos(PEDESTRIANS.viewCone);
    const inRange: number[] = [];
    const hidden: number[] = [];
    for (const i of tiles) {
      const cx = ((i % city.width) + 0.5) * M - view.x;
      const cz = (Math.floor(i / city.width) + 0.5) * M - view.z;
      const d = Math.hypot(cx, cz);
      if (d < near || d > PEDESTRIANS.spawnMax) continue;
      inRange.push(i);
      if ((cx * view.fx + cz * view.fz) / d < cos) hidden.push(i);
    }
    const pool = !anywhere && hidden.length > 0 ? hidden : inRange;
    if (pool.length === 0) return;
    let total = 0;
    for (const i of pool) total += this.busyness[i]!;
    let pick = hash01(this.seed, id, 11) * total;
    let tile = pool[0]!;
    for (const i of pool) {
      pick -= this.busyness[i]!;
      if (pick < 0) {
        tile = i;
        break;
      }
    }
    const sides = [0, 1, 2, 3].filter((s) => walkLink(city, tile, s));
    if (sides.length === 0) return;
    const from = sides[Math.floor(hash01(this.seed, id, 12) * sides.length)]!;
    const exits = this.exits(tile, from);
    const to =
      exits.length > 0 ? exits[Math.floor(hash01(this.seed, id, 13) * exits.length)]! : from;
    const sign = hash01(this.seed, id, 14) < 0.5 ? 1 : -1;
    const offset =
      sign * (PEDESTRIANS.pavement + (hash01(this.seed, id, 15) * 2 - 1) * PEDESTRIANS.jitter);
    const piece = makePiece(city.width, tile, from, to, offset);
    const crossing = crosses(city, piece);
    // Along a pavement piece anywhere; a crossing starts at the kerb.
    const s = crossing ? 0 : hash01(this.seed, id, 16) * piece.length;
    const at = this.placeAt(piece, s, 0);
    const y = this.groundAt(world, at.x, at.z);
    if (world.blocked(at.x, at.z, y, PEDESTRIANS.radius + 0.2)) return;
    for (const o of this.people) if (Math.hypot(o.x - at.x, o.z - at.z) < 1.2) return;
    const pace =
      PEDESTRIANS.minPace + hash01(this.seed, id, 17) * (PEDESTRIANS.maxPace - PEDESTRIANS.minPace);
    this.people.push({
      id,
      seed: Math.floor(hash01(this.seed, id, 18) * 0xffffffff),
      pace,
      piece,
      s,
      step: 0,
      stepTarget: 0,
      speed: anywhere ? pace : 0,
      x: at.x,
      y,
      z: at.z,
      yaw: Math.atan2(at.dx, at.dz),
      moved: 0,
      crossing,
      waited: crossing ? 0 : -1,
      stuck: 0,
    });
  }

  /** Whether another pedestrian is in the way of `p` at (x, z); slower ones ahead are followed. */
  private others(
    p: Pedestrian,
    x: number,
    z: number,
    fx: number,
    fz: number,
  ): {
    blocked: boolean;
    follow: number;
    oncoming: boolean;
  } {
    let blocked = false;
    let follow = Infinity;
    let oncoming = false;
    for (const o of this.people) {
      if (o === p) continue;
      const dx = o.x - p.x;
      const dz = o.z - p.z;
      const ahead = dx * fx + dz * fz;
      if (ahead <= 0 || ahead > 4) continue;
      const side = Math.abs(dx * fz - dz * fx);
      if (side > 0.7) continue;
      const same = Math.sin(o.yaw) * fx + Math.cos(o.yaw) * fz;
      if (same < -0.3) oncoming = true;
      else if (ahead < 1.6) follow = Math.min(follow, o.speed * Math.max(0, (ahead - 0.8) / 0.8));
      if (Math.hypot(o.x - x, o.z - z) < PEDESTRIANS.radius * 2 + 0.1) blocked = true;
    }
    return { blocked, follow, oncoming };
  }

  /**
   * Advances everyone by `dt` seconds round the camera: spawns towards the target (the first
   * time, all at once and anywhere in range), removes anyone too far off, and walks the rest.
   * `traffic` is what they wait for before crossing.
   */
  update(dt: number, view: ViewPoint, world: PedestrianWorld, traffic: readonly Mover[]): void {
    const city = this.city;
    for (let k = this.people.length - 1; k >= 0; k--) {
      const p = this.people[k]!;
      if (Math.hypot(p.x - view.x, p.z - view.z) > PEDESTRIANS.despawn) this.people.splice(k, 1);
    }
    const target = this.target(view.x, view.z);
    if (!this.filled) {
      this.filled = true;
      for (let n = 0; n < target * 3 && this.people.length < target; n++)
        this.spawn(view, world, true);
    }
    this.spawnTick -= dt;
    if (this.spawnTick <= 0) {
      this.spawnTick = 0.35;
      if (this.people.length < target) this.spawn(view, world, false);
    }
    for (const p of this.people) {
      p.moved = 0;
      // At the kerb before a crossing: wait while traffic is close, up to `maxWait`.
      if (p.crossing && p.waited >= 0) {
        const mid = pointOn(p.piece, p.piece.length / 2);
        const busy = traffic.some(
          (v) => Math.hypot(v.x - mid.x, v.z - mid.z) < PEDESTRIANS.crossingClear,
        );
        if (busy && p.waited < PEDESTRIANS.maxWait) {
          p.waited += dt;
          p.speed = 0;
          continue;
        }
        p.waited = -1;
      }
      const here = this.placeAt(p.piece, p.s, p.step);
      const fx = here.dx;
      const fz = here.dz;
      const others = this.others(p, here.x, here.z, fx, fz);
      // Sideways: off the line only on the pavement; give way to the left of people coming.
      const sign = p.piece.offset > 0 ? 1 : -1;
      if (p.crossing) p.stepTarget = 0;
      else {
        // Clear all the way from beside them to `lookAhead` in front, on into the next tile.
        const look = (step: number): boolean => {
          for (let d = 0; d <= PEDESTRIANS.lookAhead + 0.01; d += 0.55) {
            const a = this.placeAt(p.piece, p.s + d, step);
            if (world.blocked(a.x, a.z, p.y, PEDESTRIANS.radius)) return true;
          }
          return false;
        };
        const keepLeft = others.oncoming ? 0.45 * sign : 0;
        const want = keepLeft;
        if (!look(p.stepTarget) && Math.abs(p.stepTarget - want) < 0.05) {
          // Free on its line.
        } else {
          const options = [want, 0.5, 0.9, 1.4, -PEDESTRIANS.inMax].map((o) =>
            Math.min(PEDESTRIANS.outMax, Math.max(-PEDESTRIANS.inMax, o)),
          );
          options.sort((a, b) => Math.abs(a - want) - Math.abs(b - want));
          const free = options.find((o) => !look(o));
          if (free !== undefined) p.stepTarget = free;
        }
      }
      const ds = PEDESTRIANS.sidestep * dt;
      p.step += Math.max(-ds, Math.min(ds, p.stepTarget - p.step));
      // Forward: as fast as its pace, slower behind someone, stopped when there is no way on.
      const want = Math.min(p.pace, others.follow);
      const ahead = this.placeAt(p.piece, p.s + PEDESTRIANS.stopAhead, p.step);
      // Something right in front stops them at once, as people do.
      if (others.blocked || world.blocked(ahead.x, ahead.z, p.y, PEDESTRIANS.radius)) p.speed = 0;
      else if (p.speed < want) p.speed = Math.min(want, p.speed + PEDESTRIANS.accel * dt);
      else p.speed = Math.max(want, p.speed - PEDESTRIANS.accel * 2 * dt);
      p.stuck = p.speed < 0.05 ? p.stuck + dt : 0;
      if (p.stuck > 5) {
        // Hemmed in: turn round and go back the way it came, on the same pavement.
        p.piece = makePiece(city.width, p.piece.tile, p.piece.to, p.piece.from, -p.piece.offset);
        p.s = Math.max(0, p.piece.length - p.s);
        // Out is still towards the same verge: the step keeps its sign.
        p.stepTarget = 0;
        p.stuck = 0;
        p.crossing = crosses(city, p.piece);
        p.waited = -1;
      }
      p.s += p.speed * dt;
      p.moved = p.speed * dt;
      while (p.s >= p.piece.length) {
        const r = hash01(this.seed, p.id, Math.floor(p.x * 7 + p.z * 3));
        p.s -= p.piece.length;
        p.piece = this.nextPiece(p, r);
        p.crossing = crosses(city, p.piece);
        p.waited = p.crossing ? 0 : -1;
        if (p.crossing) {
          // Stop at the kerb; the next update decides whether to go.
          p.s = 0;
          break;
        }
      }
      const at = this.placeAt(p.piece, p.s, p.step);
      p.x = at.x;
      p.z = at.z;
      const target = this.heightAt(world, at.x, at.z, p.y);
      p.y += (target - p.y) * Math.min(1, dt * 14);
      if (p.moved > 0) p.yaw = Math.atan2(at.dx, at.dz);
    }
  }

  /** People out in the road, which traffic must brake for. */
  crossingHazards(): { x: number; z: number; r: number }[] {
    return this.people
      .filter((p) => p.crossing && p.waited < 0)
      .map((p) => ({ x: p.x, z: p.z, r: 0.35 }));
  }

  /** Sets the budget (a new quality tier); those furthest from (x, z) go when over it. */
  setBudget(budget: number, at: { x: number; z: number }): void {
    this.budget = budget;
    if (this.people.length <= budget) return;
    const far = [...this.people].sort(
      (a, b) => Math.hypot(b.x - at.x, b.z - at.z) - Math.hypot(a.x - at.x, a.z - at.z),
    );
    for (const p of far.slice(0, this.people.length - budget)) this.remove(p.id);
  }

  /** Takes a pedestrian out (its look could not be loaded). */
  remove(id: number): void {
    const k = this.people.findIndex((p) => p.id === id);
    if (k >= 0) this.people.splice(k, 1);
  }
}
