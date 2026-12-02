/**
 * Trains in Explore (#113). A train waits at every Station; the player gets in with E and drives it
 * forward and back along the track. At points it takes the straight-on route unless the player has
 * picked the left or right branch; it slows to stop at a Station when the player lets it coast up
 * to one, stops at the end of the track, and never leaves the Rail network (it crosses level
 * crossings, rail Bridges and rail Tunnels). Pure.
 *
 * A train's position is its *head*: a distance along a chain of track pieces (`paths.ts`). Each
 * car hangs from two bogies at fixed distances behind the head, so the cars bend round curves.
 */
import { BuildingKind } from '../sim/world';
import type { City3D, Surface } from './city';
import type { TrainCar } from './manifest';
import { hash01 } from './parking';
import { across, makePiece, opposite, pointOn, turnOf, type Piece } from './paths';
import { METRES_PER_TILE } from './units';

export const TRAIN = {
  top: 90 / 3.6,
  reverseTop: 25 / 3.6,
  accel: 1.1,
  brake: 1.6,
  /** Gentle braking used to stop at a Station. */
  stationBrake: 1.0,
  coast: 0.15,
  /** Gap between cars (metres). */
  coupling: 1.2,
  /** Half the width of a car, for bumping into another train (metres). */
  halfWidth: 1.5,
  /** Room left to another train when stopping behind it (metres). */
  buffer: 1,
} as const;

/** Track tiles are on the surface (level 0) or in a rail tunnel (level 1). */
export type RailLevel = 0 | 1;

/** Whether a train can run from tile `i` across `side`, and at what level beyond. */
export function railLink(
  city: City3D,
  i: number,
  level: RailLevel,
  side: number,
): RailLevel | null {
  const t = city.tiles;
  const j = across(city.width, city.height, i, side);
  if (j < 0) return null;
  if (level === 1) {
    if (city.tunnels.get(i)?.network !== 'rail') return null;
    if (city.tunnels.get(j)?.network === 'rail') return 1;
    if (city.portalInto(j) === i && t.rail[j] === 1) return 0;
    return null;
  }
  if (t.rail[i] !== 1) return null;
  if (city.portalInto(i) === j && city.tunnels.get(j)?.network === 'rail') return 1;
  return t.rail[j] === 1 ? 0 : null;
}

/** A link in the chain: a piece and the level it is at. */
interface Link {
  readonly piece: Piece;
  readonly level: RailLevel;
}

export interface CarPose {
  readonly x: number;
  readonly z: number;
  readonly y: number;
  /** Heading yaw of the car (0 facing +z), from its rear bogie to its front one. */
  readonly yaw: number;
  readonly pitch: number;
}

export interface TrainInput {
  /** +1 forward, -1 back (the brake when moving forward), 0 to coast. */
  readonly drive: number;
  /** Which way to go at the next points: -1 left, 0 straight on, +1 right. */
  readonly branch: -1 | 0 | 1;
}

export class Train {
  readonly id: number;
  readonly model: string;
  readonly cars: readonly TrainCar[];
  /** The Station tile it waits at. */
  readonly station: number;
  private readonly city: City3D;
  /** Pieces from the back of the train to its front; the head is `s` along the last one. */
  private chain: Link[];
  private s: number;
  speed = 0;
  /** The branch the player has picked for the next points. */
  branch: -1 | 0 | 1 = 0;
  /** True when the head has run out of track ahead (or behind, reversing). */
  atEnd = false;

  constructor(
    city: City3D,
    id: number,
    model: string,
    cars: readonly TrainCar[],
    station: number,
    head: Link,
    s: number,
  ) {
    this.city = city;
    this.id = id;
    this.model = model;
    this.cars = cars;
    this.station = station;
    this.chain = [head];
    this.s = s;
    // Lay the chain back far enough for every car.
    this.extendBack(this.length + METRES_PER_TILE);
  }

  /** Whole length of the train, front of the first car to back of the last. */
  get length(): number {
    return (
      this.cars.reduce((sum, c) => sum + c.length, 0) + TRAIN.coupling * (this.cars.length - 1)
    );
  }

