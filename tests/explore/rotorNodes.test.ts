/**
 * Aircraft rotors, propellers and fans are kept apart from the body when a model is prepared, so
 * the rig can turn them (merged into the body, they would never move).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D } from 'three';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { describe, expect, it } from 'vitest';
import { prepareModel, VEHICLE_NODES } from '../../src/explore/scene/models';
import { VehicleRig } from '../../src/explore/scene/vehicles';

const DIR = 'public/explore/models/vehicles';

/** The node names in a GLB's JSON chunk. */
function nodeNames(file: string): string[] {
  const b = readFileSync(file);
  const json = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString('utf8')) as {
    nodes?: { name?: string }[];
  };
  return (json.nodes ?? []).map((n) => n.name ?? '').filter(Boolean);
}

function helicopter(): GLTF {
  const scene = new Group();
  const mesh = (name: string, x: number, y: number): Object3D => {
    const m = new Mesh(
      new BoxGeometry(name === 'rotor' ? 7 : 1, 0.1, 0.3),
      new MeshStandardMaterial(),
    );
    m.name = name;
    m.position.set(x, y, 0);
    return m;
  };
  scene.add(mesh('model', 0, 1), mesh('rotor', 0, 3), mesh('tail_rotor', -5, 2.5));
  return { scene } as unknown as GLTF;
}

describe('aircraft spinning parts', () => {
  it('keeps every rotor, propeller and fan in the shipped aircraft apart from the body', () => {
    const aircraft = readdirSync(DIR).filter((f) => /^(heli-|airliner-|aircraft-)/.test(f));
    expect(aircraft.length).toBeGreaterThan(0);
    const spinners = aircraft.flatMap((f) =>
      nodeNames(`${DIR}/${f}`).filter((n) => /rotor|prop|fan/.test(n)),
    );
    expect(spinners).toEqual(expect.arrayContaining(['rotor', 'tail_rotor', 'prop', 'fan_l']));
    for (const name of spinners) expect(VEHICLE_NODES(name), name).toBe(true);
  });

  it('turns a prepared helicopter model’s main and tail rotors', () => {
    const model = prepareModel(helicopter(), 'heli', VEHICLE_NODES);
    expect([...model.nodes.keys()].sort()).toEqual(['rotor', 'tail_rotor']);
    const material = new MeshBasicMaterial();
    const rig = new VehicleRig(model, undefined, material, material);
    expect(rig.spins).toBe(true);
    const angles = (): number[] => {
      const out: number[] = [];
      rig.root.traverse((o) => {
        if (o.rotation.y || o.rotation.z) out.push(o.rotation.y + o.rotation.z);
      });
      return out;
    };
    rig.spin(0, 1);
    expect(angles()).toEqual([]);
    rig.spin(0.3, 1);
    // The rig's own quarter turn is on a matrix, so only the rotor pivots show here.
    expect(angles().length).toBe(2);
  });
});
