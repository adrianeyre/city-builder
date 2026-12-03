/**
 * Pedestrians in 3D: each one is the Explorer's own art (a Figure, its hair, the Outfit pieces worn
 * and anything held, chosen exactly as `ExplorerFigure.dress` chooses them) merged into a single
 * skinned mesh. Skinned art keeps its own weights (up to four joints a vertex, so the body bends
 * smoothly); rigid art binds every vertex to the bone of the joint its body part turns about. The look's
 * colours (clothes, skin, hair and eyes) are baked into the vertex colours, so every pedestrian
 * shares one material and is one draw (two if it has see-through parts such as stubble or
 * glasses). The bones are posed with the Explorer's walk cycle (`poseJoints`).
 */
import {
  Bone,
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Matrix3,
  Matrix4,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import { advancePhase, poseAt, STANDING, type Pose } from '../gait';
import { hiddenParts, wornStyle, type ResolvedLook } from '../look';
import {
  ALL_SLOTS,
  DEFAULT_CARRY,
  FACE_FEATURES,
  type BuildEntry,
  type CarryPose,
  type ExplorerManifest,
  type HeldEntry,
} from '../manifest';
import { createCityMaterial } from './cityMaterial';
import {
  colourScale,
  DEFAULT_BUILD,
  hairFile,
  JOINT_PARENT,
  jointOf,
  pieceNodes,
  poseJoints,
  RIGHT_HANDS,
} from './figure';
import type { ModelLibrary, Part } from './models';
import { SKIN_JOINTS } from './skinJoints';

/** Joints in bone order: the pelvis (the root) first (the order skinned art's indices use). */
export const BONES: readonly string[] = SKIN_JOINTS;

/** How a part's colours are recoloured: as the body (skin, hair, eyes) or as a garment (tints). */
interface Recolour {
  readonly skin: Color;
  readonly hair: Color;
  readonly iris: Color;
  readonly tintA: Color;
  readonly tintB: Color;
}

/** One piece of geometry going into a pedestrian, already placed in its bind (rest) pose. */
interface Piece {
  readonly geometry: BufferGeometry;
  readonly bone: number;
  readonly matrix: Matrix4;
  readonly colours: Recolour;
}

const WHITE = new Color(1, 1, 1);

/** Surface classes recoloured by each scale (see `cityMaterial.ts`). */
function scaleFor(cls: number, c: Recolour): Color {
  if (cls === 20) return c.tintA;
  if (cls === 21) return c.tintB;
  if (cls === 22 || cls === 24) return c.skin;
  if (cls === 25) return c.hair;
  if (cls === 26) return c.iris;
  return WHITE;
}

/**
 * Merges pieces into one indexed geometry with the colours baked in, each vertex bound to the
 * joints its piece is skinned to (or, for rigid pieces, wholly to the piece's own bone). Null when
 * there is nothing to merge.
 */
export function mergePieces(pieces: readonly Piece[]): BufferGeometry | null {
  let vertices = 0;
  let indices = 0;
  for (const p of pieces) {
    const n = p.geometry.attributes['position']!.count;
    vertices += n;
    indices += p.geometry.index ? p.geometry.index.count : n;
  }
  if (vertices === 0) return null;
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const surface = new Float32Array(vertices * 4);
  const skinIndex = new Uint8Array(vertices * 4);
  const skinWeight = new Uint8Array(vertices * 4);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  const v = new Vector3();
  const nm = new Matrix3();
  let base = 0;
  let at = 0;
  for (const p of pieces) {
    const g = p.geometry;
    const pos = g.attributes['position']!;
    const nor = g.attributes['normal'];
    const col = g.attributes['color'];
    const sur = g.attributes['surface'];
    const sIndex = g.attributes['skinIndex'];
    const sWeight = g.attributes['skinWeight'];
    nm.getNormalMatrix(p.matrix);
    for (let i = 0; i < pos.count; i++) {
      const k = base + i;
      v.fromBufferAttribute(pos, i).applyMatrix4(p.matrix);
      position.set([v.x, v.y, v.z], k * 3);
      if (nor) v.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize();
      else v.set(0, 1, 0);
      normal.set([v.x, v.y, v.z], k * 3);
      const cls = sur ? Math.round(sur.getW(i)) : 0;
      const s = scaleFor(cls, p.colours);
      const r = col ? col.getX(i) : 1;
      const gg = col ? col.getY(i) : 1;
      const b = col ? col.getZ(i) : 1;
      color.set([r * s.r, gg * s.g, b * s.b], k * 3);
      if (sur) surface.set([sur.getX(i), sur.getY(i), sur.getZ(i), sur.getW(i)], k * 4);
      else surface.set([0.8, 0, 0, 0], k * 4);
      if (sIndex && sWeight) {
        // Weights to bytes, keeping each vertex's sum at exactly 255.
        let sum = 0;
        for (let c = 0; c < 4; c++) {
          skinIndex[k * 4 + c] = sIndex.getComponent(i, c);
          const w = Math.round(sWeight.getComponent(i, c) * 255);
          skinWeight[k * 4 + c] = w;
          sum += w;
        }
        skinWeight[k * 4] = Math.max(0, Math.min(255, skinWeight[k * 4]! + 255 - sum));
      } else {
        skinIndex[k * 4] = p.bone;
        skinWeight[k * 4] = 255;
      }
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index[at++] = base + g.index.getX(i);
    else for (let i = 0; i < pos.count; i++) index[at++] = base + i;
    base += pos.count;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(position, 3));
  out.setAttribute('normal', new BufferAttribute(normal, 3));
  out.setAttribute('color', new BufferAttribute(color, 3));
  out.setAttribute('surface', new BufferAttribute(surface, 4));
  out.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
  out.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4, true));
  out.setIndex(new BufferAttribute(index, 1));
  return out;
}