  /** The head's piece and distance along it. */
  get head(): { piece: Piece; s: number; level: RailLevel } {
    const link = this.chain[this.chain.length - 1]!;
    return { piece: link.piece, s: this.s, level: link.level };
  }

  /** The exits from a tile entered by `from`, at a level. */
  private exits(
    tile: number,
    from: number,
    level: RailLevel,
  ): { side: number; level: RailLevel }[] {
    const out: { side: number; level: RailLevel }[] = [];
    for (let side = 0; side < 4; side++) {
      if (side === from) continue;
      const next = railLink(this.city, tile, level, side);
      if (next !== null) out.push({ side, level: next });
    }
    return out;
  }

  /** Picks the route at points: the player's branch if there is one, else straight on. */
  private choose(from: number, exits: { side: number; level: RailLevel }[], branch: -1 | 0 | 1) {
    const by = (turn: number) => exits.find((e) => turnOf(from, e.side) === turn);
    return (branch !== 0 ? by(branch) : undefined) ?? by(0) ?? exits[0]!;
  }

  /** The piece after `link` going forward, or null at the end of the track. */
  private nextAhead(link: Link, branch: -1 | 0 | 1): Link | null {
    const { piece, level } = link;
    const nextLevel = railLink(this.city, piece.tile, level, piece.to);
    if (nextLevel === null) return null;
    const tile = across(this.city.width, this.city.height, piece.tile, piece.to);
    const from = opposite(piece.to);
    const exits = this.exits(tile, from, nextLevel);
    // The last tile of a line: the track ends at its far side, a buffer stop.
    const chosen = exits.length > 0 ? this.choose(from, exits, branch) : { side: opposite(from) };
    return { piece: makePiece(this.city.width, tile, from, chosen.side, 0), level: nextLevel };
  }

  /** The piece before `link` (the way the train came), straight on where it can be. */
  private nextBehind(link: Link): Link | null {
    const { piece, level } = link;
    const prevLevel = railLink(this.city, piece.tile, level, piece.from);
    if (prevLevel === null) return null;
    const tile = across(this.city.width, this.city.height, piece.tile, piece.from);
    const to = opposite(piece.from);
    const exits = this.exits(tile, to, prevLevel);
    const chosen = exits.length > 0 ? this.choose(to, exits, 0) : { side: opposite(to) };
    return { piece: makePiece(this.city.width, tile, chosen.side, to, 0), level: prevLevel };
  }

  /** Track laid behind the head now (metres). */
  laidBehind(): number {
    return this.behind();
  }

  private behind(): number {
    let d = this.s;
    for (let k = this.chain.length - 2; k >= 0; k--) d += this.chain[k]!.piece.length;
    return d;
  }

  private extendBack(need: number): boolean {
    while (this.behind() < need) {
      const prev = this.nextBehind(this.chain[0]!);
      if (!prev) return false;
      this.chain.unshift(prev);
    }
    return true;
  }

  /** Track available behind the head right now, up to `need` (for reversing to a buffer stop). */
  private trackBehind(need: number): number {
    this.extendBack(need);
    return this.behind();
  }

  /** The Station nearest ahead within `range` metres: the distance to its centre, or null. */
  stationAhead(range: number): number | null {
    let link = this.chain[this.chain.length - 1]!;
    let d = -this.s;
    for (let step = 0; step < 40 && d < range; step++) {
      const p = link.piece;
      if (
        link.level === 0 &&
        this.city.tiles.building[p.tile] === BuildingKind.Station &&
        d + p.length / 2 > 0.5
      )
        return d + p.length / 2;
      d += p.length;
      const next = this.nextAhead(link, this.branch);
      if (!next) return null;
      link = next;
    }
    return null;
  }

  /** Distance to the end of the track ahead, up to `range`. */
  trackAhead(range: number): number {
    let link = this.chain[this.chain.length - 1]!;
    let d = link.piece.length - this.s;
    for (let step = 0; step < 40 && d < range; step++) {
      const next = this.nextAhead(link, this.branch);
      if (!next) return d;
      link = next;
      d += link.piece.length;
    }
    return d;
  }

