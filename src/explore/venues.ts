/**
 * The big rooms (`interiors.ts`): the circus's big top, the football stadium, the ice rink, the
 * windmill's stone floor and the observation tower's viewing gallery. Their stepped stands and
 * tiered seats are real floors the Explorer climbs (`floorAt`), and each has a show going on
 * (`scene/shows.ts`): acts in the ring, a match on the pitch, skaters on the ice, the mill's
 * stones turning, the city below. Pure: plans only.
 */
import type { BakedPerson } from './bakedPeople';
import type { InteriorPlan, Item, ItemType, SpotKind } from './interiors';

/** Rows of seats rising away from the action: straight (a stadium's stand) or round (a ring's). */
export type Tiers =
  | {
      readonly shape: 'line';
      /** The stand's box on the floor; its front edge is the side `toward` the action. */
      readonly x0: number;
      readonly x1: number;
      readonly z0: number;
      readonly z1: number;
      readonly toward: '+x' | '-x' | '+z' | '-z';
      readonly rows: number;
      readonly run: number;
      readonly rise: number;
      /** Where the stairs go up (along the front edge): half steps. */
      readonly aisles: readonly number[];
    }
  | {
      readonly shape: 'round';
      readonly cx: number;
      readonly cz: number;
      /** The front row's front edge, from the middle. */
      readonly r0: number;
      readonly rows: number;
      readonly run: number;
      readonly rise: number;
      /** Ways through, flat: their angle (0 is +z) and half their width (radians). */
      readonly gaps: readonly (readonly [number, number])[];
      /** Stairs up: angles. */
      readonly aisles: readonly number[];
    };

/** A spectator who is only drawn (a crowd too big for everyone to be a Visitor). */
export interface Fan {
  readonly x: number;
  /** The floor under their seat, and the way they face. */
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  /** Their colours' pick (0 to 1), and which side they support (a stadium's two ends). */
  readonly tone: number;
  readonly side: 0 | 1;
}

/** What is on: drawn and played by `scene/shows.ts`. */
export type Show =
  | {
      readonly kind: 'circus';
      readonly ring: { readonly x: number; readonly z: number; readonly r: number };
      /** The high wire's two ends (x) at `z`, `h` up. */
      readonly wire: {
        readonly x0: number;
        readonly x1: number;
        readonly z: number;
        readonly h: number;
      };
      /** The trapezes hang from `h` up, `gap` apart along x round (x, z). */
      readonly trapeze: {
        readonly x: number;
        readonly z: number;
        readonly h: number;
        readonly gap: number;
      };
    }
  | {
      readonly kind: 'football';
      readonly pitch: {
        readonly x0: number;
        readonly x1: number;
        readonly z0: number;
        readonly z1: number;
      };
    }
  | { readonly kind: 'skating'; readonly ice: Ice }
  | {
      readonly kind: 'mill';
      readonly shaft: { readonly x: number; readonly z: number };
      readonly stones: readonly { readonly x: number; readonly z: number }[];
    }
  | { readonly kind: 'gallery' };

/** An ice pad: a rectangle with rounded corners, boards round it and a gate in the near side. */
export interface Ice {
  readonly x0: number;
  readonly x1: number;
  readonly z0: number;
  readonly z1: number;
  readonly corner: number;
  /** The gate in the boards on the near side (z0): from x to x. */
  readonly gate: readonly [number, number];
}

/** What the big rooms add to a plan. */
export interface Venue {
  readonly tiers?: readonly Tiers[];
  /** Round walls of this radius about the room's middle (a tent, a mill, a gallery). */
  readonly round?: number;
  /** Open to the sky: no ceiling, lit by the sun (a stadium). */
  readonly open?: boolean;
  /** High up: the room is the tower's viewing gallery, the city all round below it. */
  readonly view?: boolean;
  readonly show?: Show;
  readonly fans?: readonly Fan[];
}

