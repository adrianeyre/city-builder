/**
 * Vehicles and people at Buildings: the manifest's `props` (vehicles the player can take and drive)
 * and `actors` (people and riders moving round), where they end up in the world, how the open
 * vehicles are ridden, and how a mover follows its path.
 */
import { describe, expect, it } from 'vitest';
import { buildingMovers, CROWD_LOOKS, moverAt } from '../../src/explore/actors';
import { VEHICLE_SPECS, vehicleKind } from '../../src/explore/driving';
import { crowdLooks } from '../../src/explore/look';
import { parseManifest, type ModelEntry } from '../../src/explore/manifest';
import { buildingVehicles, Parking, PROP_ID_BASE, PROP_RADIUS } from '../../src/explore/parking';
import type { Placement } from '../../src/explore/placements';
import { GEAR, rideFor, ridePose, twoBone } from '../../src/explore/riding';
import { DEFAULT_BUILD } from '../../src/explore/scene/figure';
import { specFor } from '../../src/explore/scene/vehicles';
import { engineKind } from '../../src/explore/sound';
import { cityOf, flat, M } from './helpers';

const building = (frame: string, x: number, z: number, y = 0): Placement => ({
  frame,
  kind: 'building',
  x,
  y,
  z,
  yaw: 0,
  sx: 0,
  sz: 0,
  sy: 1,
  scale: 1,
  pivot: [0, 0],
  tile: 0,
  solid: true,
  walkerOnly: false,
});

const manifest = parseManifest({
  models: {
    'buildings/policestation_l1_2x2_a': {
      file: 'p.glb',
      bounds: [
        [0, 0, 0],
        [26, 18, 26],
      ],
      props: [
        { model: 'car-police', at: [20.8, 0.265, 6.5], yaw: Math.PI / 2 },
        { model: 'car-police', at: [20.8, 0.265, 11.6] },
        { at: [1, 2, 3] },
        { model: 'bad', at: [1, 2] },
      ],
    },
    'buildings/bmx_l1_3x3_a': {
      file: 'b.glb',
      bounds: [
        [0, 0, 0],
        [39, 5, 39],
      ],
      actors: [
        {
          kind: 'ride',
          model: 'bicycle-bmx',
          path: [
            [5, 0, 5],
            [30, 1.2, 5],
            [30, 0, 30],
            [5, 0, 30],
          ],
          loop: true,
          n: 3,
          speed: 5,
        },
        {
          kind: 'walk',
          path: [
            [2, 0, 2],
            [12, 0, 2],
          ],
          loop: false,
          n: 2,
          speed: 1.3,
        },
        {
          kind: 'ride',
          path: [
            [0, 0, 0],
            [1, 0, 1],
          ],
        },
        {
          kind: 'fly',
          path: [
            [0, 0, 0],
            [1, 0, 1],
          ],
        },
        { kind: 'walk', path: [[0, 0, 0]] },
      ],
    },
  },
});
const models: ReadonlyMap<string, ModelEntry> = manifest.models;