  /**
   * Points along the track every `every` metres, up to `range`, from the front of the train going
   * the way it travels: ahead of the head (`dir` 1) or behind the tail (`dir` -1), each with its
   * distance from that end. Going back it lays the track behind straight on, as reversing does.
   */
  private probe(
    dir: 1 | -1,
    range: number,
    every: number,
  ): { x: number; z: number; level: RailLevel; d: number }[] {
    const out: { x: number; z: number; level: RailLevel; d: number }[] = [];
    if (dir < 0) {
      this.extendBack(this.length + range);
      const room = this.behind() - this.length;
      for (let d = 0; d <= Math.min(range, room); d += every)
        out.push({ ...this.pointBehind(this.length + d), d });
      return out;
    }
    let link = this.chain[this.chain.length - 1]!;
    let at = this.s;
    let d = 0;
    for (let step = 0; step < 60 && d <= range; step++) {
      while (at <= link.piece.length && d <= range) {
        const p = pointOn(link.piece, at);
        out.push({ x: p.x, z: p.z, level: link.level, d });
        at += every;
        d += every;
      }
      at -= link.piece.length;
      const next = this.nextAhead(link, this.branch);
      if (!next) break;
      link = next;
    }
    return out;
  }

  /** Whether a point on the track at `level` is inside one of a train's cars. */
  private inside(poses: readonly CarPose[], other: Train, x: number, z: number, level: RailLevel) {
    const y = railHeight(this.city, x, z, level);
    return poses.some((p, k) => {
      if (Math.abs(p.y - y) > 2.5) return false;
      const fx = Math.sin(p.yaw);
      const fz = Math.cos(p.yaw);
      const dx = x - p.x;
      const dz = z - p.z;
      return (
        Math.abs(dx * fx + dz * fz) <= other.cars[k]!.length / 2 &&
        // Both cars' half widths: a car on the next track at points is in the way too.
        Math.abs(-dx * fz + dz * fx) <= TRAIN.halfWidth * 2
      );
    });
  }

  /**
   * Metres of clear track the way the train is going (`dir` 1 forward, -1 back) before it would
   * run into one of `others`, up to `range` (Infinity when the way is clear). A train it already
   * overlaps (two trains laid on top of each other at a Station) does not count, so it can always
   * drive out of the tangle.
   */
  clearance(dir: 1 | -1, others: readonly Train[], range: number): number {
    const head = this.pointBehind(0);
    const near = others.filter((o) => {
      if (o === this) return false;
      // Too far off to reach (heads further apart than both trains and the range).
      const theirs = o.pointBehind(0);
      if (Math.hypot(theirs.x - head.x, theirs.z - head.z) > range + this.length + o.length)
        return false;
      const poses = o.carPoses();
      // Already tangled together: ignore it.
      for (let d = 0; d <= this.length; d += 2) {
        const q = this.pointBehind(d);
        if (this.inside(poses, o, q.x, q.z, q.level)) return false;
      }
      return true;
    });
    if (near.length === 0) return Infinity;
    const poses = near.map((o) => ({ o, poses: o.carPoses() }));
    for (const pt of this.probe(dir, range, 0.5))
      for (const { o, poses: ps } of poses)
        if (this.inside(ps, o, pt.x, pt.z, pt.level)) return pt.d;
    return Infinity;
  }

  /**
   * Track tiles on the surface from `ahead` metres in front of the head to `behind` metres
   * behind the tail: what the train is on and about to reach (for the level crossings' barriers).
   */
  tilesAround(ahead: number, behind: number): Set<number> {
    const out = new Set<number>();
    let link = this.chain[this.chain.length - 1]!;
    if (link.level === 0) out.add(link.piece.tile);
    let d = link.piece.length - this.s;
    for (let step = 0; step < 60 && d < ahead; step++) {
      const next = this.nextAhead(link, this.branch);
      if (!next) break;
      link = next;
      if (link.level === 0) out.add(link.piece.tile);
      d += link.piece.length;
    }
    const need = this.length + behind;
    this.extendBack(need);
    let back = this.s;
    for (let k = this.chain.length - 1; k >= 0; k--) {
      const l = this.chain[k]!;
      if (l.level === 0) out.add(l.piece.tile);
      if (back >= need) break;
      if (k > 0) back += this.chain[k - 1]!.piece.length;
    }
    return out;
  }

