/**
 * A vehicle cut out of a Building's model is finished as a vehicle. The Building's art paints it
 * from the Building's palette, so its glass draws as a building's window panes, a wagon's roof as
 * tarmac, its paint matt, and the box it is cut along takes slivers of what stands round it (a
 * hangar's cladding, the farmyard's ruts). The fleet's own vehicle models have smooth tinted
 * glazing and glossy paint (roughness 0.35): the cut-out vehicle is given the same, the scenery
 * stays in the Building (`isScenery`), and the odd sliver of it is left out.
 */
import type { Material, MeshStandardMaterial } from 'three';
import { Surface, surfaceClass } from './surfaces';
import type { Taken } from './airportVehicles';

/** The fleet's paint finish (`custom_*` vehicle paints are 0.35 rough). */
export const PAINT_ROUGHNESS = 0.35;
/** The fleet's glazing (`custom_glass_tint`). */
const GLAZING_ROUGHNESS = 0.03;
/** Fewer triangles than this of a material is a sliver of something beside the vehicle. */
const SLIVER = 4;

/** What stands round a vehicle and is never part of one: ground, walls, ruts, ropes. */
const SCENERY =
  /^(custom_)?(concrete|corrugated|grass|lawn|paving|kerb|plaza|tarmac|asphalt|sm_void|sm_rubber_mark|line_|gravel|plm_(track|rut|yard)|lp_rope)/;

/** Building patterns (brick, tiles, tarmac, paving, planting) a vehicle body never has. */
const BUILDING_ONLY: ReadonlySet<Surface> = new Set<Surface>([
  Surface.Brick,
  Surface.RoofTile,
  Surface.Slate,
  Surface.Masonry,
  Surface.Asphalt,
  Surface.Paving,
  Surface.Foliage,
  Surface.Lawn,
  Surface.Water,
]);

/** Parts that stay matt: tyres, rubber, fabric, cabs' insides, loads, lamps and plates' text. */
const MATT =
  /tyre|rubber|fabric|seat|interior|dash|liner|trim|underbody|hay|twine|apple|crate|glow|plate_text|timber|oar|varnish|rough|matt/;

/** How a material is finished on a vehicle: as it is, or as glazing, plain body or gloss paint. */
export type Finish = 'keep' | 'glazing' | 'body' | 'paint' | 'drop';

/**
 * Whether a material is the scenery round a vehicle (the ground, a hangar's shutter, the yard's
 * ruts): its triangles in a vehicle's box stay in the Building, never cut out with the vehicle.
 */
export function isScenery(name: string): boolean {
  return SCENERY.test(name.toLowerCase());
}

export function finishOf(name: string, triangles: number): Finish {
  const n = name.toLowerCase();
  if (SCENERY.test(n) || triangles < SLIVER) return 'drop';
  const cls = surfaceClass(n);
  if (cls === Surface.Glass) return 'glazing';
  if (BUILDING_ONLY.has(cls)) return 'body';
  if (cls === Surface.Plain && !MATT.test(n)) return 'paint';
  return 'keep';
}

const finished = new WeakMap<Material, Map<Finish, Material>>();

/** The material finished `finish`ed (one copy per material and finish, shared). */
function finishedMaterial(material: Material, finish: Finish): Material {
  if (finish === 'keep' || finish === 'drop') return material;
  let byFinish = finished.get(material);
  if (!byFinish) {
    byFinish = new Map();
    finished.set(material, byFinish);
  }
  const done = byFinish.get(finish);
  if (done) return done;
  const m = material.clone() as MeshStandardMaterial;
  const standard = 'roughness' in m;
  if (finish === 'glazing') {
    // Read as vehicle glazing (`Surface.Glazing`): smooth, with no panes drawn on it.
    m.name = 'custom_glass_tint';
    if (standard) m.roughness = GLAZING_ROUGHNESS;
  } else if (finish === 'body') {
    // Its colour, without the building's pattern (`Surface.Plain`), painted.
    m.name = `vehicle_${material.name}`;
    if (standard) m.roughness = Math.min(m.roughness, PAINT_ROUGHNESS);
  } else if (standard && m.metalness < 0.5) {
    m.roughness = Math.min(m.roughness, PAINT_ROUGHNESS);
  }
  byFinish.set(finish, m);
  return m;
}

/** A cut-out vehicle's parts finished as a vehicle, without the slivers round it. */
export function vehicleFinish(parts: readonly Taken[]): Taken[] {
  const triangles = new Map<string, number>();
  for (const p of parts) {
    const name = p.material.name;
    triangles.set(name, (triangles.get(name) ?? 0) + p.positions.length / 9);
  }
  return parts.flatMap((p) => {
    const finish = finishOf(p.material.name, triangles.get(p.material.name) ?? 0);
    return finish === 'drop' ? [] : [{ ...p, material: finishedMaterial(p.material, finish) }];
  });
}
