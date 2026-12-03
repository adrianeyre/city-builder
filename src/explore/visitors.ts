/**
 * Visitors: the people at the city's Buildings in Explore, where the art modelled them standing or
 * sitting (`bakedPeople.ts`): queuing outside the Nightclub, chatting in the park, watching the
 * cricket, playing in the bandstand. Each stands (or sits) where the art put them and lives there:
 *
 * - A queue (three or more standing in a line) moves up: every so often the one at the front goes
 *   in, everyone steps up a place, and someone new joins at the back.
 * - People standing together chat: one talks with their hands while the others listen, nod and
 *   laugh, and the talker changes.
 * - Someone on their own looks round, checks their phone, and now and then strolls a few steps
 *   and back.
 * - Each Building has a mood that changes what they do: they dance at the Nightclub, cheer and
 *   clap at a match, play at the bandstand, stretch at the outdoor gym.
 * - They notice the Explorer: they look round at them when they come close, wave now and then,
 *   wait rather than walk into them, and chat back when spoken to (`talkTo`).
 *
 * Decoration only, like Pedestrians: nothing here reaches the simulation. Pure (no Three.js), so it
 * is unit-tested; `scene/visitors.ts` draws the nearest of them.
 */
import type { Pose } from './gait';
import { STANDING } from './gait';
import type { BakedPerson } from './bakedPeople';
import { hash01 } from './parking';
import type { Placement } from './placements';

/** What the Building is for, which colours what its visitors do. */
export type Mood = 'calm' | 'party' | 'sport' | 'music' | 'audience' | 'exercise';

/** What a visitor is doing now. */
export type Act =
  | 'still'
  | 'look'
  | 'phone'
  | 'talk'
  | 'listen'
  | 'laugh'
  | 'wave'
  | 'dance'
  | 'clap'
  | 'cheer'
  | 'stretch'
  | 'play'
  | 'walk'
  | 'inside';

/** Which mood each Building family has (by its frame's family name). */
const MOODS: Readonly<Record<string, Mood>> = {
  nightclub: 'party',
  casino: 'party',
  circus: 'party',
  arcade: 'party',
  bandstand: 'music',
  conservatoire: 'music',
  operahouse: 'audience',
  amphitheatre: 'audience',
  cricket: 'sport',
  racecourse: 'sport',
  velodrome: 'sport',
  gokart: 'sport',
  tennis: 'sport',
  basketball: 'sport',
  bmx: 'sport',
  sportscentre: 'sport',
  bowlinggreen: 'sport',
  minigolf: 'sport',
  climbing: 'sport',
  outdoorgym: 'exercise',
  firetraining: 'exercise',
  policecollege: 'exercise',
};

/** A Building's mood from its frame (`buildings/nightclub_l1_2x2_a`). */
export function moodOf(frame: string): Mood {
  const family = /^buildings\/([a-z]+)_/.exec(frame)?.[1] ?? '';
  return MOODS[family] ?? 'calm';
}

/** How each visitor stands among the others. */
export type Role = 'queue' | 'group' | 'solo' | 'seated';

export interface Visitor {
  readonly id: number;
  /** The Building they are at (its tile) and its mood. */
  readonly tile: number;
  readonly mood: Mood;
  readonly role: Role;
  /** Where the art put them (world metres) and which way they faced. */
  readonly home: { readonly x: number; readonly y: number; readonly z: number };
  readonly homeYaw: number;
  readonly scale: number;
  /** Sitting: the seat's height (world y); null standing. */
  readonly seat: number | null;
  /** Seeds their look and their habits. */
  readonly seed: number;
  /** Their group or queue (index into `VisitorLife.groups`), or -1. */
  readonly group: number;
  /** Where they are now, which way they face, and how fast they are walking. */
  x: number;
  y: number;
  z: number;
  yaw: number;
  speed: number;
  /** Metres walked in the last step (for the walk cycle). */
  moved: number;
  act: Act;
  /** Seconds into the act, and how long it lasts. */
  actTime: number;
  actLength: number;
  /** Where a walk is going (a queue's next place, a stroll's end), and the yaw to end facing. */
  target: { x: number; z: number; yaw: number } | null;
  /** The head's turn towards something (radians, relative to the body), eased each step. */
  headYaw: number;
  /** Seconds until they may wave at the Explorer again. */
  waveCooldown: number;
  /** Seconds left talking to the Explorer (they face them meanwhile). */
  chatting: number;
}

/** A queue or a group of people chatting. */
export interface Gathering {
  readonly kind: 'queue' | 'group';
  /** Members, by visitor id; a queue's in order from its front. */
  readonly members: number[];
  /** A queue's places, front first (world metres, and the way each faces). */
  readonly places: readonly { x: number; z: number; yaw: number }[];
  /** A queue: the way in (past its front), and where newcomers come from (behind its back). */
  readonly door: { x: number; z: number } | null;
  readonly joinFrom: { x: number; z: number } | null;
  /** A group: who is talking now, and for how much longer; a queue: seconds to its next move. */
  speaker: number;
  timer: number;
}