  /** Drives the train for `dt` seconds, never into one of `others`. */
  step(input: TrainInput, dt: number, others: readonly Train[] = []): void {
    this.branch = input.branch;
    if (input.drive > 0) {
      if (this.speed < 0) this.speed = Math.min(0, this.speed + TRAIN.brake * dt);
      else this.speed = Math.min(TRAIN.top, this.speed + TRAIN.accel * dt);
    } else if (input.drive < 0) {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - TRAIN.brake * dt);
      else this.speed = Math.max(-TRAIN.reverseTop, this.speed - TRAIN.accel * 0.6 * dt);
    } else {
      // Coasting: roll on, and stop at the next Station if one is near enough.
      const station = this.speed > 0.2 ? this.stationAhead(400) : null;
      if (station !== null) {
        const want = Math.sqrt(2 * TRAIN.stationBrake * Math.max(station, 0));
        this.speed = Math.max(0, Math.min(this.speed - TRAIN.coast * dt, want));
        if (station < 0.6 && this.speed < 1) this.speed = 0;
      } else {
        this.speed -= Math.sign(this.speed) * Math.min(Math.abs(this.speed), TRAIN.coast * dt);
      }
    }
    // Never run past the end of the track: brake for it in time.
    if (this.speed > 0) {
      const room = this.trackAhead((this.speed * this.speed) / (2 * TRAIN.brake) + 20);
      this.speed = Math.min(this.speed, Math.sqrt(2 * TRAIN.brake * Math.max(room - 0.5, 0)));
    } else if (this.speed < 0) {
      const room = this.trackBehind(this.length + 60) - this.length;
      this.speed = Math.max(this.speed, -Math.sqrt(2 * TRAIN.brake * Math.max(room - 0.5, 0)));
    }
    // Never run into another train: stop short of it, as if at a red signal.
    if (others.length > 0 && Math.abs(input.drive) + Math.abs(this.speed) > 0) {
      const dir = this.speed > 0 || (this.speed === 0 && input.drive > 0) ? 1 : -1;
      const range = (this.speed * this.speed) / (2 * TRAIN.brake) + 20;
      const room = this.clearance(dir, others, range);
      if (room !== Infinity) {
        const most = Math.sqrt(2 * TRAIN.brake * Math.max(room - TRAIN.buffer, 0));
        this.speed = dir > 0 ? Math.min(this.speed, most) : Math.max(this.speed, -most);
      }
    }
    this.move(this.speed * dt);
  }

  /** Moves the head `d` metres along the track (negative is backwards). */
  move(d: number): void {
    this.atEnd = false;
    this.s += d;
    while (this.s > this.chain[this.chain.length - 1]!.piece.length) {
      const last = this.chain[this.chain.length - 1]!;
      const next = this.nextAhead(last, this.branch);
      if (!next) {
        this.s = last.piece.length;
        this.speed = Math.max(0, Math.min(this.speed, 0));
        this.atEnd = true;
        break;
      }
      this.s -= last.piece.length;
      this.chain.push(next);
    }
    while (this.s < 0) {
      if (this.chain.length === 1 && !this.extendBack(this.chain[0]!.piece.length + 1)) {
        this.s = 0;
        this.atEnd = true;
        break;
      }
      if (this.chain.length === 1) continue;
      this.chain.pop();
      this.s += this.chain[this.chain.length - 1]!.piece.length;
    }
    // Keep enough track behind for the cars (stopping at a buffer when there is none), and drop
    // what is far behind.
    if (!this.extendBack(this.length)) {
      const room = this.behind();
      if (room < this.length) {
        // Reversed onto the buffers: push the head back forward.
        this.s += this.length - room;
        this.speed = Math.max(this.speed, 0);
        this.atEnd = true;
      }
    }
    while (this.chain.length > 1 && this.behind() - this.chain[0]!.piece.length > this.length + 40)
      this.chain.shift();
  }

  /** The point `back` metres behind the head along the chain, and its level. */
  pointBehind(back: number): { x: number; z: number; level: RailLevel } {
    let k = this.chain.length - 1;
    let s = this.s - back;
    while (s < 0 && k > 0) {
      k -= 1;
      s += this.chain[k]!.piece.length;
    }
    const link = this.chain[k]!;
    const p = pointOn(link.piece, s);
    return { x: p.x, z: p.z, level: link.level };
  }

  /** Every car's pose, front first, with heights from the city's surfaces. */
  carPoses(): CarPose[] {
    const out: CarPose[] = [];
    let back = 0;
    for (const car of this.cars) {
      const centre = back + car.length / 2;
      const front = this.pointBehind(centre - car.bogies[0]);
      const rear = this.pointBehind(centre - car.bogies[1]);
      const fy = railHeight(this.city, front.x, front.z, front.level);
      const ry = railHeight(this.city, rear.x, rear.z, rear.level);
      const dx = front.x - rear.x;
      const dz = front.z - rear.z;
      const span = Math.hypot(dx, dz) || 1;
      // The car's centre is between its bogies, shifted to its own centre along its axis.
      const mid = (car.bogies[0] + car.bogies[1]) / 2;
      const ux = dx / span;
      const uz = dz / span;
      out.push({
        x: (front.x + rear.x) / 2 - ux * mid,
        z: (front.z + rear.z) / 2 - uz * mid,
        y: (fy + ry) / 2,
        yaw: Math.atan2(dx, dz),
        pitch: Math.atan2(fy - ry, span),
      });
      back += car.length + TRAIN.coupling;
    }
    return out;
  }
}