/** A row's seat height above its step. */
export const TIER_SEAT = 0.42;

/** What the plans need of the room planner (`interiors.ts`). */
export interface PlanBuilder {
  readonly width: number;
  readonly depth: number;
  readonly people: BakedPerson[];
  r(): number;
  between(lo: number, hi: number): number;
  add(
    type: ItemType,
    x: number,
    z: number,
    yaw: number,
    w: number,
    d: number,
    h: number,
    force?: boolean,
  ): Item | null;
  seat(x: number, z: number, yaw: number, height: number, busy: number, y?: number): void;
  person(x: number, z: number, yaw: number, seat?: number | null, y?: number): void;
  stand(x: number, z: number, yaw: number, spread?: number): void;
  spot(kind: SpotKind, x: number, z: number, r: number, label: string, line: string | null): void;
}

/** The difference between two angles, the short way round. */
function angleDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** How deep into a stand (x, z) is from its front edge, and how far along it; null outside it. */
export function tierPlace(t: Tiers, x: number, z: number): { d: number; along: number } | null {
  if (t.shape === 'line') {
    if (x < t.x0 || x > t.x1 || z < t.z0 || z > t.z1) return null;
    switch (t.toward) {
      case '+x':
        return { d: t.x1 - x, along: z };
      case '-x':
        return { d: x - t.x0, along: z };
      case '+z':
        return { d: t.z1 - z, along: x };
      default:
        return { d: z - t.z0, along: x };
    }
  }
  const r = Math.hypot(x - t.cx, z - t.cz);
  if (r < t.r0) return null;
  const a = Math.atan2(x - t.cx, z - t.cz);
  for (const [g, half] of t.gaps) if (Math.abs(angleDiff(a, g)) < half) return null;
  return { d: r - t.r0, along: a };
}

/** Whether a place in a stand is on its stairs. */
function onStairs(t: Tiers, d: number, along: number): boolean {
  const r = t.shape === 'round' ? t.r0 + d : 1;
  return t.aisles.some((a) =>
    t.shape === 'round' ? Math.abs(angleDiff(along, a)) * r < 0.55 : Math.abs(along - a) < 0.55,
  );
}

/** The height of a stand's floor at a place in it: its row's step, or a stair's half step. */
export function tierHeight(t: Tiers, d: number, along: number): number {
  const top = t.rows * t.rise;
  if (d >= t.rows * t.run) return top;
  if (onStairs(t, d, along)) return Math.min(top, (Math.floor(d / (t.run / 2)) + 1) * (t.rise / 2));
  return (Math.floor(d / t.run) + 1) * t.rise;
}

/** The floor's height at (x, z) in a room: its stands' steps, or 0. */
export function floorAt(plan: Pick<InteriorPlan, 'tiers'>, x: number, z: number): number {
  let y = 0;
  for (const t of plan.tiers ?? []) {
    const at = tierPlace(t, x, z);
    if (at) y = Math.max(y, tierHeight(t, at.d, at.along));
  }
  return y;
}

/** The yaw a stand's spectators face (towards the action) at a place in it. */
export function tierFacing(t: Tiers, along: number): number {
  if (t.shape === 'round') return along + Math.PI;
  return t.toward === '+x'
    ? Math.PI / 2
    : t.toward === '-x'
      ? -Math.PI / 2
      : t.toward === '+z'
        ? 0
        : Math.PI;
}

/** A place in a stand back to room space. */
export function tierPoint(t: Tiers, d: number, along: number): { x: number; z: number } {
  if (t.shape === 'round') {
    const r = t.r0 + d;
    return { x: t.cx + Math.sin(along) * r, z: t.cz + Math.cos(along) * r };
  }
  switch (t.toward) {
    case '+x':
      return { x: t.x1 - d, z: along };
    case '-x':
      return { x: t.x0 + d, z: along };
    case '+z':
      return { x: along, z: t.z1 - d };
    default:
      return { x: along, z: t.z0 + d };
  }
}

