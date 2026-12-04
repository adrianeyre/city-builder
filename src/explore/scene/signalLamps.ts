/**
 * Traffic lights' and crossings' lamps in Explore (ADR-0017, ADR-0018): a bright box over every
 * lens of every junction's traffic lights and every crossing's signals, and a bright ball over a
 * zebra's Belisha beacons, lit or dark for the tile's phase (see `signals.ts`). One instanced draw
 * per lamp colour (and shape) for the whole city; only the colours change, and only when a tile's
 * phase does.
 */
import {
  BoxGeometry,
  SphereGeometry,
  Color,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
} from 'three';
import { type CrossingKind, type SignalAspect } from '../../render/signals';
import type { ModelEntry } from '../manifest';
import type { Placement } from '../placements';
import { lampState, lensLit, type SignalLens } from '../signalLenses';
import { placementMatrix } from './instances';
import type { PreparedModel } from './models';

/** Each lamp colour lit (bright, untouched by tone mapping so it glows) and dark. */
const LIT: Record<SignalAspect, Color> = {
  red: new Color(1, 0.16, 0.08),
  amber: new Color(1, 0.62, 0.1),
  green: new Color(0.2, 1, 0.5),
};
const DARK: Record<SignalAspect, Color> = {
  red: new Color(0.08, 0.02, 0.02),
  amber: new Color(0.08, 0.055, 0.015),
  green: new Color(0.02, 0.07, 0.04),
};
/** A Belisha beacon's globe between flashes: still a pale amber glass, not a dark lens. */
const BEACON_DARK = new Color(0.42, 0.22, 0.04);
const darkOf = (lens: SignalLens): Color =>
  lens.axis === 'beacon' ? BEACON_DARK : DARK[lens.colour];

/** How far a lamp's box stands proud of the modelled lens (metres), so it covers it. */
const PROUD = 0.012;

interface Lamp {
  readonly tile: number;
  readonly lens: SignalLens;
}

export class SignalLamps {
  readonly root = new Group();
  private readonly geometry = new BoxGeometry(1, 1, 1);
  private readonly ball = new SphereGeometry(0.5, 16, 12);
  private readonly meshes: { mesh: InstancedMesh; lamps: Lamp[] }[] = [];
  /** Each tile's lamp state as last drawn (see `lampState`). */
  private readonly phases = new Map<number, number>();
  /** The crossing on each tile with one (others are junctions). */
  private readonly crossings: ReadonlyMap<number, CrossingKind>;

  /**
   * Lamps for every traffic lights placement whose model is loaded. `model` gives the loaded
   * model for a manifest entry.
   */
  constructor(
    placements: readonly Placement[],
    entries: ReadonlyMap<string, ModelEntry>,
    model: (entry: ModelEntry) => PreparedModel | undefined,
    crossings: ReadonlyMap<number, CrossingKind> = new Map(),
  ) {
    this.root.name = 'signal-lamps';
    this.crossings = crossings;
    const byColour = new Map<string, { matrix: Matrix4; lamp: Lamp }[]>();
    const place = new Matrix4();
    const local = new Matrix4();
    for (const p of placements) {
      if (p.kind !== 'signals') continue;
      const entry = entries.get(p.frame);
      const lenses = entry ? model(entry)?.signals : undefined;
      if (!lenses) continue;
      placementMatrix(p, entry, place);
      for (const lens of lenses) {
        const [x0, y0, z0] = lens.min;
        const [x1, y1, z1] = lens.max;
        local
          .makeScale(x1 - x0 + PROUD, y1 - y0 + PROUD, z1 - z0 + PROUD)
          .setPosition((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
        const key = `${lens.colour}${lens.axis === 'beacon' ? '-ball' : ''}`;
        const list = byColour.get(key) ?? [];
        list.push({ matrix: place.clone().multiply(local), lamp: { tile: p.tile, lens } });
        byColour.set(key, list);
      }
    }
    for (const [key, list] of byColour) {
      const material = new MeshBasicMaterial({ toneMapped: false });
      const geometry = key.endsWith('-ball') ? this.ball : this.geometry;
      const mesh = new InstancedMesh(geometry, material, list.length);
      mesh.name = `signal-lamps-${key}`;
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      list.forEach(({ matrix }, k) => {
        mesh.setMatrixAt(k, matrix);
        mesh.setColorAt(k, darkOf(list[k]!.lamp.lens));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
      this.root.add(mesh);
      this.meshes.push({ mesh, lamps: list.map((l) => l.lamp) });
    }
  }

  /** Lamps in all (for tests and the debug overlay). */
  get count(): number {
    return this.meshes.reduce((n, m) => n + m.lamps.length, 0);
  }

  /** Lights each junction's and crossing's lamps for its phase `seconds` into the traffic's clock. */
  update(seconds: number): void {
    const changed = new Set<number>();
    for (const { lamps } of this.meshes)
      for (const { tile } of lamps) {
        if (changed.has(tile)) continue;
        const phase = lampState(seconds, tile, this.crossings.get(tile) ?? null);
        if (this.phases.get(tile) !== phase) {
          this.phases.set(tile, phase);
          changed.add(tile);
        }
      }
    if (changed.size === 0) return;
    for (const { mesh, lamps } of this.meshes) {
      let dirty = false;
      lamps.forEach(({ tile, lens }, k) => {
        if (!changed.has(tile)) return;
        const lit = lensLit(lens, this.phases.get(tile)!, this.crossings.get(tile) ?? null);
        mesh.setColorAt(k, lit ? LIT[lens.colour] : darkOf(lens));
        dirty = true;
      });
      if (dirty && mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const { mesh } of this.meshes) {
      mesh.dispose();
      (mesh.material as MeshBasicMaterial).dispose();
    }
    this.geometry.dispose();
    this.ball.dispose();
    this.root.removeFromParent();
  }
}
