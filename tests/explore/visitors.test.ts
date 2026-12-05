/** People modelled into Buildings, found in the art and brought to life as Visitors. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bikeProps, scanBaked, type BakedMesh } from '../../src/explore/bakedPeople';
import { parseManifest } from '../../src/explore/manifest';
import type { Placement } from '../../src/explore/placements';
import {
  BAKED_VEHICLES,
  insideBakedVehicle,
  toBakedVehicleSpace,
  withBakedVehicles,
} from '../../src/explore/scene/bakedVehicles';
import { seatRide } from '../../src/explore/scene/visitors';
import {
  gatherings,
  LINES,
  moodOf,
  placeVisitors,
  visitorPose,
  VisitorLife,
} from '../../src/explore/visitors';
import { STANDING } from '../../src/explore/gait';
import { Vector3 } from 'three';

/** The triangles of a box from `lo` to `hi`. */
function box(lo: [number, number, number], hi: [number, number, number]): number[] {
  const [x0, y0, z0] = lo;
  const [x1, y1, z1] = hi;
  const c = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const faces = [
    [0, 1, 2, 3],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [3, 2, 6, 7],
    [0, 3, 7, 4],
    [1, 2, 6, 5],
  ];
  const out: number[] = [];
  for (const [a, b, d, e] of faces)
    for (const k of [a, b, d, a, d, e]) out.push(...(c[k!] as number[]));
  return out;
}

/** A modelled person standing at (x, z), facing +z: a body, a head and two eyes. */
function person(x: number, z: number, skin = 'custom_pp_skin_1'): BakedMesh[] {
  return [
    {
      material: skin,
      positions: new Float32Array([
        ...box([x - 0.15, 0, z - 0.1], [x + 0.15, 1.56, z + 0.1]),
        ...box([x - 0.07, 1.55, z - 0.06], [x + 0.07, 1.7, z + 0.1]),
      ]),
    },
    {
      material: 'custom_pp_eye',
      // The eyes as one strip across the face.
      positions: new Float32Array(box([x - 0.05, 1.61, z + 0.1], [x + 0.05, 1.63, z + 0.11])),
    },
  ];
}

describe('baked people', () => {
  it('finds a person standing in the art: where, facing which way, and how tall', () => {
    const scan = scanBaked(person(2, 3));
    expect(scan.people).toHaveLength(1);
    const p = scan.people[0]!;
    expect(p.x).toBeCloseTo(2, 1);
    expect(p.z).toBeCloseTo(3, 0);
    expect(Math.abs(p.yaw)).toBeLessThan(0.2);
    expect(p.seat).toBeNull();
    expect(p.scale).toBeCloseTo(1, 1);
    // Their triangles are taken out of the model.
    expect(scan.taken.every((t) => t.every((x) => x === 1))).toBe(true);
  });

  it('leaves animals (fur, no skin) where they are', () => {
    const scan = scanBaked(person(0, 0, 'custom_pp_an_fur'));
    expect(scan.people).toHaveLength(0);
    expect(scan.taken.every((t) => t.every((x) => x === 0))).toBe(true);
  });

  it('parks a ridable bicycle where one stood', () => {
    const [prop] = bikeProps([{ x: 1, y: 0, z: 2, yaw: 0.5 }]);
    expect(prop!.model.startsWith('bicycle-')).toBe(true);
    expect(prop!.at).toEqual([1, 0, 2]);
  });
});