/** What the Explorer is to the visitors: where they stand, if they are on foot. */
export interface Onlooker {
  readonly x: number;
  readonly z: number;
}

export const VISITORS = {
  /** Walking pace (metres a second) stepping up a queue or strolling. */
  pace: 1.15,
  /** How fast they turn (radians a second). */
  turn: 2.6,
  /** People this close (metres) stand together; a queue's people are this close in a line. */
  groupGap: 2.0,
  queueGap: 1.4,
  /** Seconds between a queue's moves. */
  queueEvery: [7, 13] as readonly [number, number],
  /** How close (metres) the Explorer must be to be noticed, and to be chatted with. */
  notice: 4,
  chat: 2.2,
  /** Seconds a chat with the Explorer lasts. */
  chatLength: 4.5,
  /** They stop rather than walk into the Explorer closer than this (metres). */
  personalSpace: 0.9,
  /** How wide a visitor stands, for what bumps into them (metres). */
  radius: 0.3,
} as const;

/** Every visitor at the city's Buildings, in world metres, with each one's place among the rest. */
export function placeVisitors(
  placements: readonly Placement[],
  peopleOf: (frame: string) => readonly BakedPerson[] | undefined,
  seed: number,
  options: { readonly queues?: boolean; readonly mood?: Mood } = {},
): { visitors: Visitor[]; groups: Gathering[] } {
  const visitors: Visitor[] = [];
  const groups: Gathering[] = [];
  for (const p of placements) {
    if (p.kind !== 'building') continue;
    const people = peopleOf(p.frame);
    if (!people || people.length === 0) continue;
    const c = Math.cos(p.yaw);
    const s = Math.sin(p.yaw);
    const world = people.map((b) => {
      const lx = (b.x - p.pivot[0]) * p.scale;
      const lz = (b.z - p.pivot[1]) * p.scale;
      return {
        x: p.x + lx * c + lz * s,
        y: p.y + b.y * p.scale * p.sy,
        z: p.z - lx * s + lz * c,
        yaw: b.yaw + p.yaw,
        scale: b.scale * p.scale,
        seat: b.seat === null ? null : p.y + b.seat * p.scale * p.sy,
      };
    });
    const mood = options.mood ?? moodOf(p.frame);
    // The Building's middle: a queue's front is the end nearer it (where its door is).
    const middle = { x: p.x, z: p.z };
    const local = gatherings(world, middle, options.queues ?? true);
    const first = visitors.length;
    const firstGroup = groups.length;
    for (const g of local.groups) groups.push({ ...g, members: g.members.map((m) => m + first) });
    world.forEach((w, k) => {
      const id = first + k;
      const g = local.groupOf[k]!;
      const role: Role =
        w.seat !== null
          ? 'seated'
          : g < 0
            ? 'solo'
            : local.groups[g]!.kind === 'queue'
              ? 'queue'
              : 'group';
      const r = hash01(seed, p.tile, id);
      visitors.push({
        id,
        tile: p.tile,
        mood,
        role,
        home: { x: w.x, y: w.y, z: w.z },
        homeYaw: w.yaw,
        scale: w.scale,
        seat: w.seat,
        seed: Math.floor(hash01(seed, id, 31) * 0x7fffffff),
        group: g < 0 ? -1 : g + firstGroup,
        x: w.x,
        y: w.y,
        z: w.z,
        yaw: w.yaw,
        speed: 0,
        moved: 0,
        act: 'still',
        actTime: 0,
        actLength: 1 + r * 3,
        target: null,
        headYaw: 0,
        waveCooldown: r * 10,
        chatting: 0,
      });
    });
  }
  return { visitors, groups };
}

/**
 * The queues and groups among one Building's people (indices into `people`), and which each
 * person is in (-1 for none). Seated people chat with those beside them but never queue.
 */