/** The materials every pedestrian shares (white tints: their colours are in the vertices). */
export function createPedestrianMaterials(): {
  solid: MeshStandardMaterial;
  clear: MeshStandardMaterial;
} {
  const solid = createCityMaterial();
  solid.name = 'explore-pedestrian';
  const clear = createCityMaterial({ clear: true });
  clear.name = 'explore-pedestrian-clear';
  return { solid, clear };
}

/** Where everything worn and held goes, as `ExplorerFigure.dress` places it. */
function collect(
  art: ExplorerManifest,
  look: ResolvedLook,
  library: ModelLibrary,
): {
  build: BuildEntry;
  solid: Piece[];
  clear: Piece[];
  carry: (CarryPose & { kind: HeldEntry['carry'] }) | null;
} | null {
  const figureEntry = art.figures.find((f) => f.id === look.figure) ?? art.figures[0];
  const figure = figureEntry ? library.get(figureEntry.file) : undefined;
  if (!figureEntry || !figure) return null;
  const build = art.builds[figureEntry.build] ?? DEFAULT_BUILD;
  const rest = (joint: string): readonly [number, number, number] =>
    build.joints[joint] ?? DEFAULT_BUILD.joints[joint]!;
  const bodyColours: Recolour = {
    skin: colourScale(figureEntry.skinTone, look.skin),
    hair: colourScale(figureEntry.hairColour, look.hair),
    iris: colourScale(figureEntry.eyeColour, look.eyeColour),
    tintA: WHITE,
    tintB: WHITE,
  };
  const solid: Piece[] = [];
  const clear: Piece[] = [];
  const add = (part: Part, joint: string, matrix: Matrix4, colours: Recolour): void => {
    const bone = BONES.indexOf(joint);
    if (bone < 0) return;
    if (part.solid) solid.push({ geometry: part.solid, bone, matrix, colours });
    // See-through parts are recoloured as the body's are (the Explorer's clear material).
    if (part.clear) clear.push({ geometry: part.clear, bone, matrix, colours: bodyColours });
  };
  const hidden = hiddenParts(look, art);
  const headwear = wornStyle(look, art, 'headwear');
  const hatOn = headwear !== undefined;
  const noHair = headwear?.hair === 'none';
  const hairPath = hairFile(art, look, figureEntry.id);
  const hairModel = hairPath ? library.get(hairPath) : undefined;
  const hairNode = noHair ? null : hatOn && headwear?.hair !== 'full' ? 'hair_hat' : 'hair';
  const covered = new Set<string>();
  for (const slot of ALL_SLOTS)
    if (!hidden.has(slot))
      for (const n of wornStyle(look, art, slot)?.hides[figureEntry.build] ?? []) covered.add(n);
  const heldEntry = art.held.find((h) => h.id === look.held);
  const heldModel = heldEntry ? library.get(heldEntry.file) : undefined;
  const holding = heldEntry && heldModel ? heldEntry : null;
  const hand =
    holding && figure.nodes.has(`hand_${holding.grip}_r`) ? `hand_${holding.grip}_r` : 'hand_r';
  const faceNodes = new Set(
    FACE_FEATURES.flatMap((k) =>
      look.face[k] && !hidden.has(k) ? [`face-${k}-${look.face[k]}`] : [],
    ),
  );
  const keepFigure = (name: string): boolean => {
    if (name === 'hair' || name === 'hair_hat') return !hairModel && name === hairNode;
    if (name.startsWith('face-')) return faceNodes.has(name);
    if (RIGHT_HANDS.has(name)) return name === hand && !covered.has('hand_r');
    return !covered.has(name);
  };
  const nodesOf = (
    model: NonNullable<typeof figure>,
    keep: (name: string) => boolean,
    colours: Recolour,
  ): void => {
    for (const [name, { part, origin }] of model.nodes) {
      if (!keep(name)) continue;
      const joint = jointOf(name);
      if (!joint) continue;
      add(part, joint, new Matrix4().makeTranslation(origin.x, origin.y, origin.z), colours);
    }
  };
  nodesOf(figure, keepFigure, bodyColours);
  if (hairModel) nodesOf(hairModel, (name) => name === hairNode, bodyColours);
  const top = hidden.has('top') ? null : look.slots.top.style;
  for (const slot of ALL_SLOTS) {
    if (hidden.has(slot)) continue;
    const chosen = look.slots[slot];
    const file = wornStyle(look, art, slot)?.files[figureEntry.build];
    const model = file ? library.get(file) : undefined;
    if (!model) continue;
    const show = pieceNodes(model.nodes.keys(), top, hand);
    nodesOf(model, (name) => show.has(name), {
      skin: WHITE,
      hair: WHITE,
      iris: WHITE,
      tintA: new Color(chosen.colour).convertSRGBToLinear(),
      tintB: new Color(chosen.trim).convertSRGBToLinear(),
    });
  }
  let carry: (CarryPose & { kind: HeldEntry['carry'] }) | null = null;
  if (holding && heldModel) {
    carry = { ...(art.carry[holding.carry] ?? DEFAULT_CARRY[holding.carry]), kind: holding.carry };
    const grip = build.grips[holding.grip] ?? DEFAULT_BUILD.grips[holding.grip]!;
    // Hung from the wrist at the grip, turned to undo the carry pose (see `ExplorerFigure.hold`).
    const angle = ((carry.shoulder + carry.elbow) * Math.PI) / 180;
    const matrix = new Matrix4()
      .makeTranslation(grip[0], grip[1], grip[2])
      .multiply(new Matrix4().makeRotationX(angle));
    if (rest('wrist_r')) add(heldModel.body, 'wrist_r', matrix, bodyColours);
  }
  return { build, solid, clear, carry };
}

