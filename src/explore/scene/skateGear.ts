/**
 * The skate park's gear (`skateGear.ts`): a skateboard (the Explorer art's own, laid flat on its
 * wheels), a kick scooter and a pair of quad rollerskates, made here in code. Each lies at the
 * park until the Explorer takes it; the one ridden rolls along under the Explorer, and skates are
 * worn on the feet.
 */
import {
  BoxGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import type { Gear, GearSpot } from '../skateGear';
import { meshesOf } from './figure';
import type { ModelLibrary } from './models';

/** The Explorer art's skateboard (held hanging from the hand; laid flat here). */
export const SKATEBOARD_FILE = 'models/explorer/held-skateboard.glb';

interface Kit {
  readonly geometries: BufferGeometry[];
  readonly materials: Material[];
}

function part(
  kit: Kit,
  g: BufferGeometry,
  m: Material,
  x: number,
  y: number,
  z: number,
  rx = 0,
  rz = 0,
): Mesh {
  kit.geometries.push(g);
  const mesh = new Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, 0, rz);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function material(kit: Kit, color: number, roughness = 0.5, metalness = 0): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ color, roughness, metalness });
  kit.materials.push(m);
  return m;
}

/** A kick scooter rolling along +z: deck, two wheels, a raked stem and T-bar with grips. */
function scooter(kit: Kit): Group {
  const g = new Group();
  g.name = 'gear-scooter';
  const deck = material(kit, 0x1d2329, 0.7);
  const alloy = material(kit, 0xc9d1d8, 0.25, 0.85);
  const accent = material(kit, 0x23b5a5, 0.4, 0.2);
  const tyre = material(kit, 0x2a2a2a, 0.8);
  const hub = material(kit, 0xf2f2f2, 0.3);
  // The deck, grip-taped, on an alloy frame.
  g.add(part(kit, new BoxGeometry(0.13, 0.025, 0.56), alloy, 0, 0.09, -0.02));
  g.add(part(kit, new BoxGeometry(0.12, 0.006, 0.5), deck, 0, 0.106, -0.03));
  // The rear fender and the neck up to the stem.
  g.add(part(kit, new BoxGeometry(0.1, 0.012, 0.12), accent, 0, 0.15, -0.33, -0.35));
  g.add(part(kit, new BoxGeometry(0.06, 0.05, 0.1), alloy, 0, 0.12, 0.28));
  for (const z of [-0.33, 0.37]) {
    const wheel = new CylinderGeometry(0.07, 0.07, 0.035, 22);
    g.add(part(kit, wheel, tyre, 0, 0.07, z, 0, Math.PI / 2));
    g.add(part(kit, new CylinderGeometry(0.035, 0.035, 0.04, 14), hub, 0, 0.07, z, 0, Math.PI / 2));
  }
  // The fork and stem, raked back a little, and the bar.
  const rake = -0.1;
  g.add(part(kit, new CylinderGeometry(0.02, 0.022, 0.84, 12), alloy, 0, 0.52, 0.33, rake));
  g.add(part(kit, new CylinderGeometry(0.03, 0.03, 0.12, 12), accent, 0, 0.18, 0.37, rake));
  g.add(
    part(kit, new CylinderGeometry(0.016, 0.016, 0.46, 12), alloy, 0, 0.94, 0.29, 0, Math.PI / 2),
  );
  for (const x of [-0.19, 0.19])
    g.add(
      part(kit, new CylinderGeometry(0.022, 0.022, 0.11, 12), tyre, x, 0.94, 0.29, 0, Math.PI / 2),
    );
  return g;
}

/** One quad rollerskate along +z, its sole at y 0: a boot over the shoe on a plate, four wheels. */
function skate(kit: Kit, boot: Material, trim: Material, plate: Material, wheel: Material): Group {
  const g = new Group();
  g.add(part(kit, new BoxGeometry(0.075, 0.012, 0.24), plate, 0, 0.052, 0.04));
  g.add(part(kit, new BoxGeometry(0.105, 0.05, 0.27), boot, 0, 0.083, 0.045));
  g.add(part(kit, new BoxGeometry(0.1, 0.1, 0.11), boot, 0, 0.15, -0.03));
  g.add(part(kit, new BoxGeometry(0.108, 0.025, 0.115), trim, 0, 0.19, -0.03));
  // The toe stop.
  g.add(part(kit, new CylinderGeometry(0.022, 0.026, 0.035, 12), trim, 0, 0.035, 0.18));
  for (const x of [-0.045, 0.045])
    for (const z of [-0.035, 0.125])
      g.add(
        part(kit, new CylinderGeometry(0.03, 0.03, 0.028, 16), wheel, x, 0.03, z, 0, Math.PI / 2),
      );
  return g;
}