/** Every seat of a stand: where, the step under it, and the way it faces. */
export function tierSeats(
  t: Tiers,
  spacing = 0.58,
): { x: number; y: number; z: number; yaw: number; row: number }[] {
  const out: { x: number; y: number; z: number; yaw: number; row: number }[] = [];
  for (let row = 0; row < t.rows; row++) {
    const d = row * t.run + t.run * 0.62;
    const y = (row + 1) * t.rise;
    if (t.shape === 'line') {
      const lo = t.toward === '+x' || t.toward === '-x' ? t.z0 : t.x0;
      const hi = t.toward === '+x' || t.toward === '-x' ? t.z1 : t.x1;
      for (let a = lo + 0.5; a <= hi - 0.5; a += spacing) {
        if (t.aisles.some((s) => Math.abs(a - s) < 0.8)) continue;
        out.push({ ...tierPoint(t, d, a), y, yaw: tierFacing(t, a), row });
      }
    } else {
      const r = t.r0 + d;
      const step = spacing / r;
      for (let a = -Math.PI; a < Math.PI; a += step) {
        if (t.aisles.some((s) => Math.abs(angleDiff(a, s)) * r < 0.8)) continue;
        if (t.gaps.some(([g, half]) => Math.abs(angleDiff(a, g)) < half + 0.5 / r)) continue;
        out.push({ ...tierPoint(t, d, a), y, yaw: tierFacing(t, a), row });
      }
    }
  }
  return out;
}

/** Fills a stand's seats: a few Explorer-usable seats, some Visitors, the rest drawn fans. */
function fillStand(
  p: PlanBuilder,
  t: Tiers,
  fans: Fan[],
  opts: {
    free: number;
    people: number;
    fans: number;
    near: { x: number; z: number };
    side?: 0 | 1;
  },
): void {
  const seats = tierSeats(t);
  // Visitors (full bodies) nearest the way in; free seats among them for the Explorer.
  const byNear = seats
    .map((s, k) => ({ s, k, d: Math.hypot(s.x - opts.near.x, s.z - opts.near.z) }))
    .sort((a, b) => a.d - b.d);
  const real = new Set<number>();
  let freeLeft = opts.free;
  let peopleLeft = opts.people;
  for (const { s, k } of byNear) {
    if (freeLeft <= 0 && peopleLeft <= 0) break;
    real.add(k);
    if (freeLeft > 0 && (peopleLeft <= 0 || p.r() < 0.35)) {
      freeLeft -= 1;
      p.seat(s.x, s.z, s.yaw, TIER_SEAT, 0, s.y);
    } else {
      peopleLeft -= 1;
      p.person(s.x, s.z, s.yaw, s.y + TIER_SEAT, s.y);
    }
  }
  seats.forEach((s, k) => {
    if (real.has(k) || p.r() > opts.fans) return;
    fans.push({
      x: s.x,
      y: s.y,
      z: s.z,
      yaw: s.yaw,
      tone: p.r(),
      side: opts.side ?? (p.r() < 0.5 ? 0 : 1),
    });
  });
}

