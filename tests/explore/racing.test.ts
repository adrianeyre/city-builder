/**
 * Horse racing (`racing.ts`): the course round a racecourse's ring of turf, a race meeting's
 * line-up, two-lap race and trot back to the start, and the gap in the outer rail to ride out by.
 */
import { describe, expect, it } from 'vitest';
import {
  chooseRailGap,
  courseAt,
  courseFrame,
  courseFromRing,
  inRailGap,
  Race,
  RACE,
  RAIL_GAP,
} from '../../src/explore/racing';

/** A ring of track `inner` to `outer` metres from (50, 40), as triangles. */
function ring(inner: number, outer: number, steps = 64): number[] {
  const out: number[] = [];
  for (let k = 0; k < steps; k++) {
    const a0 = (k / steps) * Math.PI * 2;
    const a1 = ((k + 1) / steps) * Math.PI * 2;
    const p = (r: number, a: number) => [50 + Math.sin(a) * r * 1.4, 40 + Math.cos(a) * r];
    const [i0, i1, o0, o1] = [p(inner, a0), p(inner, a1), p(outer, a0), p(outer, a1)];
    out.push(...i0!, ...o0!, ...o1!, ...i0!, ...o1!, ...i1!);
  }
  return out;
}

describe('the course', () => {
  const course = courseFromRing(ring(20, 27), 0.2)!;

  it('runs round the middle of the ring of turf, as wide as it', () => {
    expect(course).not.toBeNull();
    expect(course.width).toBeGreaterThan(6);
    expect(course.width).toBeLessThan(10);
    expect(course.y).toBeCloseTo(0.2);
    // Round an ellipse of radii about 33 and 23.5.
    expect(course.length).toBeGreaterThan(160);
    expect(course.length).toBeLessThan(190);
    for (let s = 0; s < course.length; s += 7) {
      const p = courseAt(course, s);
      const r = Math.hypot((p.x - 50) / 1.4, p.z - 40);
      expect(r).toBeGreaterThan(21);
      expect(r).toBeLessThan(26);
    }
  });

  it('puts the outside lanes further from the middle', () => {
    const inside = courseAt(course, 30, -2);
    const outside = courseAt(course, 30, 2);
    const r = (p: { x: number; z: number }) => Math.hypot((p.x - 50) / 1.4, p.z - 40);
    expect(r(outside)).toBeGreaterThan(r(inside));
  });

  it('is no course without a ring', () => {
    expect(courseFromRing([0, 0, 1, 0, 0, 1], 0)).toBeNull();
  });
});

describe('a race meeting', () => {
  const course = courseFromRing(ring(20, 27), 0)!;
  const horses = Array.from({ length: 9 }, (_, k) => ({ seed: k * 13 + 1, coat: 'bay' }));

  it('lines up, races two laps, trots back round and lines up again', () => {
    const race = new Race(course, horses, 5);
    const phases: string[] = [];
    let fastest = 0;
    for (let t = 0; t < 240 && race.races === 0; t += 1 / 30) {
      race.update(1 / 30);
      if (phases.at(-1) !== race.phase) phases.push(race.phase);
      for (const r of race.runners) fastest = Math.max(fastest, r.speed);
    }
    expect(phases).toEqual(['gate', 'race', 'back', 'gate']);
    expect(race.races).toBe(1);
    expect(fastest).toBeGreaterThan(RACE.slow);
    // Back at the start, every horse stood in its place.
    for (const r of race.runners) {
      expect(r.speed).toBe(0);
      expect(Math.abs(r.s)).toBeLessThan(RACE.row * 3 + 0.1);
    }
  });

  it('places every horse once, in the order they crossed the line', () => {
    const race = new Race(course, horses, 9);
    while (race.phase !== 'back') race.update(1 / 30);
    const places = race.runners.map((r) => r.place).sort((a, b) => a - b);
    expect(places).toEqual(horses.map((_, k) => k + 1));
  });

  it('keeps the horses in their lanes, across the track', () => {
    const race = new Race(course, horses, 2);
    const lanes = new Set(race.runners.map((r) => r.lane));
    expect(lanes.size).toBeGreaterThan(1);
    for (const r of race.runners) expect(Math.abs(r.lane)).toBeLessThan(course.width / 2);
  });
});

