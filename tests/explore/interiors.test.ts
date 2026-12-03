/** Rooms inside Buildings: every Building with walls has one, furnished, peopled and usable. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildingName,
  interiorHits,
  interiorKind,
  itemExtent,
  planInterior,
  spotAt,
} from '../../src/explore/interiors';

const manifest = JSON.parse(readFileSync('public/explore/manifest.json', 'utf8')) as {
  models: Record<string, unknown>;
};
const frames = Object.keys(manifest.models).filter(
  (f) => f.startsWith('buildings/') && f.includes('_l1_'),
);

describe('interiors', () => {
  it('gives the Nightclub a club with a dance floor, a bar and people dancing', () => {
    const plan = planInterior('buildings/nightclub_l1_2x2_a', 1)!;
    expect(plan.kind).toBe('club');
    expect(plan.mood).toBe('party');
    expect(plan.name).toBe('Nightclub');
    expect(plan.items.some((i) => i.type === 'dancefloor')).toBe(true);
    expect(plan.items.some((i) => i.type === 'bar')).toBe(true);
    expect(plan.people.length).toBeGreaterThan(6);
    expect(plan.spots.map((s) => s.kind)).toEqual(
      expect.arrayContaining(['dance', 'buy', 'sit', 'exit']),
    );
  });

  it('names Buildings for the prompt', () => {
    expect(buildingName('buildings/firestation_l1_2x2_a')).toBe('Fire station');
    expect(buildingName('buildings/library_l1_2x2_a')).toBe('Library');
  });

  it('leaves the open-air places (parks, pitches) to be walked round', () => {
    expect(interiorKind('buildings/smallpark_l1_1x1_a')).toBeNull();
    expect(interiorKind('buildings/cricket_l1_4x4_a')).toBeNull();
    expect(interiorKind('roads/road_l1_1x1_m05')).toBeNull();
  });

  it('plans every Building with walls: the same each time, everyone and everything inside', () => {
    let rooms = 0;
    for (const frame of frames) {
      const plan = planInterior(frame, 7);
      if (!plan) continue;
      rooms += 1;
      expect(planInterior(frame, 7)).toEqual(plan);
      expect(plan.spots.some((s) => s.kind === 'exit')).toBe(true);
      // Something to do besides leaving, and somebody there.
      expect(plan.spots.filter((s) => s.kind !== 'exit').length, frame).toBeGreaterThan(0);
      expect(plan.people.length, frame).toBeGreaterThan(0);
      for (const it of plan.items) {
        const e = itemExtent(it);
        expect(it.x - e.x / 2, frame).toBeGreaterThanOrEqual(0);
        expect(it.x + e.x / 2, frame).toBeLessThanOrEqual(plan.width + 1e-6);
        expect(it.z + e.z / 2, frame).toBeLessThanOrEqual(plan.depth + 1e-6);
      }
      // The way in is clear: the Explorer arrives just inside the door.
      expect(interiorHits(plan, plan.door.x, 2.4, 0.3), frame).toBe(false);
      expect(spotAt(plan, plan.door.x, 1.2)?.kind, frame).toBe('exit');
      // Nobody stands inside the furniture (seated people sit in their seats).
      for (const person of plan.people) {
        if (person.seat !== null || person.y > 0) continue;
        expect(interiorHits(plan, person.x, person.z, 0.15), `${frame} person`).toBe(false);
      }
    }
    expect(rooms).toBeGreaterThan(80);
  });

  it('keeps walkers inside the walls', () => {
    const plan = planInterior('buildings/shop_l1_1x1_a', 3)!;
    expect(interiorHits(plan, -1, 5, 0.3)).toBe(true);
    expect(interiorHits(plan, plan.width / 2, plan.depth + 1, 0.3)).toBe(true);
    expect(interiorHits(plan, plan.width / 2, -0.5, 0.3)).toBe(true);
  });
});