/** The big top: a sawdust ring, tiered benches round it, the high wire and trapezes above. */
export function planCircus(p: PlanBuilder): Venue {
  const W = p.width;
  const D = p.depth;
  const cx = W / 2;
  const cz = D / 2 + 0.6;
  const ring = { x: cx, z: cz, r: 6.2 };
  // The way in from the door, straight to the ring; the artistes' way in opposite, behind a curtain.
  const tiers: Tiers = {
    shape: 'round',
    cx,
    cz,
    r0: ring.r + 1.6,
    rows: 6,
    run: 0.9,
    rise: 0.42,
    gaps: [
      [Math.PI, 0.2],
      [0, 0.17],
    ],
    aisles: [
      Math.PI / 2,
      -Math.PI / 2,
      Math.PI * 0.72,
      -Math.PI * 0.72,
      Math.PI * 0.3,
      -Math.PI * 0.3,
    ],
  };
  const fans: Fan[] = [];
  fillStand(p, tiers, fans, { free: 10, people: 26, fans: 0.82, near: { x: cx, z: 2 } });
  // The ringmaster's podium, the band's stand, and the ring's own fittings are drawn by the show.
  p.spot(
    'look',
    cx,
    cz - ring.r - 0.9,
    1.4,
    'E: watch the show',
    'Roll up, roll up! The greatest show in town!',
  );
  // Ushers and someone selling popcorn by the way in.
  p.person(cx - 1.6, 3.2, 0.3);
  p.person(cx + 1.7, 3.4, -0.4);
  p.spot(
    'buy',
    cx + 1.7,
    4.2,
    1.2,
    'E: buy popcorn',
    'A bag of hot buttered popcorn. Enjoy the show!',
  );
  return {
    tiers: [tiers],
    round: Math.min(W, D) / 2,
    show: {
      kind: 'circus',
      ring,
      wire: { x0: cx - 5.4, x1: cx + 5.4, z: cz + 1.2, h: 6.5 },
      trapeze: { x: cx, z: cz - 1.8, h: 12.5, gap: 6.4 },
    },
    fans,
  };
}

/** The football stadium: a pitch, stands down both sides and behind the far goal. */
export function planStadium(p: PlanBuilder): Venue {
  const W = p.width;
  const D = p.depth;
  const pitch = { x0: 15, x1: W - 15, z0: 18, z1: D - 16 };
  const rows = 12;
  const run = 0.85;
  const rise = 0.42;
  const depth = rows * run;
  const along = (lo: number, hi: number, every: number) => {
    const out: number[] = [];
    for (let a = lo + every / 2; a < hi; a += every) out.push(a);
    return out;
  };
  const left: Tiers = {
    shape: 'line',
    x0: 0,
    x1: pitch.x0 - 2.6,
    z0: 12,
    z1: D - 6,
    toward: '+x',
    rows,
    run,
    rise,
    // Stairs up from the concourse's corner, and every twelve metres along.
    aisles: [12.8, ...along(18, D - 6, 12)],
  };
  const right: Tiers = { ...left, x0: pitch.x1 + 2.6, x1: W, toward: '-x' };
  const end: Tiers = {
    shape: 'line',
    x0: left.x1 + 0.01,
    x1: right.x0 - 0.01,
    z0: D - depth - 0.6,
    z1: D,
    toward: '-z',
    rows,
    run,
    rise,
    aisles: along(left.x1, right.x0, 12),
  };
  void depth;
  const fans: Fan[] = [];
  fillStand(p, left, fans, {
    free: 14,
    people: 18,
    fans: 0.9,
    // Round the halfway line, the best seats in the house.
    near: { x: left.x1, z: D / 2 },
    side: 0,
  });
  fillStand(p, right, fans, {
    free: 0,
    people: 0,
    fans: 0.9,
    near: { x: right.x0, z: 14 },
    side: 1,
  });
  fillStand(p, end, fans, { free: 0, people: 0, fans: 0.92, near: { x: W / 2, z: D }, side: 1 });
  // Hoardings round the pitch keep everyone off it.
  const hx0 = pitch.x0 - 1.2;
  const hx1 = pitch.x1 + 1.2;
  const hz0 = pitch.z0 - 2.2;
  const hz1 = pitch.z1 + 2.2;
  for (let z = hz0 + 2; z < hz1; z += 4) {
    p.add('hoarding', hx0, z, Math.PI / 2, 4, 0.25, 0.95, true);
    p.add('hoarding', hx1, z, -Math.PI / 2, 4, 0.25, 0.95, true);
  }
  for (let x = hx0 + 2; x < hx1; x += 4) {
    p.add('hoarding', x, hz0, 0, 4, 0.25, 0.95, true);
    p.add('hoarding', x, hz1, Math.PI, 4, 0.25, 0.95, true);
  }
  // A pie stall and a programme seller on the concourse.
  p.add('counter', W / 2 - 7, 4, 0, 3.2, 0.8, 1.05);
  p.person(W / 2 - 7, 3.2, 0);
  p.spot(
    'buy',
    W / 2 - 7,
    5.4,
    1.3,
    'E: buy a pie',
    'A hot steak pie and a cup of tea. Come on you blues!',
  );
  p.person(W / 2 + 5, 5, -0.5);
  p.spot(
    'buy',
    W / 2 + 5,
    5.8,
    1.2,
    'E: buy a programme',
    'Today’s programme: Blues v Reds, kick-off now!',
  );
  for (let k = 0; k < 4; k++) p.person(p.between(8, W - 8), p.between(5.5, 9), p.between(-2, 2));
  return { tiers: [left, right, end], open: true, show: { kind: 'football', pitch }, fans };
}

