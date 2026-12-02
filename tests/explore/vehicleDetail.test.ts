/**
 * Vehicles' distance copies (the manifest's `lod` for vehicles): rigs and parked vehicles swap to
 * them past `VEHICLE_LOD_DISTANCE`, and vehicle glass draws as smooth glazing.
 */
import { BoxGeometry, Group, InstancedMesh, MeshBasicMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { PreparedModel } from '../../src/explore/scene/models';
import { Surface, surfaceClass } from '../../src/explore/scene/surfaces';
import {
  ParkedVehicles,
  VEHICLE_LOD_DISTANCE,
  VehicleRig,
  wholeGeometry,
} from '../../src/explore/scene/vehicles';
import type { ModelLibrary } from '../../src/explore/scene/models';
import type { ModelEntry } from '../../src/explore/manifest';

function model(withGlass: boolean): PreparedModel {
  const part = {
    solid: new BoxGeometry(4, 1.5, 2),
    clear: withGlass ? new BoxGeometry(1, 1, 1) : null,
    textured: [],
  };
  const wheel = { solid: new BoxGeometry(0.6, 0.6, 0.2), clear: null, textured: [] };
  return {
    url: 'x',
    body: part,
    nodes: new Map([['wheel_fl', { part: wheel, origin: new Vector3(1.2, 0.3, 0.8) }]]),
    min: new Vector3(-2, 0, -1),
    max: new Vector3(2, 1.5, 1),
    triangles: 24,
  };
}

const entry = {
  file: 'models/vehicles/car.glb',
  lod: 'models/vehicles/car.lod.glb',
  yaw: 0,
  bounds: [
    [-2, 0, -1],
    [2, 1.5, 1],
  ],
  bytes: 1,
  triangles: 24,
  anchor: [0, 0, 0],
  wheels: ['wheel_fl'],
} as unknown as ModelEntry;

describe('vehicle distance copies', () => {
  const m = new MeshBasicMaterial();

  it('a rig shows its full model up close and its distance copy far off', () => {
    const rig = new VehicleRig(model(true), entry, m, m, model(false));
    rig.pose(0, 0, 0, 0, 0, 0, 0, 0);
    rig.setDetail(new Vector3(5, 2, 0));
    expect(rig.detailed).toBe(true);
    rig.setDetail(new Vector3(VEHICLE_LOD_DISTANCE + 10, 2, 0));
    expect(rig.detailed).toBe(false);
  });

  it('a rig without a distance copy always shows the full model', () => {
    const rig = new VehicleRig(model(true), entry, m, m);
    rig.setDetail(new Vector3(500, 0, 0));
    expect(rig.detailed).toBe(true);
  });

  it('parked vehicles keep their glass and swap to the distance copy far off', () => {
    const parent = new Group();
    const library = {
      get: (file: string) => (file.endsWith('.lod.glb') ? model(false) : model(true)),
    } as unknown as ModelLibrary;
    const models = new Map([['vehicles/car-test_l1_1x1_xp', entry]]);
    const parked = new ParkedVehicles(parent, m, m);
    const eye = new Vector3(0, 2, 0);
    parked.set(
      [
        { model: 'car-test', x: 0, y: 0, z: 5, yaw: 0 },
        { model: 'car-test', x: 0, y: 0, z: VEHICLE_LOD_DISTANCE + 30, yaw: 0 },
      ],
      library,
      models,
      eye,
    );
    const meshes = parent.children as InstancedMesh[];
    // Full solid, full glass, distance solid.
    expect(meshes.map((x) => x.count)).toEqual([1, 1, 1]);
    parked.update(new Vector3(0, 2, VEHICLE_LOD_DISTANCE + 30));
    expect(meshes.map((x) => x.count)).toEqual([1, 1, 1]);
    parked.update(new Vector3(0, 2, 1000));
    expect(meshes.map((x) => x.count)).toEqual([0, 0, 2]);
  });

  it('a whole parked vehicle keeps its see-through parts apart', () => {
    const whole = wholeGeometry(model(true), entry);
    expect(whole.solid).not.toBeNull();
    expect(whole.clear).not.toBeNull();
  });

  it('vehicle glass is glazing, building glass stays glass', () => {
    expect(surfaceClass('custom_glass_tint')).toBe(Surface.Glazing);
    expect(surfaceClass('custom_glass_tint_far')).toBe(Surface.Glazing);
    expect(surfaceClass('glass_dark')).toBe(Surface.Glass);
  });
});