export function gatherings(
  people: readonly { x: number; z: number; yaw: number; seat: number | null }[],
  middle: { x: number; z: number },
  queues = true,
): { groups: Gathering[]; groupOf: number[] } {
  const groupOf = people.map(() => -1);
  const groups: Gathering[] = [];
  // Clusters of people within `groupGap` of each other (seated with seated, standing with standing).
  const parent = people.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
  for (let a = 0; a < people.length; a++)
    for (let b = a + 1; b < people.length; b++) {
      const pa = people[a]!;
      const pb = people[b]!;
      if ((pa.seat === null) !== (pb.seat === null)) continue;
      if (Math.hypot(pa.x - pb.x, pa.z - pb.z) <= VISITORS.groupGap) parent[find(a)] = find(b);
    }
  const clusters = new Map<number, number[]>();
  people.forEach((_, i) => {
    const r = find(i);
    const list = clusters.get(r);
    if (list) list.push(i);
    else clusters.set(r, [i]);
  });
  const addGroup = (members: number[]): void => {
    if (members.length < 2) return;
    const index = groups.length;
    groups.push({
      kind: 'group',
      members,
      places: [],
      door: null,
      joinFrom: null,
      speaker: members[0]!,
      timer: 3,
    });
    for (const i of members) groupOf[i] = index;
  };
  for (const members of clusters.values()) {
    if (members.length < 2) continue;
    const standing = people[members[0]!]!.seat === null;
    const line =
      queues && standing && members.length >= 3 ? queueLine(members, people, middle) : null;
    if (!line) {
      addGroup(members);
      continue;
    }
    const index = groups.length;
    const front = people[line[0]!]!;
    const second = people[line[1]!]!;
    const back = people[line[line.length - 1]!]!;
    const before = people[line[line.length - 2]!]!;
    const fx = front.x - second.x;
    const fz = front.z - second.z;
    const fl = Math.hypot(fx, fz) || 1;
    const bx = back.x - before.x;
    const bz = back.z - before.z;
    const bl = Math.hypot(bx, bz) || 1;
    groups.push({
      kind: 'queue',
      members: line,
      places: line.map((i) => ({ x: people[i]!.x, z: people[i]!.z, yaw: people[i]!.yaw })),
      door: { x: front.x + (fx / fl) * 3, z: front.z + (fz / fl) * 3 },
      joinFrom: { x: back.x + (bx / bl) * 4, z: back.z + (bz / bl) * 4 },
      speaker: 0,
      timer: VISITORS.queueEvery[0],
    });
    for (const i of line) groupOf[i] = index;
    // Those standing by the queue but not in it chat among themselves.
    const rest = members.filter((i) => !line.includes(i));
    addGroup(rest.filter((i) => rest.some((j) => j !== i && near(people[i]!, people[j]!))));
  }
  return { groups, groupOf };
}

function near(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  return Math.hypot(a.x - b.x, a.z - b.z) <= VISITORS.groupGap;
}

/** How far (metres) a queue's people may stand off its line. */
const QUEUE_WIDTH = 0.6;

/**
 * The queue among a cluster's people, in order from its front (the end nearer the Building's
 * middle): the most people along any straight line through two of them, each within `queueGap`
 * of the next. Null when no line holds three or more (people stood about in a ring chat instead).
 */
function queueLine(
  members: readonly number[],
  people: readonly { x: number; z: number }[],
  middle: { x: number; z: number },
): number[] | null {
  let best: number[] | null = null;
  for (const a of members)
    for (const b of members) {
      if (a >= b) continue;
      const pa = people[a]!;
      const pb = people[b]!;
      const len = Math.hypot(pb.x - pa.x, pb.z - pa.z);
      if (len < 1) continue;
      const ux = (pb.x - pa.x) / len;
      const uz = (pb.z - pa.z) / len;
      const along = (i: number): number => (people[i]!.x - pa.x) * ux + (people[i]!.z - pa.z) * uz;
      const on = members
        .filter((i) => {
          const p = people[i]!;
          const off = Math.abs(-(p.x - pa.x) * uz + (p.z - pa.z) * ux);
          const t = along(i);
          return off <= QUEUE_WIDTH && t >= -VISITORS.queueGap && t <= len + VISITORS.queueGap;
        })
        .sort((i, j) => along(i) - along(j));
      // The longest unbroken run along the line.
      let run: number[] = [];
      let longest: number[] = [];
      for (const i of on) {
        const last = run[run.length - 1];
        if (
          last !== undefined &&
          Math.hypot(people[i]!.x - people[last]!.x, people[i]!.z - people[last]!.z) >
            VISITORS.queueGap
        )
          run = [];
        run.push(i);
        if (run.length > longest.length) longest = [...run];
      }
      if (longest.length >= 3 && (!best || longest.length > best.length)) best = longest;
    }
  if (!best) return null;
  const first = people[best[0]!]!;
  const last = people[best[best.length - 1]!]!;
  const da = Math.hypot(first.x - middle.x, first.z - middle.z);
  const db = Math.hypot(last.x - middle.x, last.z - middle.z);
  return da <= db ? best : best.reverse();
}

