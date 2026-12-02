/**
 * Effects in Explore (#115): every source the map view shows has one in Explore, sources are
 * culled by distance, the particles keep to their budget, and rubble is placed on rubble tiles.
 */
import { describe, expect, it } from 'vitest';
import { City3D } from '../../src/explore/city';
import {
  ADDITIVE,
  chimneyTops,
  effectSources,
  floodedTiles,
  lookOf,
  MAX_PARTICLES,
  monsterTile,
  ParticleSim,
  sourceInRange,
  type EffectSource,
  type Viewpoint,
} from '../../src/explore/effects';
import { cityPlacements } from '../../src/explore/placements';
import { BuildingKind } from '../../src/sim/world';
import { boxTriangles, flat, M } from './helpers';
import type { World } from '../../src/sim/world';

function lot(w: World, x: number, y: number, kind: number, size = 1): void {
  for (let dy = 0; dy < size; dy++)
    for (let dx = 0; dx < size; dx++) {
      const i = (y + dy) * w.width + x + dx;
      w.building[i] = kind;
      w.lot[i] = y * w.width + x + 1;
      w.lotSize[i] = size;
      w.lotDepth[i] = size;
    }
}

const view = (x: number, z: number, fx = 0, fz = 1): Viewpoint => ({ x, y: 1.6, z, fx, fz });

describe('effect sources', () => {
  it('puts a fire on each burning tile, smoke on working industry and smoking plants, and sparks on failed plants', () => {
    const w = flat(12);
    lot(w, 1, 1, BuildingKind.Industrial);
    lot(w, 3, 1, BuildingKind.Industrial); // unpowered: no smoke, as on the map
    lot(w, 5, 5, BuildingKind.PowerPlant, 4); // coal: smokes
    lot(w, 0, 8, BuildingKind.PowerPlant, 4); // failed
    lot(w, 8, 1, BuildingKind.Residential);
    w.powered[1 * 12 + 1] = 1;
    w.fire[1 * 12 + 8] = 5;
    for (let y = 8; y < 12; y++) for (let x = 0; x < 4; x++) w.outage[y * 12 + x] = 1;
    const sources = effectSources(new City3D(w));
    const kinds = sources.map((s) => `${s.kind}@${s.tile}`).sort();
    expect(kinds).toEqual(
      [
        `chimney@${1 * 12 + 1}`,
        `chimney@${5 * 12 + 5}`,
        `fire@${1 * 12 + 8}`,
        `sparks@${8 * 12}`,
      ].sort(),
    );
    const fire = sources.find((s) => s.kind === 'fire')!;
    expect(fire.x).toBeCloseTo(8.5 * M);
    expect(fire.z).toBeCloseTo(1.5 * M);
  });

  it("uses the model's chimney tops when the scene knows them, and the burning Building's height", () => {
    const w = flat(8);
    lot(w, 2, 2, BuildingKind.Industrial);
    w.powered[2 * 8 + 2] = 1;
    w.fire[5 * 8 + 5] = 3;
    lot(w, 5, 5, BuildingKind.Residential);
    const shapes = new Map([
      [
        2 * 8 + 2,
        {
          chimneys: [
            { x: 1, y: 20, z: 2 },
            { x: 3, y: 18, z: 4 },
          ],
          height: 20,
        },
      ],
      [5 * 8 + 5, { chimneys: [], height: 14 }],
    ]);
    const sources = effectSources(new City3D(w), (l) => shapes.get(l) ?? null);
    const chimneys = sources.filter((s) => s.kind === 'chimney');
    expect(chimneys.map((c) => [c.x, c.y, c.z])).toEqual([
      [1, 20, 2],
      [3, 18, 4],
    ]);
    expect(sources.find((s) => s.kind === 'fire')!.height).toBe(14);
  });

  it('a burning factory gives a fire, not chimney smoke as well', () => {
    const w = flat(6);
    lot(w, 2, 2, BuildingKind.Industrial);
    w.powered[2 * 6 + 2] = 1;
    w.fire[2 * 6 + 2] = 4;
    expect(effectSources(new City3D(w)).map((s) => s.kind)).toEqual(['fire']);
  });

  it('finds the chaos monster only while it strikes, and every flooded tile', () => {
    expect(monsterTile([{ type: 'monster', phase: 'warning', x: 1, y: 2 }])).toBeNull();
    expect(
      monsterTile([
        { type: 'fire', phase: 'impact', x: 0, y: 0 },
        { type: 'monster', phase: 'impact', x: 4, y: 5 },
      ]),
    ).toEqual({ x: 4, y: 5 });
    const w = flat(4);
    w.flood[5] = 1;
    w.flood[6] = 1;
    expect(floodedTiles(w)).toEqual([5, 6]);
  });

  it('shows rubble tiles as the Rubble model', () => {
    const w = flat(4);
    lot(w, 1, 2, BuildingKind.Rubble);
    const rubble = cityPlacements(new City3D(w), 'summer').filter((p) =>
      p.frame.includes('rubble'),
    );
    expect(rubble).toHaveLength(1);
    expect(rubble[0]!.x).toBeCloseTo(1 * M);
    expect(rubble[0]!.z).toBeCloseTo(2 * M);
  });
});

