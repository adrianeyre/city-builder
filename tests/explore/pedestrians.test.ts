/** Pedestrians in Explore: where they walk, crossing, stepping round things, budgets and looks. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseManifest } from '../../src/explore/manifest';
import { makePiece } from '../../src/explore/paths';
import {
  crosses,
  PEDESTRIANS,
  Pedestrians,
  walkLink,
  walkable,
  type PedestrianWorld,
} from '../../src/explore/pedestrians';
import {
  HELD_CHANCE,
  pedestrianLook,
  seeded,
  STREET_EXCLUDED,
  STREET_HELD,
} from '../../src/explore/pedestrianLook';
import { KERB_OFFSET } from '../../src/explore/parking';
import { BuildingKind, Density, tileIndex, type World } from '../../src/sim/world';
import { addLot } from '../sim/helpers';
import { cityOf, col, flat, M, paint, row, type TestCity } from './helpers';

/** A grid of streets lined with shops and homes. */
function town(): { world: World; t: TestCity } {
  const world = flat(30, 30, 3);
  paint(world, 'road', [...row(0, 29, 10), ...col(15, 0, 29), ...row(0, 29, 20)]);
  for (let x = 0; x < 30; x++)
    for (const y of [9, 11, 19, 21]) {
      if (x === 15) continue;
      addLot(world, x, y, 1, x % 3 === 0 ? BuildingKind.Commercial : BuildingKind.Residential);
      world.level[tileIndex(world, x, y)] = 2;
      world.density[tileIndex(world, x, y)] = Density.High;
    }
  return { world, t: cityOf(world) };
}

function worldOf(
  t: TestCity,
  blocked: (x: number, z: number, y: number, r: number) => boolean = () => false,
): PedestrianWorld {
  return {
    surfaceAt: (x, z, y, climb) => t.move.surfaceAt(x, z, y, climb),
    blocked: (x, z, y, r) => t.obstacles.hits(x, z, y, r, 'walker') || blocked(x, z, y, r),
  };
}

const VIEW = { x: 15.5 * M, z: 10.5 * M, fx: 1, fz: 0 };

/** Distance from the road centre line of a straight piece's tile, across the way it runs. */
function acrossRoad(p: Pedestrians['people'][number], width: number): number | null {
  const piece = p.piece;
  if (piece.from === piece.to || (piece.from + 2) % 4 !== piece.to) return null;
  const tx = piece.tile % width;
  const ty = Math.floor(piece.tile / width);
  return piece.from % 2 === 1 ? Math.abs(p.z - (ty + 0.5) * M) : Math.abs(p.x - (tx + 0.5) * M);
}