describe('the gap in the outer rail', () => {
  const course = courseFromRing(ring(20, 27), 0)!;
  const half = course.width / 2;
  /** Things every 0.5 m round the course `out` metres from its middle. */
  const round = (out: number, cut: boolean) =>
    Array.from({ length: Math.ceil(course.length / 0.5) }, (_, k) => {
      const p = courseAt(course, k * 0.5, out);
      return { x: p.x, z: p.z, cut };
    });
  // The ground the racecourse stands on: its ring runs out to about 33 by 24 metres round
  // (50, 40), so its long ends come nearest the edge.
  const bounds = { minX: 10, maxX: 90, minZ: 0, maxZ: 80 };

  it('knows where a point is round the course and how far out', () => {
    for (const [s, out] of [
      [10, 0],
      [60, 3],
      [120, -2.5],
    ] as const) {
      const p = courseAt(course, s, out);
      const f = courseFrame(course, p.x, p.z);
      expect(f.s).toBeCloseTo(s, 0);
      expect(f.out).toBeCloseTo(out, 1);
    }
  });

  it('is cut through the outer rail and the hedge, not the inner rail', () => {
    const things = [...round(half - 0.4, true), ...round(-half + 0.4, true)];
    const gap = chooseRailGap(course, things, bounds)!;
    expect(gap).not.toBeNull();
    expect(gap.half).toBe(RAIL_GAP.half);
    // Through the outer rail...
    expect(inRailGap(course, gap, { s: gap.s, out: half - 0.4 })).toBe(true);
    expect(inRailGap(course, gap, { s: gap.s, out: half + 2 })).toBe(true);
    // ...wide enough for a horse, and nowhere near the inner rail or the rest of the outer one.
    expect(inRailGap(course, gap, { s: gap.s + 2.5, out: half })).toBe(true);
    expect(inRailGap(course, gap, { s: gap.s, out: -half + 0.4 })).toBe(false);
    expect(inRailGap(course, gap, { s: gap.s + 10, out: half })).toBe(false);
  });

  it('opens where the way out is clear, nearest the edge of the ground', () => {
    // A wall all round outside the hedge but for one stretch: the gap is there.
    const opening = 40;
    const wall = round(half + RAIL_GAP.outside + 2, false).filter((t) => {
      const f = courseFrame(course, t.x, t.z);
      return Math.abs(f.s - opening) > 8;
    });
    const gap = chooseRailGap(course, [...round(half - 0.4, true), ...wall], bounds)!;
    expect(Math.abs(gap.s - opening)).toBeLessThan(4);
    // With nothing in the way anywhere, it is cut nearest the edge: the ring's long ends (x).
    const open = chooseRailGap(course, round(half - 0.4, true), bounds)!;
    const p = courseAt(course, open.s, half);
    expect(Math.min(p.x - bounds.minX, bounds.maxX - p.x)).toBeLessThan(
      Math.min(p.z - bounds.minZ, bounds.maxZ - p.z),
    );
  });

  it('is not cut where there is no way out', () => {
    const wall = round(half + RAIL_GAP.outside + 2, false);
    expect(chooseRailGap(course, [...round(half - 0.4, true), ...wall], bounds)).toBeNull();
  });

  it('runs round the course past its start', () => {
    const gap = { s: 1, half: 3, from: 2, to: 6 };
    expect(inRailGap(course, gap, { s: course.length - 1, out: 4 })).toBe(true);
    expect(inRailGap(course, gap, { s: course.length - 3, out: 4 })).toBe(false);
  });
});