/** The ice rink: a pad with boards round it, a gate onto it, seats along the far side. */
export function planRink(p: PlanBuilder): Venue {
  const W = p.width;
  const D = p.depth;
  const ice: Ice = {
    x0: 3,
    x1: W - 3,
    z0: 8,
    z1: D - 6,
    corner: 6.5,
    gate: [W / 2 - 1.4, W / 2 + 1.4],
  };
  const stand: Tiers = {
    shape: 'line',
    x0: 0,
    x1: W,
    z0: D - 4.4,
    z1: D,
    toward: '-z',
    rows: 4,
    run: 0.9,
    rise: 0.42,
    aisles: [W / 2 - 8, W / 2 + 8],
  };
  const fans: Fan[] = [];
  fillStand(p, stand, fans, { free: 6, people: 8, fans: 0.45, near: { x: W / 2, z: D } });
  // The skate hire counter by the way in, benches to lace up on.
  p.add('counter', 3.2, 3.5, Math.PI / 2, 3.6, 0.8, 1.05);
  p.person(2.2, 3.5, Math.PI / 2);
  p.spot('buy', 4.4, 3.5, 1.3, 'E: hire skates', 'Size 8? Here you go: lace them up tight!');
  for (const x of [W - 8, W - 4.5]) {
    if (p.add('bench', x, 4.6, Math.PI, 2.4, 0.45, 0.45)) {
      p.seat(x - 0.6, 4.6, Math.PI, 0.45, 0.5);
      p.seat(x + 0.6, 4.6, Math.PI, 0.45, 0.3);
    }
  }
  for (let k = 0; k < 3; k++)
    p.person(p.between(6, W - 6), p.between(5.6, 6.8), Math.PI + p.between(-0.6, 0.6));
  p.spot(
    'look',
    W / 2,
    ice.z0 - 1.4,
    1.2,
    'E: ask how to skate',
    'Step onto the ice: push off with W, steer to carve round, S to stop!',
  );
  return { tiers: [stand], show: { kind: 'skating', ice }, fans };
}

/** Whether (x, z) is on the ice (inside its boards). */
export function onIce(ice: Ice, x: number, z: number, margin = 0): boolean {
  return iceDistance(ice, x, z) < -margin;
}

/** Signed distance from the ice's boards (negative on the ice). */
export function iceDistance(ice: Ice, x: number, z: number): number {
  const cx = (ice.x0 + ice.x1) / 2;
  const cz = (ice.z0 + ice.z1) / 2;
  const hx = (ice.x1 - ice.x0) / 2 - ice.corner;
  const hz = (ice.z1 - ice.z0) / 2 - ice.corner;
  const qx = Math.abs(x - cx) - hx;
  const qz = Math.abs(z - cz) - hz;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qz, 0));
  return out + Math.min(Math.max(qx, qz), 0) - ice.corner;
}