describe('visitors', () => {
  it('lines up people stood one behind another as a queue, front nearest the door', () => {
    const people = [0, 1, 2, 3].map((k) => ({
      x: 10 + k * 1.1,
      z: 5,
      yaw: -Math.PI / 2,
      seat: null,
    }));
    const { groups, groupOf } = gatherings(people, { x: 0, z: 5 });
    expect(groups).toHaveLength(1);
    expect(groups[0]!.kind).toBe('queue');
    expect(groups[0]!.members[0]).toBe(0);
    expect(groupOf.every((g) => g === 0)).toBe(true);
    // Indoors there are no queues: they chat instead.
    expect(gatherings(people, { x: 0, z: 5 }, false).groups[0]!.kind).toBe('group');
  });

  it('places the people of a Building in the world, and the queue moves up', () => {
    const placement = {
      frame: 'buildings/nightclub_l1_2x2_a',
      kind: 'building',
      x: 100,
      y: 0,
      z: 50,
      yaw: 0,
      sx: 1,
      sz: 1,
      sy: 1,
      scale: 1,
      pivot: [0, 0],
      tile: 7,
      solid: true,
      walkerOnly: false,
    } as unknown as Placement;
    const people = [0, 1, 2, 3].map((k) => ({
      x: 4 + k * 1.1,
      y: 0,
      z: 2,
      yaw: -Math.PI / 2,
      scale: 1,
      seat: null,
    }));
    const placed = placeVisitors([placement], () => people, 1);
    expect(placed.visitors).toHaveLength(4);
    expect(placed.visitors[0]!.x).toBeCloseTo(104);
    expect(placed.visitors[0]!.mood).toBe('party');
    expect(placed.visitors[0]!.role).toBe('queue');
    const life = new VisitorLife(placed);
    let walked = false;
    for (let t = 0; t < 30 && !walked; t += 0.1) {
      life.step(0.1, null, () => true);
      walked = life.walking > 0 || life.visitors.some((v) => v.act === 'inside');
    }
    expect(walked).toBe(true);
    // Someone chatted to answers in the Building's mood.
    const v = life.visitors[3]!;
    expect(LINES.party).toContain(life.talkTo(v, { x: v.x + 1, z: v.z }));
  });

  it('gives each kind of Building its mood', () => {
    expect(moodOf('buildings/nightclub_l1_2x2_a')).toBe('party');
    expect(moodOf('buildings/bandstand_l1_1x1_a')).toBe('music');
    expect(moodOf('buildings/library_l1_2x2_a')).toBe('calm');
  });

  it('poses a dancer with arms up and knees bending, and sits a seated visitor', () => {
    const v = {
      id: 1,
      tile: 0,
      mood: 'party',
      role: 'solo',
      home: { x: 0, y: 0, z: 0 },
      homeYaw: 0,
      scale: 1,
      seat: null,
      seed: 3,
      group: -1,
      x: 0,
      y: 0,
      z: 0,
      yaw: 0,
      speed: 0,
      moved: 0,
      act: 'dance',
      actTime: 2,
      actLength: 10,
      target: null,
      headYaw: 0,
      waveCooldown: 0,
      chatting: 0,
    } as const;
    const pose = visitorPose({ ...v }, 1.3);
    expect(pose.shoulderL ?? 0).toBeGreaterThan(STANDING.shoulderL ?? 0);
    expect(pose.kneeL ?? 0).toBeGreaterThan(STANDING.kneeL ?? 0);
    const ride = seatRide(0.46);
    expect(ride.style).toBe('seated');
    expect(ride.hip[1]).toBeCloseTo(0.54);
  });
});

describe('baked vehicles', () => {
  const manifest = withBakedVehicles(
    parseManifest(JSON.parse(readFileSync('public/explore/manifest.json', 'utf8'))),
  );

  it('makes each vehicle modelled into a Building drivable: a model entry and a parked prop', () => {
    for (const v of BAKED_VEHICLES) {
      // Replaced by a detailed model among the Building's props: cut out, never driven.
      if (v.replaced) {
        expect(manifest.models.get(`vehicles/${v.model}_l1_1x1_xp`), v.model).toBeUndefined();
        continue;
      }
      expect(manifest.models.get(`vehicles/${v.model}_l1_1x1_xp`), v.model).toBeDefined();
      const props = manifest.models.get(v.frame)?.props ?? [];
      expect(
        props.some((p) => p.model === v.model),
        v.model,
      ).toBe(true);
    }
  });

  it("swaps the racecourse's motorhomes and horse van for detailed, drivable ones", () => {
    const props = manifest.models.get('buildings/racecourse_l1_8x6_a')?.props ?? [];
    for (const model of [
      'van-motorhome-racecourse',
      'motorhome-coachbuilt-gold',
      'truck-horsebox-racecourse',
    ]) {
      expect(
        props.some((p) => p.model === model),
        model,
      ).toBe(true);
      expect(manifest.models.get(`vehicles/${model}_l1_1x1_xp`), model).toBeDefined();
    }
    expect(BAKED_VEHICLES.filter((v) => v.replaced)).toHaveLength(3);
  });

  it('turns a vehicle to face +x about the tile centre, and knows what is inside its box', () => {
    const car = BAKED_VEHICLES.find((v) => v.model === 'car-police-college-1')!;
    const ahead = new Vector3(
      car.centre[0] + Math.cos(car.forward) * 2,
      car.ground,
      car.centre[1] + Math.sin(car.forward) * 2,
    );
    const q = toBakedVehicleSpace(car, ahead.clone());
    expect(q.x).toBeCloseTo(6.5 + 2);
    expect(q.z).toBeCloseTo(6.5);
    expect(insideBakedVehicle(car, ahead.x, car.ground + 0.5, ahead.z)).toBe(true);
    expect(insideBakedVehicle(car, car.centre[0] + 10, car.ground + 0.5, car.centre[1])).toBe(
      false,
    );
  });
});