describe('vehicles at Buildings', () => {
  it('reads props and actors, skipping bad ones', () => {
    expect(models.get('buildings/policestation_l1_2x2_a')!.props).toEqual([
      { model: 'car-police', at: [20.8, 0.265, 6.5], yaw: Math.PI / 2 },
      { model: 'car-police', at: [20.8, 0.265, 11.6], yaw: 0 },
    ]);
    const actors = models.get('buildings/bmx_l1_3x3_a')!.actors!;
    expect(actors.map((a) => a.kind)).toEqual(['ride', 'walk']);
    expect(actors[0]).toMatchObject({ model: 'bicycle-bmx', n: 3, loop: true });
    expect(actors[1]).toMatchObject({ n: 2, loop: false });
  });

  it('parks them in the world where the Building stands, on its car park', () => {
    const vs = buildingVehicles(
      [building('buildings/policestation_l1_2x2_a', 10 * M, 4 * M, 2.6)],
      models,
    );
    expect(vs).toHaveLength(2);
    expect(vs[0]).toMatchObject({ model: 'car-police', kind: 'car', id: PROP_ID_BASE });
    expect(vs[0]!.x).toBeCloseTo(10 * M + 20.8);
    expect(vs[0]!.z).toBeCloseTo(4 * M + 6.5);
    expect(vs[0]!.y).toBeCloseTo(2.6 + 0.265);
    expect(vs[0]!.yaw).toBeCloseTo(Math.PI / 2);
    expect(vs[1]!.id).toBe(PROP_ID_BASE + 1);
  });

  it('keeps them parked near the Explorer, further out than kerbside cars, until taken', () => {
    const { city } = cityOf(flat(64));
    const vs = buildingVehicles([building('buildings/policestation_l1_2x2_a', 0, 0)], models);
    const parking = new Parking(city, 3, 60, vs);
    expect(parking.update(20, 10).added.map((v) => v.id)).toEqual(vs.map((v) => v.id));
    // Out of reach, they go; back, they return; a taken one stays gone.
    expect(parking.update(PROP_RADIUS + 60, 10).removed).toHaveLength(2);
    expect(parking.update(20, 10).added).toHaveLength(2);
    expect(parking.take(vs[0]!.id)?.model).toBe('car-police');
    parking.update(PROP_RADIUS + 60, 10);
    expect(parking.update(20, 10).added.map((v) => v.id)).toEqual([vs[1]!.id]);
  });

  it('knows every fleet kind, how it handles and what it sounds like', () => {
    expect(vehicleKind('bicycle-hire')).toBe('bicycle');
    expect(vehicleKind('moto-police-parked')).toBe('motorbike');
    expect(vehicleKind('gokart-red')).toBe('kart');
    expect(vehicleKind('golf-cart')).toBe('buggy');
    expect(vehicleKind('tractor-green')).toBe('tractor');
    expect(vehicleKind('fire-engine-aerial')).toBe('truck');
    expect(vehicleKind('van-ambulance')).toBe('van');
    expect(vehicleKind('car-police')).toBe('car');
    // A bicycle is slow and silent; a kart buzzes like a motorbike; a fire engine is heavy.
    expect(VEHICLE_SPECS.bicycle.topFactor).toBeLessThan(0.5);
    expect(specFor('bicycle-red', undefined)).toEqual(VEHICLE_SPECS.bicycle);
    expect(engineKind('bicycle-bmx')).toBeNull();
    expect(engineKind('golf-cart')).toBeNull();
    expect(engineKind('gokart-blue')).toBe('motorbike');
    expect(engineKind('fire-engine')).toBe('bus');
  });
});

describe('riding open vehicles', () => {
  const end = (first: number, bend: number, a: number, b: number, forward: boolean) => {
    const second = forward ? first - bend : first + bend;
    return [
      a * Math.sin(first) + b * Math.sin(second),
      -a * Math.cos(first) - b * Math.cos(second),
    ];
  };

  it('a two-bone chain reaches its target, knees forward and elbows back', () => {
    for (const [df, dz] of [
      [0.2, -0.6],
      [0.5, -0.3],
      [-0.1, -0.7],
    ] as const) {
      const leg = twoBone(0.43, 0.42, df, dz, true);
      const [f, z] = end(leg.first, leg.bend, 0.43, 0.42, true);
      expect(f).toBeCloseTo(df, 3);
      expect(z).toBeCloseTo(dz, 3);
      expect(leg.bend).toBeGreaterThan(0);
      // The knee is in front of the straight line from hip to foot.
      expect(0.43 * Math.sin(leg.first)).toBeGreaterThan((df * 0.43) / Math.hypot(df, dz) - 1e-6);
    }
    // Out of reach: the chain straightens towards it.
    const far = twoBone(0.43, 0.42, 0, -2, true);
    expect(far.bend).toBeLessThan(0.12);
  });

  it('rides open vehicles and hides inside closed ones', () => {
    expect(rideFor('bicycle-red')?.style).toBe('pedal');
    expect(rideFor('moto-cafe-silver-parked')?.style).toBe('astride');
    expect(rideFor('gokart-yellow')?.style).toBe('seated');
    expect(rideFor('car-police')).toBeNull();
    expect(rideFor('fire-engine')).toBeNull();
  });

  it('pedals: each ankle follows its pedal round, half a turn apart', () => {
    const ride = rideFor('bicycle-red')!;
    const j = DEFAULT_BUILD.joints;
    const thigh = Math.hypot(j['hip_l']![1] - j['knee_l']![1], j['hip_l']![2] - j['knee_l']![2]);
    const shin = Math.hypot(j['knee_l']![1] - j['ankle_l']![1], j['knee_l']![2] - j['ankle_l']![2]);
    for (const crank of [0, 1, 2.5, 4]) {
      const r = ridePose(ride, DEFAULT_BUILD, crank);
      const [lf, lz] = end(r.pose.hipL, r.pose.kneeL, thigh, shin, true);
      const pedal = [
        ride.bb![0] + ride.crank! * Math.cos(crank) - 0.03,
        ride.bb![1] + ride.crank! * Math.sin(crank) + 0.09,
      ];
      expect(ride.hip[0] + lf).toBeCloseTo(pedal[0]!, 2);
      expect(ride.hip[1] + lz).toBeCloseTo(pedal[1]!, 2);
      expect(r.pose.hipL).not.toBeCloseTo(r.pose.hipR, 2);
    }
    // The hips sit on the saddle: the Figure's root is the hip height below it.
    const r = ridePose(ride, DEFAULT_BUILD, 0);
    expect(r.z + j['hip_l']![1]).toBeCloseTo(ride.hip[1]);
    expect(r.pose.lean).toBeGreaterThan(0);
    expect(GEAR).toBeGreaterThan(1);
  });
});

