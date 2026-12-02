/**
 * Emergency vehicles' blue lights and siren: finding the lamps in a model, how the switches go
 * together, how the lamps flash, and the light bar a rig builds over the model's lamps.
 */
import { BoxGeometry, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import {
  beaconFlash,
  beaconLamps,
  FLASH_CYCLE,
  isBeaconMaterial,
  SIREN_TONE_NAMES,
  SIREN_TONES,
  toggleBeacons,
} from '../../src/explore/beacons';
import type { ModelEntry } from '../../src/explore/manifest';
import type { PreparedModel } from '../../src/explore/scene/models';
import { VehicleRig } from '../../src/explore/scene/vehicles';

/** A box's triangles as x, y, z triples (one lamp's geometry). */
function lamp(min: [number, number, number], max: [number, number, number]): number[] {
  const c = (k: number): number[] => [
    k & 1 ? max[0] : min[0],
    k & 2 ? max[1] : min[1],
    k & 4 ? max[2] : min[2],
  ];
  // Two triangles on each of the six faces.
  const faces = [
    [0, 1, 3, 2],
    [4, 5, 7, 6],
    [0, 1, 5, 4],
    [2, 3, 7, 6],
    [0, 2, 6, 4],
    [1, 3, 7, 5],
  ];
  return faces.flatMap(([a, b, d, e]) => [a!, b!, d!, a!, d!, e!].flatMap(c));
}

describe('finding the lamps', () => {
  it('knows the blue lamp material', () => {
    expect(isBeaconMaterial('custom_glow_beacon_blue')).toBe(true);
    expect(isBeaconMaterial('custom_glow_headlamp')).toBe(false);
  });

  it('boxes each cluster of beacon vertices as a lamp, flashing side to side', () => {
    // A light bar: a pod each side of the middle (the police car's, in its GLB's frame).
    const lamps = beaconLamps([
      ...lamp([5.86, 1.67, 5.95], [6.13, 1.78, 6.36]),
      ...lamp([5.86, 1.67, 6.64], [6.13, 1.78, 7.05]),
    ]);
    expect(lamps).toHaveLength(2);
    expect(lamps[0]!.min[2]).toBeCloseTo(5.95);
    expect(lamps[0]!.max[2]).toBeCloseTo(6.36);
    expect(lamps.map((l) => l.bank).sort()).toEqual([0, 1]);
  });

  it('joins a lamp made of many parts, and splits lamps apart', () => {
    // One pod in two touching pieces, and grille lights at the front on the middle line.
    const lamps = beaconLamps([
      ...lamp([0, 1.6, 0], [0.2, 1.7, 0.2]),
      ...lamp([0.2, 1.6, 0], [0.4, 1.7, 0.2]),
      ...lamp([0, 1.6, 1.2], [0.4, 1.7, 1.4]),
      ...lamp([2.5, 0.8, 0.6], [2.52, 0.83, 0.65]),
      ...lamp([2.5, 0.8, 0.75], [2.52, 0.83, 0.8]),
    ]);
    expect(lamps).toHaveLength(4);
    const pod = lamps.find((l) => l.max[0] > 0.35 && l.min[2] < 0.1)!;
    expect(pod.min[0]).toBeCloseTo(0);
    // The roof pods flash side to side; the grille lights, nearer the middle line, front and back.
    const sides = lamps.filter((l) => l.min[0] < 1);
    expect(new Set(sides.map((l) => l.bank)).size).toBe(2);
  });

  it('finds none without beacon geometry', () => {
    expect(beaconLamps([])).toEqual([]);
  });
});

describe('the switches', () => {
  const off = { lights: false, siren: null };

  it('switch the lights on and off, taking the siren with them', () => {
    const lit = toggleBeacons(off, 'lights');
    expect(lit).toEqual({ lights: true, siren: null });
    expect(toggleBeacons(lit, 'lights')).toEqual(off);
    expect(toggleBeacons({ lights: true, siren: 'yelp' }, 'lights')).toEqual(off);
  });

  it('step the siren through every British tone (bringing the lights), then off (leaving them)', () => {
    expect(SIREN_TONES).toEqual(['wail', 'yelp', 'two-tone', 'phaser', 'rumbler']);
    let now = toggleBeacons(off, 'siren');
    expect(now).toEqual({ lights: true, siren: 'wail' });
    const heard = [now.siren];
    for (let k = 1; k < SIREN_TONES.length; k++) {
      now = toggleBeacons(now, 'siren');
      heard.push(now.siren);
    }
    expect(heard).toEqual([...SIREN_TONES]);
    expect(toggleBeacons(now, 'siren')).toEqual({ lights: true, siren: null });
    for (const tone of SIREN_TONES) expect(SIREN_TONE_NAMES[tone]).toMatch(/^[A-Z]/);
  });
});

describe('flashing', () => {
  it('double-flashes one side, then the other', () => {
    const samples = 400;
    const flashes = [0, 0];
    let was: readonly number[] = [0, 0];
    let both = 0;
    for (let k = 0; k < samples; k++) {
      const now = beaconFlash((k / samples) * FLASH_CYCLE, false);
      for (const side of [0, 1] as const)
        if (now[side] === 1 && was[side] !== 1) flashes[side]! += 1;
      if (now[0] === 1 && now[1] === 1) both += 1;
      was = now;
    }
    expect(flashes).toEqual([2, 2]);
    expect(both).toBe(0);
    expect(beaconFlash(0.01, false)[0]).toBe(1);
    expect(beaconFlash(FLASH_CYCLE / 2 + 0.01, false)[1]).toBe(1);
  });

  it('flashes no more than three times a second on either side', () => {
    expect(2 / FLASH_CYCLE).toBeLessThanOrEqual(3);
  });

  it('glows steadily under reduced motion', () => {
    const steady = beaconFlash(0, true);
    for (const t of [0.1, 0.3, 0.5, 0.77, 12.4]) expect(beaconFlash(t, true)).toEqual(steady);
    expect(steady[0]).toBeGreaterThan(0.5);
  });
});

describe('a rig with a light bar', () => {
  const m = new MeshBasicMaterial();
  const beacons = beaconLamps([
    ...lamp([5.86, 1.67, 5.95], [6.13, 1.78, 6.36]),
    ...lamp([5.86, 1.67, 6.64], [6.13, 1.78, 7.05]),
  ]);
  const model: PreparedModel = {
    url: 'x',
    beacons,
    body: { solid: new BoxGeometry(4.8, 1.7, 2.3), clear: null, textured: [] },
    nodes: new Map(),
    min: new Vector3(4.1, 0, 5.4),
    max: new Vector3(8.9, 1.8, 7.6),
    triangles: 12,
  };
  const entry = {
    file: 'models/vehicles/car-police_l1_1x1_xp.glb',
    yaw: 0,
    bounds: [
      [4.1, 0, 5.4],
      [8.9, 1.8, 7.6],
    ],
    bytes: 1,
    triangles: 12,
    anchor: [6.5, 0, 6.5],
  } as unknown as ModelEntry;

  it('builds its lights when they first go on, flashes them, and hides them when off', () => {
    const rig = new VehicleRig(model, entry, m, m);
    expect(rig.hasLights).toBe(true);
    expect(rig.lightsOn).toBe(false);
    expect(rig.root.getObjectByName('light-bar')).toBeUndefined();
    rig.lights(true, 0.01, false);
    expect(rig.lightsOn).toBe(true);
    const bar = rig.root.getObjectByName('light-bar')!;
    expect(bar.visible).toBe(true);
    // Each lamp is a box and a halo.
    expect(bar.children).toHaveLength(4);
    // The lamps stand over the roof, in the rig's frame (the model's anchor at the origin).
    bar.updateMatrixWorld(true);
    const p = new Vector3();
    bar.children[0]!.getWorldPosition(p);
    expect(p.y).toBeGreaterThan(1.6);
    expect(Math.abs(p.x)).toBeLessThan(1.2);
    expect(Math.abs(p.z)).toBeLessThan(1);
    rig.lights(false, 1, false);
    expect(rig.lightsOn).toBe(false);
    expect(bar.visible).toBe(false);
    rig.dispose();
  });

  it('has none on any other vehicle', () => {
    const { beacons: _lamps, ...plain } = model;
    const rig = new VehicleRig(plain, entry, m, m);
    expect(rig.hasLights).toBe(false);
    rig.lights(true, 0, false);
    expect(rig.lightsOn).toBe(false);
    rig.dispose();
  });
});