/** Round a standing person: frustum culling never needs the skinned bounds recomputed. */
const BOUNDS = new Sphere(new Vector3(0, 1, 0), 1.4);
const BOX = new Box3(new Vector3(-0.8, -0.1, -0.8), new Vector3(0.8, 2.3, 0.8));

/** One pedestrian's body: a skinned mesh (and its see-through parts), posed each frame. */
export class PedestrianBody {
  readonly root = new Group();
  readonly meshes: SkinnedMesh[] = [];
  private readonly bones = new Map<string, Bone>();
  private readonly skeleton: Skeleton;
  private readonly build: BuildEntry;
  private readonly carry: (CarryPose & { kind: HeldEntry['carry'] }) | null;
  private phase: number;

  private constructor(
    build: BuildEntry,
    carry: (CarryPose & { kind: HeldEntry['carry'] }) | null,
    geometries: { solid: BufferGeometry | null; clear: BufferGeometry | null },
    materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial },
    phase: number,
  ) {
    this.build = build;
    this.carry = carry;
    this.phase = phase;
    this.root.name = 'pedestrian';
    const at = (name: string): Vector3 => {
      const p = build.joints[name] ?? DEFAULT_BUILD.joints[name]!;
      return new Vector3(p[0], p[1], p[2]);
    };
    const list: Bone[] = [];
    for (const name of BONES) {
      const bone = new Bone();
      bone.name = name;
      this.bones.set(name, bone);
      list.push(bone);
    }
    for (const name of BONES) {
      const parent = JOINT_PARENT[name] ?? null;
      const bone = this.bones.get(name)!;
      bone.position.copy(at(name).sub(parent ? at(parent) : new Vector3()));
      (parent ? this.bones.get(parent)! : this.root).add(bone);
    }
    this.root.updateMatrixWorld(true);
    this.skeleton = new Skeleton(list);
    for (const [kind, geometry] of [
      ['solid', geometries.solid],
      ['clear', geometries.clear],
    ] as const) {
      if (!geometry) continue;
      const mesh = new SkinnedMesh(geometry, materials[kind]);
      mesh.name = `pedestrian-${kind}`;
      mesh.boundingSphere = BOUNDS.clone();
      mesh.boundingBox = BOX.clone();
      if (kind === 'clear') mesh.renderOrder = 2;
      else mesh.receiveShadow = true;
      this.root.add(mesh);
      mesh.bind(this.skeleton, mesh.matrixWorld);
      this.meshes.push(mesh);
    }
    this.animate(0, 0);
  }

  /**
   * Builds the body for a look whose GLBs are loaded, or null when its Figure is not. `phase`
   * starts the walk cycle somewhere, so people walking together are not in step.
   */
  static create(
    art: ExplorerManifest,
    look: ResolvedLook,
    library: ModelLibrary,
    materials: { solid: MeshStandardMaterial; clear: MeshStandardMaterial },
    phase = 0,
  ): PedestrianBody | null {
    const parts = collect(art, look, library);
    if (!parts) return null;
    const solid = mergePieces(parts.solid);
    if (!solid) return null;
    return new PedestrianBody(
      parts.build,
      parts.carry,
      { solid, clear: mergePieces(parts.clear) },
      materials,
      phase,
    );
  }

  /** A bone, by joint name (for tests). */
  bone(name: string): Bone | undefined {
    return this.bones.get(name);
  }

  /** Triangles drawn for this body. */
  get triangles(): number {
    return this.meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0) / 3, 0);
  }

  /**
   * Advances the walk cycle by `distance` metres at `speed` and poses the bones, the head turned
   * `headYaw` (a Visitor looking at the Explorer as they walk).
   */
  animate(distance: number, speed: number, headYaw = 0): void {
    const leg = this.build.legLength;
    if (speed >= 0.05) this.phase = advancePhase(this.phase, distance, speed, leg);
    const pose = speed >= 0.05 ? poseAt(this.phase, speed, leg) : STANDING;
    poseJoints(
      (name) => this.bones.get(name),
      headYaw ? { ...pose, headYaw } : pose,
      this.carry,
      this.build,
    );
  }

  /** Holds a pose (a Visitor standing about, `visitors.ts`). */
  pose(pose: Pose): void {
    poseJoints((name) => this.bones.get(name), pose, this.carry, this.build);
  }

  /** The build (joint pivots) of the Figure worn. */
  get buildEntry(): BuildEntry {
    return this.build;
  }

  /** Casts a shadow (near the camera only). */
  set shadows(on: boolean) {
    const solid = this.meshes[0];
    if (solid) solid.castShadow = on;
  }

  dispose(): void {
    for (const m of this.meshes) m.geometry.dispose();
    this.skeleton.dispose();
    this.root.removeFromParent();
  }
}