describe('people and riders moving round Buildings', () => {
  const movers = buildingMovers([building('buildings/bmx_l1_3x3_a', 2 * M, 2 * M, 1)], models, 42);

  it('spreads each actor count along its path, in the world', () => {
    expect(movers.map((m) => m.kind)).toEqual(['ride', 'ride', 'ride', 'walk', 'walk']);
    expect(movers[0]!.model).toBe('bicycle-bmx');
    expect(movers[0]!.lap).toBeCloseTo(100);
    // An open path is walked there and back.
    expect(movers[3]!.lap).toBeCloseTo(20);
    const starts = movers.slice(0, 3).map((m) => m.offset);
    expect(new Set(starts.map((o) => Math.floor(o / 33))).size).toBe(3);
    expect(movers.every((m) => m.look >= 0 && m.look < CROWD_LOOKS)).toBe(true);
    // Paces vary a little.
    expect(movers[0]!.speed).toBeGreaterThan(4.4);
    expect(movers[0]!.speed).toBeLessThan(5.6);
  });

  it('follows the path: round a loop, over its rises, and back along an open path', () => {
    const rider = { ...movers[0]!, offset: 0 };
    const start = moverAt(rider, 0);
    expect(start.x).toBeCloseTo(2 * M + 5);
    expect(start.z).toBeCloseTo(2 * M + 5);
    expect(start.y).toBeCloseTo(1);
    expect(start.yaw).toBeCloseTo(Math.PI / 2); // along +x
    expect(start.pitch).toBeGreaterThan(0); // climbing the jump
    const half = moverAt(rider, 12.5);
    expect(half.y).toBeCloseTo(1.6);
    // A lap later it is back at the start.
    expect(moverAt(rider, 100).x).toBeCloseTo(start.x);
    const walker = { ...movers[3]!, offset: 0 };
    expect(moverAt(walker, 15).x).toBeCloseTo(2 * M + 7);
    expect(Math.abs(moverAt(walker, 15).yaw)).toBeCloseTo(Math.PI / 2); // walking back, -x
    expect(moverAt(walker, 15).yaw).toBeLessThan(0);
  });

  it('the crowd wears the same seeded looks on every visit, empty-handed', () => {
    const art = parseManifest({
      explorer: { figures: [{ id: 'a', build: 'b', file: 'a.glb' }] },
    }).explorer;
    const a = crowdLooks(art, 9);
    expect(a).toHaveLength(CROWD_LOOKS);
    expect(crowdLooks(art, 9)).toEqual(a);
    expect(a.every((l) => l.held === null)).toBe(true);
    expect(crowdLooks(parseManifest({}).explorer, 9)).toEqual([]);
  });
});

describe('crowd Figures', () => {
  it('bake their garment tints into the colours, leaving untinted parts alone', async () => {
    const { BufferAttribute, BufferGeometry, Color } = await import('three');
    const { bakeTints } = await import('../../src/explore/scene/figure');
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    g.setAttribute(
      'color',
      new BufferAttribute(new Float32Array([1, 1, 1, 1, 1, 1, 0.5, 0.5, 0.5]), 3),
    );
    g.setAttribute(
      'surface',
      new BufferAttribute(new Float32Array([0.5, 0, 0, 20, 0.5, 0, 0, 21, 0.5, 0, 0, 22]), 4),
    );
    const out = bakeTints(g, new Color(1, 0, 0), new Color(0, 0, 1));
    expect(Array.from(out.attributes['color']!.array)).toEqual([1, 0, 0, 0, 0, 1, 0.5, 0.5, 0.5]);
    expect([0, 1, 2].map((i) => out.attributes['surface']!.getW(i))).toEqual([0, 0, 22]);
    // The original is untouched.
    expect(g.attributes['surface']!.getW(0)).toBe(20);
  });
});
