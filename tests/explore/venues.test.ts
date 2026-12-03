/** The big rooms: the big top, the stadium, the ice rink, the windmill and the observation gallery. */
import { describe, expect, it } from 'vitest';
import { interiorHits, interiorKind, planInterior, spotAt } from '../../src/explore/interiors';
import { createMatch, GOAL, stepMatch } from '../../src/explore/football';
import { createSkate, SKATE, skatePose, stepSkater } from '../../src/explore/skating';
import {
  floorAt,
  hitsBoards,
  onIce,
  tierSeats,
  TIER_SEAT,
  type Tiers,
} from '../../src/explore/venues';
import type { WalkerState } from '../../src/explore/walker';
import { WALKER } from '../../src/explore/walker';

const CIRCUS = 'buildings/circus_l1_3x3_a';
const STADIUM = 'buildings/stadium_l1_8x10_a';
const RINK = 'buildings/icerink_l1_5x6_a';
const MILL = 'buildings/windmill_l1_2x2_a';
const TOWER = 'buildings/obstower_l1_2x2_a';

describe('venues', () => {
  it('gives the circus, stadium, rink, windmill and tower rooms of their own (not a museum)', () => {
    expect(interiorKind(CIRCUS)).toBe('circus');
    expect(interiorKind(STADIUM)).toBe('stadium');
    expect(interiorKind(RINK)).toBe('rink');
    expect(interiorKind(MILL)).toBe('mill');
    expect(interiorKind(TOWER)).toBe('gallery');
    expect(planInterior(MILL, 1)!.items.some((i) => i.type === 'millstone')).toBe(true);
    expect(planInterior(TOWER, 1)!.items.some((i) => i.type === 'telescope')).toBe(true);
    expect(planInterior(TOWER, 1)!.view).toBe(true);
    expect(planInterior(STADIUM, 1)!.open).toBe(true);
  });

  it('steps a stand up row by row, its stairs in half steps the Explorer can climb', () => {
    const plan = planInterior(STADIUM, 3)!;
    const left = plan.tiers![0]! as Extract<Tiers, { shape: 'line' }>;
    const z = 30;
    let last = 0;
    // Walking up the stand from its front, every step is one a walker can take.
    for (let x = left.x1 + 0.5; x > 0.5; x -= 0.1) {
      const y = floorAt(plan, x, left.aisles[1]!);
      expect(y - last).toBeLessThanOrEqual(WALKER.climb);
      last = y;
    }
    expect(last).toBeCloseTo(left.rows * left.rise);
    // Off the stairs, the rows are a full step each.
    expect(floorAt(plan, left.x1 - 0.1, z)).toBeCloseTo(left.rise);
    expect(floorAt(plan, left.x1 - left.run - 0.1, z)).toBeCloseTo(left.rise * 2);
    expect(floorAt(plan, plan.width / 2, plan.depth / 2)).toBe(0);
  });

  it('seats people on the stands at their row’s height, and leaves seats free for the Explorer', () => {
    const plan = planInterior(CIRCUS, 5)!;
    const seated = plan.people.filter((p) => p.seat !== null);
    expect(seated.length).toBeGreaterThan(10);
    for (const p of seated) {
      expect(p.y).toBeCloseTo(floorAt(plan, p.x, p.z), 5);
      expect(p.seat! - p.y).toBeCloseTo(TIER_SEAT);
    }
    const seat = plan.spots.find((s) => s.kind === 'sit')!;
    expect(floorAt(plan, seat.x, seat.z)).toBeGreaterThan(0);
    expect(spotAt(plan, seat.x, seat.z)).toBe(seat);
    expect(plan.fans!.length).toBeGreaterThan(200);
    // The way in from the door is flat to the ring, and the ring is the artistes' alone.
    expect(floorAt(plan, plan.door.x, 4)).toBe(0);
    expect(interiorHits(plan, plan.door.x, 4, 0.3)).toBe(false);
    const show = plan.show!;
    if (show.kind !== 'circus') throw new Error('no ring');
    expect(interiorHits(plan, show.ring.x, show.ring.z, 0.3)).toBe(true);
  });

  it('lays every seat of a round stand on its own row, facing the ring', () => {
    const plan = planInterior(CIRCUS, 5)!;
    const t = plan.tiers![0]!;
    const seats = tierSeats(t);
    expect(seats.length).toBeGreaterThan(300);
    for (const s of seats.slice(0, 50)) {
      expect(floorAt(plan, s.x, s.z)).toBeCloseTo(s.y, 5);
      if (t.shape !== 'round') continue;
      const toRing = Math.atan2(t.cx - s.x, t.cz - s.z);
      expect(Math.abs(Math.sin(toRing - s.yaw))).toBeLessThan(1e-6);
    }
  });

  it('keeps skaters inside the rink’s boards except at its gate', () => {
    const plan = planInterior(RINK, 2)!;
    const show = plan.show!;
    if (show.kind !== 'skating') throw new Error('no ice');
    const ice = show.ice;
    expect(onIce(ice, (ice.x0 + ice.x1) / 2, (ice.z0 + ice.z1) / 2)).toBe(true);
    expect(onIce(ice, ice.x0 + 0.2, ice.z0 + 0.2)).toBe(false);
    expect(hitsBoards(ice, ice.x0, (ice.z0 + ice.z1) / 2, 0.3)).toBe(true);
    expect(hitsBoards(ice, (ice.gate[0] + ice.gate[1]) / 2, ice.z0, 0.3)).toBe(false);
  });
});

