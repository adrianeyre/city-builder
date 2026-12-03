/** Vehicles cut out of Buildings' models are finished as vehicles: glazing, gloss paint, no slivers. */
import { MeshStandardMaterial } from 'three';
import { describe, expect, it } from 'vitest';
import type { Taken } from '../../src/explore/scene/airportVehicles';
import { Surface, surfaceClass } from '../../src/explore/scene/surfaces';
import { finishOf, PAINT_ROUGHNESS, vehicleFinish } from '../../src/explore/scene/vehicleFinish';

function part(name: string, triangles: number, roughness = 0.6, metalness = 0): Taken {
  const material = new MeshStandardMaterial({ roughness, metalness });
  material.name = name;
  return { material, positions: new Array(triangles * 9).fill(0), normals: [] };
}

describe('vehicle finish', () => {
  it('draws a building’s glass on a vehicle as smooth glazing', () => {
    const [glass] = vehicleFinish([part('glass_dark', 120, 0.08)]);
    expect(surfaceClass(glass!.material.name)).toBe(Surface.Glazing);
  });

  it('paints a wagon’s tarmac roof plain, and glosses matt paint', () => {
    const [roof, paint] = vehicleFinish([
      part('roof_flat', 68, 0.9),
      part('custom_lp_wagon_green', 246),
    ]);
    expect(surfaceClass(roof!.material.name)).toBe(Surface.Plain);
    expect((roof!.material as MeshStandardMaterial).roughness).toBe(PAINT_ROUGHNESS);
    expect((paint!.material as MeshStandardMaterial).roughness).toBe(PAINT_ROUGHNESS);
  });

  it('keeps tyres, wood and metal as they are', () => {
    expect(finishOf('custom_tyre', 1456)).toBe('keep');
    expect(finishOf('timber', 390)).toBe('keep');
    expect(finishOf('steel_dark', 736)).toBe('keep');
    const tyre = part('custom_tyre', 1456, 0.88);
    expect(vehicleFinish([tyre])[0]!.material).toBe(tyre.material);
  });

  it('leaves out the ground, walls and slivers cut along with a vehicle', () => {
    const kept = vehicleFinish([
      part('corrugated', 54),
      part('custom_plm_rut', 2),
      part('line_yellow', 9),
      part('custom_lp_circus_red', 1),
      part('custom_tug_yellow', 376),
    ]);
    expect(kept.map((p) => p.material.name)).toEqual(['custom_tug_yellow']);
  });

  it('shares one finished copy of each material', () => {
    const a = part('custom_lp_boat_red', 793);
    const b = { ...a, positions: a.positions.slice() };
    const [x, y] = vehicleFinish([a, b]);
    expect(x!.material).toBe(y!.material);
    expect(x!.material).not.toBe(a.material);
  });
});