/** Whether a body of radius `r` at (x, z) runs into the rink's boards (not at the gate). */
export function hitsBoards(ice: Ice, x: number, z: number, r: number): boolean {
  const d = iceDistance(ice, x, z);
  if (Math.abs(d) > r + 0.08) return false;
  // The gate: an opening in the near side.
  if (z < ice.z0 + 1.2 && x > ice.gate[0] + r * 0.5 && x < ice.gate[1] - r * 0.5) return false;
  return true;
}

/** The windmill's stone floor: the main shaft, two pairs of millstones, sacks, a ladder up. */
export function planMill(p: PlanBuilder): Venue {
  const W = p.width;
  const D = p.depth;
  const cx = W / 2;
  const cz = D / 2 + 0.3;
  const stones = [
    { x: cx - 2.2, z: cz + 0.4 },
    { x: cx + 2.2, z: cz + 0.4 },
  ];
  for (const s of stones) p.add('millstone', s.x, s.z, 0, 1.7, 1.7, 0.95, true);
  p.add('shaft', cx, cz, 0, 0.5, 0.5, 4, true);
  // Sacks of flour along the walls, a sack hoist, the ladder up to the next floor.
  for (const [x, z, yaw] of [
    [1.7, 4.2, 0.4],
    [1.5, 5.3, -0.2],
    [W - 1.6, 4.1, 0.2],
    [W - 1.8, 5.1, -0.5],
    [W - 1.6, 6.2, 0.1],
  ] as const)
    p.add('sack', x, z, yaw, 0.55, 0.4, 0.75);
  p.add('ladder', cx, D - 1.3, Math.PI, 0.7, 1.6, 4, true);
  p.add('grainbin', 2.2, D - 2.6, 0.7, 1.2, 1, 1.3);
  p.person(cx - 2.2, cz - 1.15, 0.1);
  p.spot(
    'look',
    cx - 2.2,
    cz - 1.1,
    1.4,
    'E: talk to the miller',
    '“The wind’s fair today: we’re grinding wholemeal!”',
  );
  p.spot(
    'buy',
    W - 2.4,
    5.2,
    1.4,
    'E: buy a bag of flour',
    'A bag of stoneground flour, milled this morning!',
  );
  p.stand(cx + 1.2, 3.4, 0.3, 0.6);
  return { round: Math.min(W, D) / 2, show: { kind: 'mill', shaft: { x: cx, z: cz }, stones } };
}

/** The observation tower's gallery: glass all round, the lift in the middle, telescopes. */
export function planGallery(p: PlanBuilder): Venue {
  const W = p.width;
  const D = p.depth;
  const cx = W / 2;
  const cz = D / 2;
  const R = Math.min(W, D) / 2;
  p.add('liftcore', cx, cz, 0, 3.2, 3.2, 3.4, true);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const x = cx + Math.sin(a) * (R - 1.1);
    const z = cz + Math.cos(a) * (R - 1.1);
    if (z < 3.2 && Math.abs(x - cx) < 3) continue;
    p.add('telescope', x, z, a, 0.5, 0.5, 1.35, true);
    p.spot(
      'look',
      x - Math.sin(a) * 0.8,
      z - Math.cos(a) * 0.8,
      1,
      'E: look through the telescope',
      'You can see right across the city!',
    );
  }
  for (let k = 0; k < 9; k++) {
    const a = p.between(-Math.PI, Math.PI);
    const x = cx + Math.sin(a) * (R - 1.0);
    const z = cz + Math.cos(a) * (R - 1.0);
    if (z < 3.5) continue;
    p.person(x, z, a + p.between(-0.3, 0.3));
  }
  for (const a of [Math.PI / 2, -Math.PI / 2]) {
    const x = cx + Math.sin(a) * 2.6;
    const z = cz + Math.cos(a) * 2.6;
    if (p.add('bench', x, z, a + Math.PI, 2, 0.45, 0.45)) p.seat(x, z, a + Math.PI, 0.45, 0.4);
  }
  return { round: R, view: true, show: { kind: 'gallery' } };
}
