/**
 * Tunnels in Explore (ADR-0013): through a hill several tiles deep, laid the way a player drags
 * them (from one entrance's tile to the other's), between entrances at different levels; walked,
 * driven and used by traffic from one end to the other, flat at the mouths, and open to the eye
 * through the portal's arch.
 */
import { Color, Group, Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { createVehicle, stepVehicle, VEHICLE_SPECS } from '../../src/explore/driving';
import { cityPlacements, tunnelFrame } from '../../src/explore/placements';
import {
  openingTop,
  portalEdges,
  PORTAL_KIND,
  PORTAL_OPENING,
  PORTAL_REACH,
} from '../../src/explore/portal';
import { buildTerrain, createGroundMaterial } from '../../src/explore/scene/terrain';
import { roadLink, Traffic } from '../../src/explore/traffic';
import { ROCK_DEPTH, STEP_METRES } from '../../src/explore/units';
import { createWalker, FixedStep, stepWalker, type WalkInput } from '../../src/explore/walker';
import { tileIndex, type World } from '../../src/sim/world';
import { cityOf, flat, M, paint, row } from './helpers';

const EAST_RUN: WalkInput = { forward: 1, right: 0, run: true, yaw: Math.PI / 2 };
const ROW = 6;
/** The hill: columns 10 to 12, `HILL` steps high, with the road tunnel under row `ROW`. */
const HILL = 4;

/**
 * A long east-west road through a hill three tiles deep. The tunnel is dragged from the west
 * entrance's tile (9) to the east one's (13), as a player lays it, so it runs under both
 * entrances' tiles too. `eastLevel` raises the land east of the hill.
 */
function hill(eastLevel = 0): { world: World; t: ReturnType<typeof cityOf> } {
  const world = flat(24, 13, 5);
  for (let y = 0; y < 13; y++) {
    for (let x = 10; x <= 12; x++) world.elevation[tileIndex(world, x, y)] = HILL;
    for (let x = 13; x < 24; x++) world.elevation[tileIndex(world, x, y)] = eastLevel;
  }
  paint(world, 'road', [...row(0, 9, ROW), ...row(13, 23, ROW)]);
  paint(world, 'roadTunnel', row(9, 13, ROW));
  world.tunnelPortal[tileIndex(world, 9, ROW)] = 2;
  world.tunnelPortal[tileIndex(world, 13, ROW)] = 4;
  for (let i = 0; i < world.road.length; i++) if (world.road[i]) world.traffic[i] = 120;
  return { world, t: cityOf(world) };
}

describe('a tunnel dragged from one entrance to the other', () => {
  it('is a tunnel only under the rock: the entrances stay open road', () => {
    const { world, t } = hill();
    expect(t.city.tunnels.has(tileIndex(world, 9, ROW))).toBe(false);
    expect(t.city.tunnels.has(tileIndex(world, 13, ROW))).toBe(false);
    for (let x = 10; x <= 12; x++)
      expect(t.city.tunnels.get(tileIndex(world, x, ROW))?.mask).toBe(0b1010);
    expect(t.city.portalInto(tileIndex(world, 9, ROW))).toBe(tileIndex(world, 10, ROW));
    expect(t.city.portalInto(tileIndex(world, 13, ROW))).toBe(tileIndex(world, 12, ROW));
    // No tunnel model stands on the entrances' open road.
    const tunnels = cityPlacements(t.city, 'summer').filter((p) => p.kind === 'tunnel');
    expect(tunnels.map((p) => [p.tile % 24, p.frame])).toEqual(
      [10, 11, 12].map((x) => [x, tunnelFrame('road', 0b1010)]),
    );
  });

  it('links the road through: in at one entrance and out of the other', () => {
    const { world, t } = hill();
    const at = (x: number): number => tileIndex(world, x, ROW);
    expect(roadLink(t.city, at(9), 0, 1)).toBe(1);
    expect(roadLink(t.city, at(10), 1, 1)).toBe(1);
    expect(roadLink(t.city, at(12), 1, 1)).toBe(0);
    expect(roadLink(t.city, at(13), 0, 3)).toBe(1);
    expect(roadLink(t.city, at(10), 1, 3)).toBe(0);
  });

  it('is walked from one side of the hill to the other', () => {
    const { t } = hill();
    const w = createWalker(6.5 * M, (ROW + 0.5) * M, t.move);
    const clock = new FixedStep();
    let underground = false;
    for (let f = 0; f < 60 * 30; f++)
      clock.advance(1 / 60, (dt) => {
        stepWalker(w, EAST_RUN, t.move, dt);
        if (w.surface === 'tunnel') underground = true;
      });
    expect(underground).toBe(true);
    expect(w.x).toBeGreaterThan(15 * M);
    expect(w.y).toBeCloseTo(0, 5);
  });

  it('is driven in and out by the player', () => {
    const { t } = hill();
    const car = VEHICLE_SPECS.car;
    const v = createVehicle(5.5 * M, (ROW + 0.5) * M - 1.56, Math.PI / 2, t.move);
    const clock = new FixedStep();
    let underground = false;
    for (let f = 0; f < 60 * 20; f++)
      clock.advance(1 / 60, (dt) => {
        stepVehicle(v, { throttle: 0.6, brake: 0, steer: 0, handbrake: false }, t.move, car, dt);
        if (v.surface === 'tunnel') underground = true;
      });
    expect(underground).toBe(true);
    expect(v.x).toBeGreaterThan(15 * M);
    expect(v.y).toBeCloseTo(0, 5);
  });

  it('carries traffic in at one end and out of the other, both ways', () => {
    const { t } = hill();
    const traffic = new Traffic(t.city, 3);
    // Vehicles that have been in the tunnel, and which side of the hill they went in.
    const entered = new Map<number, 'west' | 'east'>();
    const through = new Set<string>();
    let wasUnder = new Map<number, boolean>();
    for (let k = 0; k < 60 * 300 && through.size < 2; k++) {
      // The Explorer stands on the hill, well away from the road.
      traffic.update(1 / 60, 11.5 * M, 1.5 * M, []);
      const now = new Map<number, boolean>();
      for (const v of traffic.vehicles) {
        const under = v.level === 1;
        now.set(v.id, under);
        if (under && wasUnder.get(v.id) === false)
          entered.set(v.id, v.x < 11.5 * M ? 'west' : 'east');
        const from = entered.get(v.id);
        if (!under && from && wasUnder.get(v.id) === true) {
          // Out of the far end, not back the way it came.
          const side = v.x < 11.5 * M ? 'west' : 'east';
          expect(side).not.toBe(from);
          expect(v.y).toBeCloseTo(0, 3);
          through.add(from);
        }
      }
      wasUnder = now;
    }
    expect([...through].sort()).toEqual(['east', 'west']);
  });
});

describe('the floor at a tunnel’s mouths', () => {
  it('meets each entrance’s road at its own level, with no step, between entrances at different levels', () => {
    const { world, t } = hill(1);
    const east = STEP_METRES;
    const z = (ROW + 0.5) * M;
    // Just inside each mouth, the floor is the entrance's level.
    expect(t.city.tunnelFloorAt(10 * M + 0.01, z)!.y).toBeCloseTo(0, 2);
    expect(t.city.tunnelFloorAt(13 * M - 0.01, z)!.y).toBeCloseTo(east, 2);
    // And it climbs evenly between them: a straight slope from one mouth to the other.
    for (let x = 10; x <= 12; x++) {
      const floor = t.city.tunnels.get(tileIndex(world, x, ROW))!.floor;
      expect(floor).toBeCloseTo((east * (x + 0.5 - 10)) / 3, 5);
    }
    let last = t.city.surfaceAt(9.5 * M, z, 0, 0.55)!.y;
    for (let x = 9.5 * M; x <= 13.5 * M; x += 0.1) {
      const s = t.city.surfaceAt(x, z, last, 0.55)!;
      expect(Math.abs(s.y - last)).toBeLessThan(0.02);
      last = s.y;
    }
    expect(last).toBeCloseTo(east, 5);
  });

  it('places the tunnel models on the same slope, meeting each mouth at the road’s level', () => {
    const { world, t } = hill(1);
    const pieces = cityPlacements(t.city, 'summer').filter((p) => p.kind === 'tunnel');
    const first = pieces.find((p) => p.tile === tileIndex(world, 10, ROW))!;
    const last = pieces.find((p) => p.tile === tileIndex(world, 12, ROW))!;
    expect(first.y).toBeCloseTo(0, 5);
    expect(last.y + last.sx * M).toBeCloseTo(STEP_METRES, 5);
  });

  it('walks up through a sloping tunnel without stopping at a step', () => {
    const { t } = hill(1);
    const w = createWalker(6.5 * M, (ROW + 0.5) * M, t.move);
    const clock = new FixedStep();
    for (let f = 0; f < 60 * 30; f++)
      clock.advance(1 / 60, (dt) => stepWalker(w, EAST_RUN, t.move, dt));
    expect(w.x).toBeGreaterThan(15 * M);
    expect(w.y).toBeCloseTo(STEP_METRES, 5);
  });
});

describe('the portal', () => {
  function terrain(world: World) {
    const { city } = cityOf(world);
    const material = createGroundMaterial({
      grassA: null,
      grassB: null,
      grassColour: new Color(0x55aa44),
      rock: null,
      waterNormal: null,
    });
    const group = new Group();
    buildTerrain(city, material, group);
    group.updateMatrixWorld(true);
    return { city, group };
  }

  it('leaves the rock open through the arch, so the tunnel is seen into and through', () => {
    const { world } = hill();
    const { group } = terrain(world);
    const z = (ROW + 0.5) * M;
    // Looking along the road from in front of the west entrance, through both portals.
    for (const [y, across] of [
      [1.5, 0],
      [4.5, 0],
      [2.5, PORTAL_OPENING.halfWidth - 0.3],
      [2.5, -(PORTAL_OPENING.halfWidth - 0.3)],
    ] as const) {
      const ray = new Raycaster(new Vector3(7 * M, y, z + across), new Vector3(1, 0, 0), 0, 8 * M);
      expect(ray.intersectObjects(group.children), `y ${y}, across ${across}`).toHaveLength(0);
    }
    // Beside the opening, the headwall is in the way.
    const wall = new Raycaster(new Vector3(7 * M, 2, z + 5), new Vector3(1, 0, 0), 0, 8 * M);
    const hit = wall.intersectObjects(group.children)[0]!;
    // The headwall's face stands a little proud of the rock.
    expect(hit.point.x).toBeCloseTo(10 * M - ROCK_DEPTH - 0.04, 3);
    const ground = (hit.object as Mesh).geometry.getAttribute('ground');
    expect(ground.getX(hit.face!.a)).toBe(PORTAL_KIND.ashlar);
  });

  it('is cut to the tunnel models’ own vault and covers the rock face up to three steps', () => {
    const { world, t } = hill();
    expect(openingTop(M / 2)).toBeCloseTo(PORTAL_OPENING.crown, 2);
    expect(openingTop(M / 2 - PORTAL_OPENING.halfWidth)).toBeCloseTo(PORTAL_OPENING.spring, 5);
    // The vault's sample next to the springing in the tunnel models: 0.46 m in, 3.94 m up.
    expect(openingTop(M / 2 - PORTAL_OPENING.halfWidth + 0.4588)).toBeCloseTo(3.94, 2);
    const edges = portalEdges(t.city);
    expect(edges.map((e) => [e.entrance % 24, e.steps, e.bored])).toEqual([
      [9, 3, true],
      [13, 3, true],
    ]);
    // The hill goes on either side of the road, as tall: the headwall reaches over it.
    expect(edges.every((e) => e.reach[0] === PORTAL_REACH && e.reach[1] === PORTAL_REACH)).toBe(
      true,
    );
    // Rock panels stand only above the headwall: one step of the four.
    const rocks = cityPlacements(t.city, 'summer').filter(
      (p) => p.kind === 'rock' && p.tile === tileIndex(world, 10, ROW),
    );
    expect(rocks.map((p) => p.y)).toEqual([3 * STEP_METRES]);
  });

  it('is a blind recess until a tunnel is bored behind it', () => {
    const { world } = hill();
    world.roadTunnel.fill(0);
    const { city, group } = terrain(world);
    expect(portalEdges(city).map((e) => e.bored)).toEqual([false, false]);
    const ray = new Raycaster(
      new Vector3(7 * M, 1.5, (ROW + 0.5) * M),
      new Vector3(1, 0, 0),
      0,
      8 * M,
    );
    const hit = ray.intersectObjects(group.children)[0]!;
    // The recess's dark back, a metre into the rock.
    expect(hit.point.x).toBeCloseTo(10 * M + 1, 3);
  });
});