function skatePair(kit: Kit): [Group, Group] {
  const boot = material(kit, 0xf6f3ee, 0.45);
  const trim = material(kit, 0xe8508a, 0.4);
  const plate = material(kit, 0xb9c0c7, 0.3, 0.8);
  const wheel = material(kit, 0x7fd8e8, 0.35);
  return [skate(kit, boot, trim, plate, wheel), skate(kit, boot, trim, plate, wheel)];
}

/** The skateboard from the Explorer art, laid flat on its wheels along +z. */
function skateboard(kit: Kit, library: ModelLibrary, solid: Material, clear: Material): Group {
  const g = new Group();
  g.name = 'gear-skateboard';
  const model = library.get(SKATEBOARD_FILE);
  if (model) {
    const flat = new Group();
    // Held, it hangs with its grip to +x and wheels to -x: turned grip up, wheels on the ground.
    flat.rotation.z = Math.PI / 2;
    flat.position.set(-0.09, 0.09, 0);
    for (const m of meshesOf(model.body, solid, clear)) flat.add(m);
    g.add(flat);
    return g;
  }
  // No art: a plain deck on two trucks.
  const deck = material(kit, 0x8a5a3c, 0.6);
  const wheel = material(kit, 0xf4f1e8, 0.4);
  g.add(part(kit, new BoxGeometry(0.21, 0.02, 0.8), deck, 0, 0.12, 0));
  for (const z of [-0.22, 0.22])
    for (const x of [-0.08, 0.08])
      g.add(
        part(kit, new CylinderGeometry(0.03, 0.03, 0.03, 14), wheel, x, 0.03, z, 0, Math.PI / 2),
      );
  return g;
}

/** The gear lying about and the gear the Explorer rides or wears. */
export class GearRigs {
  readonly root = new Group();
  private readonly kit: Kit = { geometries: [], materials: [] };
  private readonly lying = new Map<number, Group>();
  private readonly ridden = new Map<Gear, Group>();
  private readonly worn: [Group, Group];

  constructor(spots: readonly GearSpot[], library: ModelLibrary, solid: Material, clear: Material) {
    this.root.name = 'skate-gear';
    const make = (gear: Gear): Group => {
      if (gear === 'skateboard') return skateboard(this.kit, library, solid, clear);
      if (gear === 'scooter') return scooter(this.kit);
      // A pair lying side by side.
      const pair = new Group();
      const [l, r] = skatePair(this.kit);
      l.position.x = 0.08;
      r.position.x = -0.08;
      pair.add(l, r);
      return pair;
    };
    for (const s of spots) {
      const g = make(s.gear);
      // A scooter lies on its side; a board and skates stand on their wheels.
      if (s.gear === 'scooter') {
        const side = new Group();
        g.rotation.z = Math.PI / 2;
        g.position.set(0.07, 0.02, 0);
        side.add(g);
        this.lying.set(s.id, side);
        this.root.add(side);
      } else {
        this.lying.set(s.id, g);
        this.root.add(g);
      }
    }
    for (const gear of ['skateboard', 'scooter'] as const) {
      const g = make(gear);
      g.visible = false;
      this.ridden.set(gear, g);
      this.root.add(g);
    }
    this.worn = skatePair(this.kit);
  }

  /**
   * Shows the gear lying where it lies, and the gear ridden under the Explorer (at x, y, z rolling
   * along `yaw`); skates go on the Explorer's ankles (`figure`, the Figure's root).
   */
  update(
    spots: readonly GearSpot[],
    riding: Gear | null,
    at: { x: number; y: number; z: number; yaw: number },
    figure: Object3D | null,
  ): void {
    for (const s of spots) {
      const g = this.lying.get(s.id);
      if (!g) continue;
      g.visible = !s.taken;
      g.position.set(s.x, s.y, s.z);
      g.rotation.y = s.yaw;
    }
    for (const [gear, g] of this.ridden) {
      g.visible = riding === gear;
      if (!g.visible) continue;
      g.position.set(at.x, at.y, at.z);
      g.rotation.y = at.yaw;
    }
    const wear = riding === 'skates' && figure;
    this.worn.forEach((skate, k) => {
      const ankle = wear
        ? figure.getObjectByName(k === 0 ? 'joint-ankle_l' : 'joint-ankle_r')
        : undefined;
      if (!ankle) {
        skate.removeFromParent();
        return;
      }
      if (skate.parent !== ankle) {
        ankle.add(skate);
        // The ankle is about 8 cm up from the sole: the skate goes under the shoe.
        skate.position.set(0, -0.155, 0);
      }
    });
  }

  dispose(): void {
    for (const s of this.worn) s.removeFromParent();
    for (const g of this.kit.geometries) g.dispose();
    for (const m of this.kit.materials) m.dispose();
    this.root.removeFromParent();
  }
}