describe('pedestrians', () => {
  it('walk only beside roads on the ground: never motorways or road Tunnels', () => {
    const world = flat(8);
    paint(world, 'road', row(0, 3, 2));
    paint(world, 'motorway', [...row(4, 7, 2), ...row(4, 7, 3)]);
    paint(world, 'roadTunnel', [[1, 2]]);
    const t = cityOf(world);
    expect(walkable(t.city, tileIndex(world, 0, 2))).toBe(true);
    expect(walkable(t.city, tileIndex(world, 5, 2))).toBe(false);
    expect(walkable(t.city, tileIndex(world, 0, 5))).toBe(false);
    expect(walkLink(t.city, tileIndex(world, 3, 2), 1)).toBe(false);
    expect(walkLink(t.city, tileIndex(world, 2, 2), 1)).toBe(true);
  });

  it('keep to the pavements, within budget, and stand on the kerb', () => {
    const { world, t } = town();
    const peds = new Pedestrians(t.city, 11);
    const w = worldOf(t);
    let onPavement = 0;
    for (let k = 0; k < 60 * 30; k++) {
      peds.update(1 / 60, VIEW, w, []);
      expect(peds.people.length).toBeLessThanOrEqual(PEDESTRIANS.budgets[0]!);
      for (const p of peds.people) {
        const i = Math.floor(p.z / M) * 30 + Math.floor(p.x / M);
        // Within the road's tile (or a step over its edge on a corner).
        expect(Math.hypot(p.x - VIEW.x, p.z - VIEW.z)).toBeLessThanOrEqual(
          PEDESTRIANS.despawn + 0.1,
        );
        if (p.crossing) continue;
        expect(world.road[i]).toBe(1);
        const a = acrossRoad(p, 30);
        if (a === null) continue;
        onPavement += 1;
        expect(a).toBeGreaterThan(
          PEDESTRIANS.pavement - PEDESTRIANS.jitter - PEDESTRIANS.inMax - 0.01,
        );
        expect(a).toBeLessThan(
          PEDESTRIANS.pavement + PEDESTRIANS.jitter + PEDESTRIANS.outMax + 0.01,
        );
        // On the ground (or the kerb), never floating or sunk.
        expect(Math.abs(p.y - t.city.groundHeight(p.x, p.z))).toBeLessThan(0.6);
      }
    }
    expect(peds.people.length).toBeGreaterThan(8);
    expect(onPavement).toBeGreaterThan(1000);
  });

  it('there are none on empty roads, and more by shops than by homes', () => {
    const empty = flat(30, 30, 3);
    paint(empty, 'road', row(0, 29, 10));
    expect(new Pedestrians(cityOf(empty).city, 1).target(15 * M, 10 * M)).toBe(0);
    const street = (kind: number): number => {
      const w = flat(30, 30, 3);
      paint(w, 'road', row(0, 29, 10));
      for (let x = 0; x < 30; x++) addLot(w, x, 9, 1, kind);
      return new Pedestrians(cityOf(w).city, 1).target(15 * M, 10 * M);
    };
    expect(street(BuildingKind.Commercial)).toBeGreaterThan(street(BuildingKind.Residential));
    expect(street(BuildingKind.Residential)).toBeGreaterThan(street(BuildingKind.Industrial));
  });

  it('each quality tier has its budget, and lowering it sends the furthest away', () => {
    const { t } = town();
    const peds = new Pedestrians(t.city, 5);
    peds.update(1 / 60, VIEW, worldOf(t), []);
    expect(peds.people.length).toBe(peds.target(VIEW.x, VIEW.z));
    expect(peds.people.length).toBeGreaterThan(PEDESTRIANS.budgets[3]!);
    peds.setBudget(PEDESTRIANS.budgets[3]!, VIEW);
    expect(peds.people.length).toBe(PEDESTRIANS.budgets[3]);
    for (let k = 0; k < 600; k++) peds.update(1 / 60, VIEW, worldOf(t), []);
    expect(peds.people.length).toBeLessThanOrEqual(PEDESTRIANS.budgets[3]!);
  });

  it('later arrivals appear out of the camera view, in range; those far off go', () => {
    const { t } = town();
    const peds = new Pedestrians(t.city, 9);
    const w = worldOf(t);
    peds.update(1 / 60, VIEW, w, []);
    const first = new Set(peds.people.map((p) => p.id));
    // Thin them out so more arrive.
    peds.setBudget(4, VIEW);
    peds.setBudget(PEDESTRIANS.budgets[0]!, VIEW);
    for (let k = 0; k < 60 * 10; k++) peds.update(1 / 60, VIEW, w, []);
    const late = peds.people.filter((p) => !first.has(p.id));
    expect(late.length).toBeGreaterThan(3);
    // Moving the camera far away sends everyone home.
    peds.update(1 / 60, { ...VIEW, x: 15.5 * M, z: 29 * M + 200 }, w, []);
    expect(peds.people.every((p) => Math.hypot(p.x - 15.5 * M, p.z - 29 * M - 200) <= 100)).toBe(
      true,
    );
  });

  it('the same city and seed walk the same people the same way', () => {
    const run = (): string => {
      const { t } = town();
      const peds = new Pedestrians(t.city, 21);
      for (let k = 0; k < 300; k++) peds.update(1 / 60, VIEW, worldOf(t), []);
      return JSON.stringify(peds.people.map((p) => [p.id, p.seed, p.x.toFixed(3), p.z.toFixed(3)]));
    };
    expect(run()).toEqual(run());
  });

  it('cross where they turn away from their side, pass a side road, or turn round', () => {
    const { world, t } = town();
    const W = world.width;
    // On the east-west road, heading east (+x, from the west side 3 to east 1).
    const tile = tileIndex(world, 5, 10);
    const left = makePiece(W, tile, 3, 1, 3.5);
    expect(crosses(t.city, left)).toBe(false);
    // The crossroads at (15, 10): a road joins on both sides, so straight on crosses it.
    const cross = tileIndex(world, 15, 10);
    expect(crosses(t.city, makePiece(W, cross, 3, 1, 3.5))).toBe(true);
    // Heading east on the left (north) pavement: left (north) stays on it; right crosses.
    expect(crosses(t.city, makePiece(W, cross, 3, 0, 3.5))).toBe(false);
    expect(crosses(t.city, makePiece(W, cross, 3, 2, 3.5))).toBe(true);
    // On the right-hand pavement it is the other way about.
    expect(crosses(t.city, makePiece(W, cross, 3, 2, -3.5))).toBe(false);
    expect(crosses(t.city, makePiece(W, cross, 3, 0, -3.5))).toBe(true);
    // Turning round at a dead end.
    expect(crosses(t.city, makePiece(W, tile, 3, 3, 3.5))).toBe(true);
  });

  it('wait at the kerb while traffic is near, then cross; traffic brakes for them out there', () => {
    const { world, t } = town();
    const peds = new Pedestrians(t.city, 4);
    peds.budget = 0;
    peds.update(1 / 60, VIEW, worldOf(t), []);
    // Place one at the crossroads, about to cross the side road.
    const piece = makePiece(world.width, tileIndex(world, 15, 10), 3, 1, 3.5);
    peds.people.push({
      id: 999,
      seed: 1,
      pace: 1.4,
      piece,
      s: 0,
      step: 0,
      stepTarget: 0,
      speed: 0,
      x: piece.xs[0]!,
      y: 0,
      z: piece.zs[0]!,
      yaw: Math.PI / 2,
      moved: 0,
      crossing: true,
      waited: 0,
      stuck: 0,
    });
    const car = { x: 15.5 * M, z: 10.5 * M - 1.56 };
    for (let k = 0; k < 60 * 3; k++) peds.update(1 / 60, VIEW, worldOf(t), [car]);
    const p = peds.people.find((q) => q.id === 999)!;
    expect(p.s).toBe(0);
    expect(peds.crossingHazards()).toEqual([]);
    // Traffic gone: across it goes, and is a hazard while out in the road.
    peds.update(1 / 60, VIEW, worldOf(t), []);
    peds.update(1 / 60, VIEW, worldOf(t), []);
    expect(p.s).toBeGreaterThan(0);
    expect(peds.crossingHazards().map((h) => h.r)).toEqual([0.35]);
    // Never more than `maxWait` at the kerb, even if traffic never clears.
    const stuck = new Pedestrians(t.city, 4);
    stuck.budget = 0;
    stuck.update(1 / 60, VIEW, worldOf(t), []);
    stuck.people.push({ ...p, s: 0, crossing: true, waited: 0, speed: 0 });
    for (let k = 0; k < 60 * (PEDESTRIANS.maxWait + 2); k++)
      stuck.update(1 / 60, VIEW, worldOf(t), [car]);
    expect(stuck.people[0]!.s).toBeGreaterThan(0);
  });

  it('step out round a car parked half up on the pavement, and on past it', () => {
    const world = flat(20, 6, 99);
    paint(world, 'road', row(0, 19, 2));
    const t = cityOf(world);
    // A car parked on the north kerb, which an eastbound person on the left pavement walks.
    const car = { x: 10 * M, z: 2.5 * M - KERB_OFFSET, length: 4.3, width: 1.8 };
    const inCar = (x: number, z: number, r: number): boolean =>
      Math.abs(x - car.x) <= car.length / 2 + r && Math.abs(z - car.z) <= car.width / 2 + r;
    const peds = new Pedestrians(t.city, 2);
    peds.budget = 0;
    const w = worldOf(t, (x, z, _y, r) => inCar(x, z, r));
    const view = { x: 9 * M, z: 2.5 * M, fx: 1, fz: 0 };
    peds.update(1 / 60, view, w, []);
    const piece = makePiece(world.width, tileIndex(world, 8, 2), 3, 1, 3.5);
    peds.people.push({
      id: 500,
      seed: 3,
      pace: 1.4,
      piece,
      s: 0,
      step: 0,
      stepTarget: 0,
      speed: 1.4,
      x: piece.xs[0]!,
      y: 0,
      z: piece.zs[0]!,
      yaw: Math.PI / 2,
      moved: 0,
      crossing: false,
      waited: -1,
      stuck: 0,
    });
    const p = peds.people[0]!;
    let maxStep = 0;
    for (let k = 0; k < 60 * 40 && p.x < car.x + 6; k++) {
      peds.update(1 / 60, view, w, []);
      expect(inCar(p.x, p.z, 0.1)).toBe(false);
      maxStep = Math.max(maxStep, p.step);
    }
    expect(p.x).toBeGreaterThan(car.x + 6);
    // It stepped out towards the verge (north, away from the road) to get by.
    expect(maxStep).toBeGreaterThan(0.4);
  });
});