describe('chimney tops', () => {
  it('finds each chimney standing above a roof', () => {
    const roof = boxTriangles(0, 0, 12, 12, 8);
    const a = boxTriangles(2, 2, 3, 3, 16);
    const b = boxTriangles(9, 9, 10, 10, 15.5);
    const tops = chimneyTops([...roof, ...a, ...b]);
    expect(tops).toHaveLength(2);
    expect(tops.map((t) => Math.round(t.x * 2) / 2).sort()).toEqual([2.5, 9.5]);
    expect(tops[0]!.y).toBe(16);
  });

  it('gives the middle of a flat roof when nothing stands out', () => {
    const tops = chimneyTops(boxTriangles(0, 0, 20, 10, 6));
    expect(tops).toHaveLength(1);
    expect(tops[0]!.x).toBeCloseTo(10, 0);
    expect(tops[0]!.z).toBeCloseTo(5, 0);
  });
});

describe('particles', () => {
  const fire: EffectSource = { kind: 'fire', x: 0, y: 0, z: 50, radius: 5, height: 10, tile: 0 };
  const chimney: EffectSource = {
    kind: 'chimney',
    x: 0,
    y: 20,
    z: 60,
    radius: 1,
    height: 0,
    tile: 1,
  };
  const sparks: EffectSource = { kind: 'sparks', x: 5, y: 3, z: 40, radius: 2, height: 0, tile: 2 };

  it('emits from sources in range only', () => {
    expect(sourceInRange(fire, view(0, 0), 100)).toBe(true);
    expect(sourceInRange(fire, view(0, 0), 40)).toBe(false);
    // Well behind the camera, it is culled; close behind, it still emits.
    expect(sourceInRange(fire, view(0, 200, 0, 1), 400)).toBe(false);
    expect(sourceInRange(fire, view(0, 80, 0, 1), 400)).toBe(true);
    const far = new ParticleSim(1);
    for (let k = 0; k < 60; k++) far.update(1 / 30, [fire, chimney], view(0, -1000), 200);
    expect(far.count).toBe(0);
  });

  it('fires flame, glow, embers and smoke; chimneys smoke; failed plants spark', () => {
    const sim = new ParticleSim(3);
    const kinds = new Set<string>();
    for (let k = 0; k < 180; k++) {
      sim.update(1 / 30, [fire, chimney, sparks], view(0, 0), 300);
      for (const p of sim.particles) kinds.add(p.kind);
    }
    for (const k of ['flame', 'glow', 'ember', 'soot', 'smoke', 'spark'] as const)
      expect(kinds.has(k), k).toBe(true);
    // Smoke rises and the breeze takes it downwind.
    const smoke = sim.particles.filter((p) => p.kind === 'smoke');
    expect(Math.max(...smoke.map((p) => p.y))).toBeGreaterThan(chimney.y + 5);
  });

  it('keeps to its budget however many sources there are', () => {
    const many: EffectSource[] = Array.from({ length: 200 }, (_, k) => ({
      ...fire,
      x: (k % 20) * 10,
      z: Math.floor(k / 20) * 10 + 10,
      tile: k,
    }));
    const sim = new ParticleSim(5);
    for (let k = 0; k < 90; k++) sim.update(1 / 30, many, view(100, 0), 500);
    expect(sim.count).toBeLessThanOrEqual(MAX_PARTICLES);
    expect(sim.count).toBeGreaterThan(MAX_PARTICLES * 0.9);
  });

  it('is repeatable for a seed, and still when no time passes (reduced motion)', () => {
    const run = (): number[] => {
      const sim = new ParticleSim(9);
      for (let k = 0; k < 40; k++) sim.update(1 / 30, [fire, chimney], view(0, 0), 300);
      return sim.particles.map((p) => p.x + p.y + p.z);
    };
    expect(run()).toEqual(run());
    const sim = new ParticleSim(9);
    for (let k = 0; k < 40; k++) sim.update(1 / 30, [fire], view(0, 0), 300);
    const before = sim.particles.map((p) => [p.x, p.y, p.z, p.age]);
    sim.update(0, [fire], view(0, 0), 300);
    expect(sim.particles.map((p) => [p.x, p.y, p.z, p.age])).toEqual(before);
  });

  it('gives every particle a sensible look through its life', () => {
    const sim = new ParticleSim(2);
    for (let k = 0; k < 200; k++) sim.update(1 / 30, [fire, chimney, sparks], view(0, 0), 300);
    for (const p of sim.particles) {
      const look = lookOf(p);
      expect(look.size).toBeGreaterThan(0);
      expect(look.a).toBeGreaterThanOrEqual(0);
      expect(look.a).toBeLessThanOrEqual(1);
      if (!ADDITIVE.has(p.kind))
        for (const c of [look.r, look.g, look.b]) expect(c).toBeLessThanOrEqual(1);
    }
    // Flames start hot and yellow, and redden as they burn out.
    const flame = { kind: 'flame', age: 0.05, life: 1, size0: 3, size1: 1 } as never;
    const old = { kind: 'flame', age: 0.9, life: 1, size0: 3, size1: 1 } as never;
    const a = lookOf(flame);
    const b = lookOf(old);
    expect(a.g / a.r).toBeGreaterThan(b.g / b.r);
  });
});