/** The angle from `a` to `b`, the short way round. */
export function angleTo(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Everyone at the Buildings, living: `step` moves them on. `clear` says whether a visitor may stand
 * at a spot (walls, fences and parked cars say no), so a stroll never goes through anything.
 */
export class VisitorLife {
  readonly visitors: Visitor[];
  readonly groups: Gathering[];
  /** Seconds since the start, and a counter that varies each choice. */
  private time = 0;
  private picks = 0;
  /** Per Building (by tile): seconds to its crowd's next cheer, and how long the cheer lasts. */
  private readonly excitement = new Map<number, { next: number; until: number }>();

  constructor(placed: { visitors: Visitor[]; groups: Gathering[] }) {
    this.visitors = placed.visitors;
    this.groups = placed.groups;
    for (const g of this.groups) {
      if (g.kind === 'queue') g.timer = this.between(VISITORS.queueEvery, g.members[0]!);
    }
    // Start everyone doing something of their own, not all in step.
    for (const v of this.visitors) this.choose(v);
  }

  /** A number between `range`'s ends, varied by `salt` and each call. */
  private between(range: readonly [number, number], salt: number): number {
    this.picks += 1;
    return range[0] + (range[1] - range[0]) * hash01(salt, this.picks, 977);
  }

  private chance(salt: number): number {
    this.picks += 1;
    return hash01(salt, this.picks, 389);
  }

  /** How many are walking now (stepping up a queue or strolling). */
  get walking(): number {
    return this.visitors.reduce((n, v) => n + (v.act === 'walk' ? 1 : 0), 0);
  }

  /** The visitor nearest (x, z) within `range` metres who is out and about, if any. */
  nearest(x: number, z: number, range: number): Visitor | null {
    let best: Visitor | null = null;
    let bestD = range;
    for (const v of this.visitors) {
      if (v.act === 'inside') continue;
      const d = Math.hypot(v.x - x, v.z - z);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  /**
   * The Explorer speaks to a visitor: they turn to face them and chat back for a few seconds.
   * Returns what they say.
   */
  talkTo(v: Visitor, from: Onlooker): string {
    v.chatting = VISITORS.chatLength;
    v.target = null;
    v.speed = 0;
    this.start(v, 'talk', VISITORS.chatLength);
    v.headYaw = 0;
    const lines = LINES[v.mood];
    // Turn towards the Explorer at once if they are well round (the chat starts face to face).
    const want = Math.atan2(from.x - v.x, from.z - v.z);
    if (v.seat === null) v.yaw += angleTo(v.yaw, want) * 0.5;
    this.picks += 1;
    return lines[Math.floor(hash01(v.seed, this.picks, 53) * lines.length)]!;
  }

  /** Moves everyone on `dt` seconds. `explorer` is where the Explorer stands, if on foot. */
  step(dt: number, explorer: Onlooker | null, clear: (x: number, z: number) => boolean): void {
    this.time += dt;
    this.cheers(dt);
    for (const g of this.groups) this.lead(g, dt);
    for (const v of this.visitors) this.live(v, dt, explorer, clear);
  }

  /** Sports crowds cheer together now and then (each a moment apart). */
  private cheers(dt: number): void {
    for (const v of this.visitors) {
      if (v.mood !== 'sport' || this.excitement.has(v.tile)) continue;
      this.excitement.set(v.tile, { next: 4 + hash01(v.tile, 3, 1) * 8, until: 0 });
    }
    for (const [tile, e] of this.excitement) {
      e.next -= dt;
      if (e.next > 0) continue;
      e.until = this.time + 2.5;
      e.next = this.between([9, 18], tile);
    }
  }

  /** Whether the crowd at a Building is cheering now. */
  cheering(tile: number): boolean {
    return (this.excitement.get(tile)?.until ?? 0) > this.time;
  }

  /** A queue moves up; a group's talker changes. */
  private lead(g: Gathering, dt: number): void {
    g.timer -= dt;
    if (g.timer > 0) return;
    if (g.kind === 'group') {
      g.speaker = g.members[Math.floor(this.chance(g.members[0]!) * g.members.length)]!;
      g.timer = this.between([2.5, 6], g.speaker);
      return;
    }
    // Wait for anyone still walking up.
    if (
      g.members.some((m) => this.visitors[m]!.act === 'walk' || this.visitors[m]!.act === 'inside')
    ) {
      g.timer = 1;
      return;
    }
    const front = this.visitors[g.members[0]!]!;
    // The front one goes in; everyone else steps up a place; the one who went in comes back to
    // join at the back (as someone new would) once inside a while.
    front.target = {
      x: g.door!.x,
      z: g.door!.z,
      yaw: Math.atan2(g.door!.x - front.x, g.door!.z - front.z),
    };
    this.start(front, 'walk', 30);
    for (let k = 1; k < g.members.length; k++) {
      const v = this.visitors[g.members[k]!]!;
      const place = g.places[k - 1]!;
      v.target = { ...place };
      this.start(v, 'walk', 30);
    }
    g.members.push(g.members.shift()!);
    g.timer = this.between(VISITORS.queueEvery, g.members[0]!);
  }

  private start(v: Visitor, act: Act, length: number): void {
    v.act = act;
    v.actTime = 0;
    v.actLength = length;
  }

  /** The next thing a visitor does, from their role and their Building's mood. */
  private choose(v: Visitor): void {
    const r = this.chance(v.id);
    const len = (lo: number, hi: number): number => lo + (hi - lo) * this.chance(v.id + 7);
    const g = v.group >= 0 ? this.groups[v.group] : undefined;
    if (v.seat !== null) {
      if (v.mood === 'music') return this.start(v, 'play', len(4, 9));
      if (v.mood === 'sport' || v.mood === 'audience')
        return this.start(v, r < 0.35 ? 'clap' : r < 0.7 ? 'look' : 'still', len(2, 5));
      if (g)
        return this.start(
          v,
          g.speaker === v.id ? 'talk' : r < 0.25 ? 'laugh' : 'listen',
          len(2, 4),
        );
      return this.start(v, r < 0.3 ? 'phone' : r < 0.65 ? 'look' : 'still', len(3, 7));
    }
    if (v.mood === 'party') return this.start(v, r < 0.75 ? 'dance' : 'talk', len(4, 9));
    if (v.mood === 'exercise' && !g) return this.start(v, r < 0.6 ? 'stretch' : 'look', len(3, 6));
    if (v.mood === 'sport')
      return this.start(v, r < 0.4 ? 'clap' : r < 0.7 ? 'look' : 'still', len(2, 5));
    if (v.mood === 'music') return this.start(v, r < 0.6 ? 'dance' : 'listen', len(4, 8));
    if (g && g.kind === 'group')
      return this.start(v, g.speaker === v.id ? 'talk' : r < 0.2 ? 'laugh' : 'listen', len(2, 4));
    if (v.role === 'queue')
      return this.start(
        v,
        r < 0.4 ? 'look' : r < 0.6 ? 'phone' : r < 0.8 ? 'talk' : 'still',
        len(2.5, 6),
      );
    // On their own: now and then a short stroll, else look round or at their phone.
    if (r < 0.22) return this.stroll(v);
    return this.start(v, r < 0.5 ? 'look' : r < 0.75 ? 'phone' : 'still', len(3, 7));
  }

  /** Off for a few steps, there and back: the stroll's end is picked clear of everything. */
  private stroll(v: Visitor): void {
    // Away from home, or back to it.
    const away = Math.hypot(v.x - v.home.x, v.z - v.home.z) < 0.3;
    if (!away) {
      v.target = { x: v.home.x, z: v.home.z, yaw: v.homeYaw };
      return this.start(v, 'walk', 20);
    }
    const a = this.chance(v.id + 11) * Math.PI * 2;
    const d = 1.5 + this.chance(v.id + 13) * 2;
    v.target = { x: v.home.x + Math.sin(a) * d, z: v.home.z + Math.cos(a) * d, yaw: a };
    return this.start(v, 'walk', 20);
  }

  private live(
    v: Visitor,
    dt: number,
    explorer: Onlooker | null,
    clear: (x: number, z: number) => boolean,
  ): void {
    v.actTime += dt;
    v.moved = 0;
    v.waveCooldown = Math.max(0, v.waveCooldown - dt);
    v.chatting = Math.max(0, v.chatting - dt);
    const near = explorer ? Math.hypot(explorer.x - v.x, explorer.z - v.z) : Infinity;
    const toExplorer = explorer ? Math.atan2(explorer.x - v.x, explorer.z - v.z) : 0;

    if (v.act === 'inside') {
      // Gone in: back out to join the queue's back after a while.
      if (v.actTime < v.actLength) return;
      const g = this.groups[v.group];
      const place = g?.places[g.places.length - 1];
      if (!g || !place) return;
      v.x = g.joinFrom!.x;
      v.z = g.joinFrom!.z;
      v.target = { ...place };
      this.start(v, 'walk', 30);
    }

    if (v.act === 'walk' && v.target) {
      const dx = v.target.x - v.x;
      const dz = v.target.z - v.z;
      const d = Math.hypot(dx, dz);
      // Wait rather than walk into the Explorer.
      const blocked =
        explorer &&
        Math.hypot(
          v.x + (dx / (d || 1)) * 0.6 - explorer.x,
          v.z + (dz / (d || 1)) * 0.6 - explorer.z,
        ) < VISITORS.personalSpace;
      if (d < 0.05) {
        v.x = v.target.x;
        v.z = v.target.z;
        v.speed = 0;
        const g = this.groups[v.group];
        const goingIn =
          g?.kind === 'queue' && g.door && v.target.x === g.door.x && v.target.z === g.door.z;
        if (goingIn) {
          v.target = null;
          this.start(v, 'inside', 4 + this.chance(v.id) * 6);
          return;
        }
        // Arrived: turn to the place's own facing.
        const yaw = v.target.yaw;
        v.target = null;
        v.yaw += angleTo(v.yaw, yaw) * Math.min(1, dt * VISITORS.turn);
        this.choose(v);
        return;
      }
      const ahead = Math.atan2(dx, dz);
      v.yaw += angleTo(v.yaw, ahead) * Math.min(1, dt * VISITORS.turn * 2);
      const want = blocked ? 0 : VISITORS.pace;
      v.speed += (want - v.speed) * Math.min(1, dt * 4);
      const step = Math.min(d, v.speed * dt);
      const nx = v.x + (dx / d) * step;
      const nz = v.z + (dz / d) * step;
      // A stroll stops short of anything in the way (a queue's places were all stood on).
      if (v.role !== 'queue' && !clear(nx, nz)) {
        v.target = { x: v.home.x, z: v.home.z, yaw: v.homeYaw };
        if (Math.hypot(v.x - v.home.x, v.z - v.home.z) < 0.05) {
          v.target = null;
          this.choose(v);
        }
        return;
      }
      v.x = nx;
      v.z = nz;
      v.moved = step;
      if (v.actTime > v.actLength) {
        // Taking too long (kept waiting): give up and go home.
        v.x = v.target.x;
        v.z = v.target.z;
        v.target = null;
        v.speed = 0;
        this.choose(v);
      }
      return;
    }
    v.speed = 0;

    // The crowd at a match goes up together (each a moment after the last).
    if (
      v.mood === 'sport' &&
      this.cheering(v.tile) &&
      v.act !== 'cheer' &&
      v.chatting <= 0 &&
      this.chance(v.id) < dt * 6
    )
      this.start(v, 'cheer', 2 + this.chance(v.id + 1) * 1.5);

    // Talking to the Explorer: face them.
    if (v.chatting > 0 && explorer) {
      if (v.seat === null) v.yaw += angleTo(v.yaw, toExplorer) * Math.min(1, dt * VISITORS.turn);
      v.headYaw += (clampHead(angleTo(v.yaw, toExplorer)) - v.headYaw) * Math.min(1, dt * 6);
      if (v.actTime > v.actLength) this.start(v, 'still', 1);
      return;
    }

    // Standing in a group: turn a little towards whoever is talking.
    const g = v.group >= 0 ? this.groups[v.group] : undefined;
    let look = 0;
    if (g?.kind === 'group' && g.speaker !== v.id) {
      const s = this.visitors[g.speaker]!;
      look = clampHead(angleTo(v.yaw, Math.atan2(s.x - v.x, s.z - v.z)));
    } else if (v.act === 'look') {
      // Looking round: left, then right, then back.
      const t = v.actTime / v.actLength;
      look = Math.sin(t * Math.PI * 2) * 0.8 * (hash01(v.seed, 5, 0) < 0.5 ? 1 : -1);
    }
    // The Explorer close by draws their eye, and now and then a wave.
    if (near < VISITORS.notice && explorer) {
      const turn = angleTo(v.yaw, toExplorer);
      if (Math.abs(turn) < 2.2) look = clampHead(turn);
      if (
        near < VISITORS.notice * 0.8 &&
        v.waveCooldown <= 0 &&
        Math.abs(turn) < 1.2 &&
        v.mood !== 'sport' &&
        v.act !== 'dance'
      ) {
        v.waveCooldown = 25 + this.chance(v.id) * 20;
        this.start(v, 'wave', 2.2);
      }
    }
    v.headYaw += (look - v.headYaw) * Math.min(1, dt * 4);
    // A seated or standing visitor drifts back to facing the way the art posed them.
    if (v.role !== 'queue' || !v.target)
      v.yaw +=
        angleTo(v.yaw, v.role === 'queue' ? (this.queuePlace(v)?.yaw ?? v.homeYaw) : v.homeYaw) *
        Math.min(1, dt * 0.8);
    if (v.actTime > v.actLength) this.choose(v);
  }

  /** The queue place a visitor stands in, if they queue. */
  private queuePlace(v: Visitor): { x: number; z: number; yaw: number } | undefined {
    const g = this.groups[v.group];
    if (!g || g.kind !== 'queue') return undefined;
    const k = g.members.indexOf(v.id);
    return k >= 0 ? g.places[k] : undefined;
  }
}

function clampHead(a: number): number {
  return Math.max(-1.1, Math.min(1.1, a));
}

/** What visitors say when the Explorer chats to them, by their Building's mood. */
export const LINES: Readonly<Record<Mood, readonly string[]>> = {
  calm: [
    'Lovely day for it, isn’t it?',
    'I come here most days. Never gets old.',
    'Have you seen the new buildings going up?',
    'Just waiting for a friend. They’re always late!',
    'This is my favourite spot in the whole city.',
    'Mind how you go!',
  ],
  party: [
    'The DJ tonight is unreal!',
    'Queue’s moving, at last!',
    'Love your outfit, by the way.',
    'Are you coming in? It’s going to be a big one.',
    'I could dance all night.',
  ],
  sport: [
    'Come on! What a shot!',
    'We’re going to win this one, I can feel it.',
    'Best seat in the house, this.',
    'Did you see that? Unbelievable!',
    'I’ve not missed a match all season.',
  ],
  music: [
    'Do you know this tune? It’s a classic.',
    'We practise every Sunday.',
    'Grab a deckchair and enjoy the music!',
    'Requests? We know all the old favourites.',
  ],
  audience: [
    'The performance is about to start.',
    'The acoustics here are wonderful.',
    'I’ve got tickets for the whole season.',
    'Shh! It’s just getting good.',
  ],
  exercise: [
    'Just warming up. Want to join in?',
    'Ten more reps and I’m done!',
    'Keeps me young, this does.',
    'Great morning for a workout.',
  ],
};

/** How the joints move for each act, on top of standing (or sitting) still. */
export function visitorPose(v: Visitor, time: number, base: Pose = STANDING): Pose {
  const t = time + (v.seed % 1000) * 0.0137;
  const breath = 0.004 * Math.sin(t * 1.7);
  const sway = 0.03 * Math.sin(t * 0.45);
  const sitting = v.seat !== null;
  // Weight shifts from foot to foot while standing still.
  const shift = sitting ? 0 : 0.035 * Math.sin(t * 0.3 + v.id);
  const p: Mutable<Pose> = {
    ...base,
    bob: base.bob + breath,
    twist: sway,
    headYaw: v.headYaw,
    headPitch: 0,
    raiseL: 0.06,
    raiseR: 0.06,
  };
  if (!sitting) {
    p.hipL = base.hipL + shift;
    p.hipR = base.hipR - shift;
  }
  const s = v.actTime;
  const fade = Math.min(1, s / 0.4, Math.max(0, v.actLength - s) / 0.4);
  switch (v.act) {
    case 'talk': {
      // Hands that talk: the right more than the left, the head nodding along.
      const k = fade;
      p.shoulderR = (p.shoulderR ?? 0) + k * (0.35 + 0.18 * Math.sin(t * 3.1));
      p.elbowR = (p.elbowR ?? 0) + k * (1.0 + 0.35 * Math.sin(t * 4.3 + 1));
      p.raiseR = 0.06 + k * (0.12 + 0.1 * Math.sin(t * 2.3));
      p.shoulderL = (p.shoulderL ?? 0) + k * (0.15 + 0.12 * Math.sin(t * 2.7 + 2));
      p.elbowL = (p.elbowL ?? 0) + k * (0.6 + 0.25 * Math.sin(t * 3.7));
      p.headPitch = 0.06 * Math.sin(t * 2.9) * k;
      p.twist = sway + 0.08 * Math.sin(t * 1.3) * k;
      break;
    }
    case 'listen':
      p.headPitch = 0.07 * Math.max(0, Math.sin(t * 2.2)) * fade;
      p.shoulderL = (p.shoulderL ?? 0) + 0.05;
      break;
    case 'laugh':
      p.lean = base.lean - 0.06 * fade;
      p.headPitch = (-0.2 + 0.05 * Math.sin(t * 14)) * fade;
      p.bob += 0.008 * Math.sin(t * 14) * fade;
      p.shoulderR = (p.shoulderR ?? 0) + 0.35 * fade;
      p.elbowR = (p.elbowR ?? 0) + 1.3 * fade;
      break;
    case 'phone':
      // Phone up in the right hand, head down to it.
      p.shoulderR = (p.shoulderR ?? 0) + 0.35 * fade;
      p.elbowR = (p.elbowR ?? 0) + 1.75 * fade;
      p.raiseR = 0.06 - 0.08 * fade;
      p.shoulderL = (p.shoulderL ?? 0) + 0.2 * fade;
      p.elbowL = (p.elbowL ?? 0) + 1.2 * fade;
      p.headPitch = 0.38 * fade;
      break;
    case 'wave': {
      // Hand up beside the head, waving from the elbow.
      p.raiseR = 0.06 + 1.25 * fade;
      p.shoulderR = (p.shoulderR ?? 0) + 0.5 * fade;
      p.elbowR = (p.elbowR ?? 0) + (1.4 + 0.45 * Math.sin(s * 11)) * fade;
      break;
    }
    case 'dance': {
      // To the beat (about 124 to the minute): knees bounce, hips and arms swing, head nods.
      const beat = t * 2.07 * Math.PI * 2;
      const bounce = 0.5 + 0.5 * Math.sin(beat);
      const knee = (0.18 + 0.22 * bounce) * fade;
      if (!sitting) {
        p.kneeL = (base.kneeL ?? 0) + knee;
        p.kneeR = (base.kneeR ?? 0) + knee;
        p.hipL = base.hipL + knee / 2 + 0.06 * Math.sin(beat / 2) * fade;
        p.hipR = base.hipR + knee / 2 - 0.06 * Math.sin(beat / 2) * fade;
        p.bob += -0.85 * (1 - Math.cos(knee / 2)) - 0.012 * bounce * fade;
      }
      const arms = Math.sin(beat / 2);
      const up = hash01(v.seed, 19, Math.floor(t / 8)) < 0.3;
      p.shoulderL = (p.shoulderL ?? 0) + (up ? 2.6 : 0.6 + 0.45 * arms) * fade;
      p.shoulderR = (p.shoulderR ?? 0) + (up ? 2.6 : 0.6 - 0.45 * arms) * fade;
      p.elbowL = (p.elbowL ?? 0) + (up ? 0.3 : 1.4) * fade;
      p.elbowR = (p.elbowR ?? 0) + (up ? 0.3 : 1.4) * fade;
      p.raiseL = 0.06 + (up ? 0.35 + 0.15 * arms : 0.15) * fade;
      p.raiseR = 0.06 + (up ? 0.35 - 0.15 * arms : 0.15) * fade;
      p.twist = 0.22 * Math.sin(beat / 2) * fade;
      p.headPitch = 0.12 * bounce * fade;
      break;
    }
    case 'clap': {
      // Hands meeting in front of the chest.
      const c = Math.sin(t * 13);
      p.shoulderL = (p.shoulderL ?? 0) + 0.75 * fade;
      p.shoulderR = (p.shoulderR ?? 0) + 0.75 * fade;
      p.elbowL = (p.elbowL ?? 0) + 1.35 * fade;
      p.elbowR = (p.elbowR ?? 0) + 1.35 * fade;
      p.raiseL = (0.12 * c - 0.18) * fade + 0.06 * (1 - fade);
      p.raiseR = (0.12 * c - 0.18) * fade + 0.06 * (1 - fade);
      break;
    }
    case 'cheer': {
      // Arms up in a V, jumping.
      const jump = Math.abs(Math.sin(t * 7));
      p.shoulderL = (p.shoulderL ?? 0) + 2.75 * fade;
      p.shoulderR = (p.shoulderR ?? 0) + 2.75 * fade;
      p.elbowL = (p.elbowL ?? 0) + 0.25 * fade;
      p.elbowR = (p.elbowR ?? 0) + 0.25 * fade;
      p.raiseL = 0.06 + (0.4 + 0.15 * Math.sin(t * 7)) * fade;
      p.raiseR = 0.06 + (0.4 - 0.15 * Math.sin(t * 7)) * fade;
      if (!sitting) p.bob += 0.07 * jump * fade;
      p.headPitch = -0.2 * fade;
      break;
    }
    case 'stretch': {
      // Arms overhead, leaning side to side.
      const side = Math.sin(t * 1.2);
      p.shoulderL = (p.shoulderL ?? 0) + 2.9 * fade;
      p.shoulderR = (p.shoulderR ?? 0) + 2.9 * fade;
      p.elbowL = (p.elbowL ?? 0) + 0.2 * fade;
      p.elbowR = (p.elbowR ?? 0) + 0.2 * fade;
      p.raiseL = 0.06 + (0.2 + 0.25 * side) * fade;
      p.raiseR = 0.06 + (0.2 - 0.25 * side) * fade;
      p.twist = 0.3 * side * fade;
      break;
    }
    case 'play': {
      // Playing an instrument held in front, keeping time with the head.
      p.shoulderL = (p.shoulderL ?? 0) + (0.7 + 0.05 * Math.sin(t * 5)) * fade;
      p.shoulderR = (p.shoulderR ?? 0) + (0.6 + 0.08 * Math.sin(t * 6.3)) * fade;
      p.elbowL = (p.elbowL ?? 0) + 1.5 * fade;
      p.elbowR = (p.elbowR ?? 0) + (1.4 + 0.2 * Math.sin(t * 6.3)) * fade;
      p.raiseL = 0.06 - 0.1 * fade;
      p.raiseR = 0.06 - 0.1 * fade;
      p.headPitch = (0.1 + 0.06 * Math.sin(t * 4.2)) * fade;
      break;
    }
    case 'look':
    case 'still':
    case 'walk':
    case 'inside':
      break;
  }
  return p;
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