/** Height of the railhead at (x, z): the rail tunnel's floor, a rail deck, or the ground. */
export function railHeight(city: City3D, x: number, z: number, level: RailLevel): number {
  const all = city.surfaces(x, z);
  let s: Surface | undefined;
  if (level === 1) s = all.find((v) => v.kind === 'tunnel');
  else
    s =
      all.find((v) => v.kind === 'deck' && v.network === 'rail') ??
      all.find((v) => v.kind !== 'tunnel' && v.kind !== 'deck');
  return s?.y ?? 0;
}

/**
 * One train waiting at every Station, of the types the city's trains use, picked by the Station's
 * position so the same city always has the same trains. `carsFor` gives a model's cars.
 */
export function trainsAtStations(
  city: City3D,
  seed: number,
  models: readonly string[],
  carsFor: (model: string) => readonly TrainCar[],
): Train[] {
  const t = city.tiles;
  const out: Train[] = [];
  let id = 1;
  for (let i = 0; i < city.width * city.height; i++) {
    if (t.building[i] !== BuildingKind.Station || t.rail[i] !== 1) continue;
    const model = models[Math.floor(hash01(seed, i, 7) * models.length)]!;
    const cars = carsFor(model);
    if (cars.length === 0) continue;
    // Face the way with more track ahead, the platform under the front car.
    const sides = [0, 1, 2, 3].filter((s) => railLink(city, i, 0, s) !== null);
    const first = sides[0] ?? 2;
    const axisSides = [first, opposite(first)];
    let best: Train | null = null;
    let bestRoom = -1;
    for (const to of axisSides) {
      const from = opposite(to);
      const head = { piece: makePiece(city.width, i, from, to, 0), level: 0 as RailLevel };
      // Trim the cars to fit the track behind: a short line gets a short train.
      let use = cars;
      let train = new Train(city, id, model, use, i, head, head.piece.length / 2 + 4);
      while (use.length > 1 && train.laidBehind() < train.length) {
        use = use.slice(0, -1);
        train = new Train(city, id, model, use, i, head, head.piece.length / 2 + 4);
      }
      const room = train.trackAhead(200);
      if (train.laidBehind() >= train.length - 1 && room > bestRoom) {
        best = train;
        bestRoom = room;
      }
    }
    if (best) {
      out.push(best);
      id += 1;
    }
  }
  return out;
}
