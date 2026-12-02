/** The Airport's fuel tanker and baggage tug, cut out of its model to be driven. */
import { readFileSync } from 'node:fs';
import { Mesh, Vector3, type BufferGeometry, type Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { describe, expect, it } from 'vitest';
import { vehicleKind } from '../../src/explore/driving';
import { parseManifest } from '../../src/explore/manifest';
import {
  AIRPORT_FRAME,
  AIRPORT_TOW,
  AIRPORT_VEHICLES,
  airportVehicleFile,
  isTowedCart,
  splitAirport,
  towFor,
  withAirportVehicles,
} from '../../src/explore/scene/airportVehicles';
import { prepareModel, VEHICLE_NODES } from '../../src/explore/scene/models';

const manifest = parseManifest(JSON.parse(readFileSync('public/explore/manifest.json', 'utf8')));
const airport = manifest.models.get(AIRPORT_FRAME)!;

async function loadScene(file: string): Promise<Object3D> {
  const bytes = readFileSync(`public/explore/${file}`);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const gltf = await loader.parseAsync(buffer, '');
  return gltf.scene;
}

function triangles(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if (!(o as Mesh).isMesh) return;
    const g = (o as Mesh).geometry as BufferGeometry;
    n += (g.index ? g.index.count : g.getAttribute('position').count) / 3;
  });
  return n;
}

describe('airport ground vehicles', () => {
  it('parks each where it stood, as a vehicle with a kind to drive', () => {
    const m = withAirportVehicles(manifest);
    const props = m.models.get(AIRPORT_FRAME)!.props!;
    for (const v of AIRPORT_VEHICLES) {
      const entry = m.models.get(`vehicles/${v.model}_l1_1x1_xp`)!;
      expect(entry.file).toBe(airportVehicleFile(v.model));
      const prop = props.find((p) => p.model === v.model)!;
      expect(prop.at[0]).toBeCloseTo((v.min[0] + v.max[0]) / 2, 6);
      expect(prop.at[2]).toBeCloseTo((v.min[2] + v.max[2]) / 2, 6);
      expect(prop.yaw).toBeCloseTo(-Math.PI / 2, 6);
    }
    expect(vehicleKind('truck-airport-fuel')).toBe('truck');
    expect(vehicleKind('tractor-airport-tug')).toBe('tractor');
    // The Airport's own props are all still there.
    expect(props.length).toBe((airport.props?.length ?? 0) + AIRPORT_VEHICLES.length);
  });

  it('cuts the tanker and tug out of the Airport, each with its wheels apart, front pair first', async () => {
    const root = await loadScene(airport.file);
    const before = triangles(root);
    const cut = splitAirport(root);
    expect([...cut.keys()].sort()).toEqual(
      AIRPORT_VEHICLES.map((v) => airportVehicleFile(v.model)).sort(),
    );
    let moved = 0;
    for (const scene of cut.values()) moved += triangles(scene);
    expect(moved).toBeGreaterThan(3000);
    expect(triangles(root)).toBe(before - moved);

    const tanker = prepareModel(
      { scene: cut.get(airportVehicleFile('truck-airport-fuel'))! } as never,
      't',
      VEHICLE_NODES,
    );
    const tug = prepareModel(
      { scene: cut.get(airportVehicleFile('tractor-airport-tug'))! } as never,
      'u',
      VEHICLE_NODES,
    );
    const names = (m: typeof tanker): string[] => [...m.nodes.keys()];
    expect(names(tanker).slice(0, 2)).toEqual(['wheel_fl', 'wheel_fr']);
    expect(names(tanker)).toHaveLength(6);
    expect(names(tug)).toEqual(['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']);
    for (const m of [tanker, tug]) {
      // Facing +x round the tile centre, its tyres on the fleet's ground.
      expect((m.min.x + m.max.x) / 2).toBeCloseTo(6.5, 0);
      expect((m.min.z + m.max.z) / 2).toBeCloseTo(6.5, 0);
      expect(m.min.y).toBeCloseTo(0.083, 1);
      const fl = m.nodes.get('wheel_fl')!.origin;
      const rl = m.nodes.get('wheel_rl')!.origin;
      expect(fl.x).toBeGreaterThan(rl.x);
      expect(fl.z).toBeLessThan(m.nodes.get('wheel_fr')!.origin.z);
      expect(fl.y).toBeGreaterThan(0.2);
    }
  });

  it('cuts out the tug’s three baggage carts, each with its axles where its tow says', async () => {
    expect(towFor('tractor-airport-tug')).toBe(AIRPORT_TOW);
    expect(towFor('truck-airport-fuel')).toBeNull();
    expect(AIRPORT_TOW.carts.map((c) => c.model)).toEqual([
      'trailer-airport-cart-1',
      'trailer-airport-cart-2',
      'trailer-airport-cart-3',
    ]);
    expect(isTowedCart('trailer-airport-cart-2')).toBe(true);
    expect(isTowedCart('tractor-airport-tug')).toBe(false);
    const cut = splitAirport(await loadScene(airport.file));
    for (const c of AIRPORT_TOW.carts) {
      const m = prepareModel(
        { scene: cut.get(airportVehicleFile(c.model))! } as never,
        c.model,
        VEHICLE_NODES,
      );
      // Four wheels, a cart's worth of body (its deck and canopy, and its luggage).
      expect([...m.nodes.keys()].filter((n) => n.startsWith('wheel_'))).toHaveLength(4);
      expect(triangles(cut.get(airportVehicleFile(c.model))!)).toBeGreaterThan(1500);
      // Facing +x round the tile centre: the eye is `centre` ahead of it, the axles behind that.
      const eye = 6.5 + c.centre;
      expect(m.nodes.get('wheel_fl')!.origin.x).toBeCloseTo(eye - c.front, 1);
      expect(m.nodes.get('wheel_rl')!.origin.x).toBeCloseTo(eye - c.rear, 1);
      // The drawbar reaches the eye (the tug's hitch, or the cart in front's tow point).
      expect(m.max.x).toBeGreaterThan(eye - 0.2);
      expect(m.min.y).toBeCloseTo(0.083, 1);
    }
    // The tug's hitch: the first cart's eye, behind the tug's centre.
    const tug = AIRPORT_VEHICLES.find((v) => v.model === 'tractor-airport-tug')!;
    expect((tug.min[0] + tug.max[0]) / 2 + AIRPORT_TOW.hitch).toBeCloseTo(tug.max[0], 6);
  });

  it('leaves nothing of them in the Airport or its distance copy', async () => {
    for (const file of [airport.file, airport.lod!]) {
      const root = await loadScene(file);
      splitAirport(root, file === airport.file);
      root.updateMatrixWorld(true);
      const p = new Vector3();
      let left = 0;
      root.traverse((o) => {
        if (!(o as Mesh).isMesh) return;
        const name = ((o as Mesh).material as { name: string }).name;
        if (!/bowser|tank_alloy|hose|tug_yellow|seat_fabric|glass_cab|cart_|case_/.test(name))
          return;
        const g = (o as Mesh).geometry as BufferGeometry;
        const pos = g.getAttribute('position');
        const n = g.index ? g.index.count : pos.count;
        for (let k = 0; k < n; k++) {
          p.fromBufferAttribute(pos, g.index ? g.index.getX(k) : k).applyMatrix4(o.matrixWorld);
          if (
            AIRPORT_VEHICLES.some(
              (v) => p.x > v.min[0] && p.x < v.max[0] && p.z > v.min[2] && p.z < v.max[2],
            )
          )
            left += 1;
        }
      });
      expect(left).toBe(0);
    }
  });
});