describe('pedestrian looks', () => {
  const art = parseManifest(
    JSON.parse(readFileSync('public/explore/manifest.json', 'utf8')) as unknown,
  ).explorer;

  it('are drawn from the art, with no bags, heavy neckwear or work headwear', () => {
    let held = 0;
    const N = 600;
    for (let n = 0; n < N; n++) {
      const look = pedestrianLook(art, seeded(n * 7919 + 1));
      const figure = art.figures.find((f) => f.id === look.figure);
      expect(figure).toBeDefined();
      expect(art.hair.some((h) => h.id === look.hairStyle && look.figure in h.files)).toBe(true);
      expect(art.skinTones).toContain(look.skin);
      expect(art.hairColours).toContain(look.hair);
      for (const [slot, s] of Object.entries(look.slots)) {
        expect(art.palette).toContain(s.colour);
        if (s.style === null) continue;
        expect(art.slots[slot as keyof typeof art.slots].some((x) => x.id === s.style)).toBe(true);
        expect(STREET_EXCLUDED.has(`${slot}-${s.style}`)).toBe(false);
      }
      for (const slot of ['top', 'bottom', 'shoes'] as const)
        expect(look.slots[slot].style).not.toBeNull();
      if (look.held !== null) {
        held += 1;
        expect(STREET_HELD).toContain(look.held);
      }
    }
    expect(held / N).toBeGreaterThan(HELD_CHANCE - 0.07);
    expect(held / N).toBeLessThan(HELD_CHANCE + 0.07);
  });

  it('differ from person to person, and follow from the seed', () => {
    const looks = new Set<string>();
    for (let n = 0; n < 50; n++) looks.add(JSON.stringify(pedestrianLook(art, seeded(n + 1))));
    expect(looks.size).toBe(50);
    expect(pedestrianLook(art, seeded(42))).toEqual(pedestrianLook(art, seeded(42)));
  });
});
