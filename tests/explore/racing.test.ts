/**
 * Horse racing (`racing.ts`): the course round a racecourse's ring of turf, and a race meeting's
 * line-up, two-lap race and trot back to the start.
 */
import { describe, expect, it } from 'vitest';
import { courseAt, courseFromRing, Race, RACE } from '../../src/explore/racing';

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