describe('skating', () => {
  const walker = (): WalkerState => ({
    x: 0,
    z: 0,
    y: 0,
    vx: 0,
    vz: 0,
    vy: 0,
    facing: 0,
    surface: 'deck',
  });
  const free = () => false;
  const up = () => ({ x: 0, z: 1 });

  it('pushes off and builds speed, then glides on when let go', () => {
    const w = walker();
    const s = createSkate();
    for (let k = 0; k < 240; k++)
      stepSkater(w, s, { forward: 1, right: 0, run: false, yaw: 0 }, 1 / 60, free, up);
    const fast = Math.hypot(s.vx, s.vz);
    expect(fast).toBeGreaterThan(SKATE.top * 0.9);
    expect(w.z).toBeGreaterThan(8);
    for (let k = 0; k < 60; k++)
      stepSkater(w, s, { forward: 0, right: 0, run: false, yaw: 0 }, 1 / 60, free, up);
    // A second's glide loses little.
    expect(Math.hypot(s.vx, s.vz)).toBeGreaterThan(fast * 0.85);
  });

  it('carves round rather than turning on the spot, and stops when pushed against', () => {
    const w = walker();
    const s = createSkate();
    for (let k = 0; k < 240; k++)
      stepSkater(w, s, { forward: 1, right: 0, run: false, yaw: 0 }, 1 / 60, free, up);
    // Asked to go right (-x): the heading swings round over several frames.
    stepSkater(w, s, { forward: 0, right: 1, run: false, yaw: 0 }, 1 / 60, free, up);
    const heading = Math.atan2(s.vx, s.vz);
    expect(Math.abs(heading)).toBeGreaterThan(0.01);
    expect(Math.abs(heading)).toBeLessThan(0.2);
    expect(s.lean).not.toBe(0);
    for (let k = 0; k < 120; k++)
      stepSkater(
        w,
        s,
        { forward: -1, right: 0, run: false, yaw: Math.atan2(s.vx, s.vz) },
        1 / 60,
        free,
        up,
      );
    expect(Math.hypot(s.vx, s.vz)).toBeLessThan(1.5);
  });

  it('bounces off the boards', () => {
    const w = walker();
    const s = createSkate();
    s.vz = 4;
    const wall = (_x: number, z: number) => z > 0.05;
    stepSkater(w, s, { forward: 0, right: 0, run: false, yaw: 0 }, 1 / 60, wall, () => ({
      x: 0,
      z: -1,
    }));
    expect(s.vz).toBeLessThan(0);
    expect(w.z).toBeLessThanOrEqual(0.05);
  });

  it('strides each skate out to the side in turn', () => {
    const a = skatePose(0.25, 1);
    const b = skatePose(0.75, 1);
    expect(a.spreadL!).toBeGreaterThan(a.spreadR!);
    expect(b.spreadR!).toBeGreaterThan(b.spreadL!);
    expect(a.lean).toBeGreaterThan(0.2);
  });
});

describe('football', () => {
  const pitch = { x0: 15, x1: 57, z0: 18, z1: 88 };
  const seeded = (seed: number) => {
    let a = seed;
    return () => {
      a = (a * 16807) % 2147483647;
      return (a - 1) / 2147483646;
    };
  };

  it('lines up two sides of eleven, a keeper each, the ball on the centre spot', () => {
    const m = createMatch(pitch);
    expect(m.players).toHaveLength(22);
    expect(m.players.filter((p) => p.role === 'gk')).toHaveLength(2);
    expect(m.ball.x).toBeCloseTo((pitch.x0 + pitch.x1) / 2);
    expect(m.owner).toBeGreaterThanOrEqual(0);
  });

  it('plays: the ball is passed about, shots are taken, and goals are scored', () => {
    const m = createMatch(pitch);
    const rand = seeded(7);
    const owners = new Set<number>();
    let goals = 0;
    for (let k = 0; k < 60 * 60 * 6; k++) {
      if (stepMatch(m, 1 / 60, rand) !== null) goals += 1;
      if (m.owner >= 0) owners.add(m.owner);
      // Everyone stays about the pitch.
      expect(m.ball.x).toBeGreaterThan(pitch.x0 - 3);
      expect(m.ball.x).toBeLessThan(pitch.x1 + 3);
    }
    expect(owners.size).toBeGreaterThan(8);
    expect(goals).toBeGreaterThan(0);
    expect(m.score[0] + m.score[1]).toBe(goals);
    expect(GOAL.height).toBeCloseTo(2.44);
  });
});
