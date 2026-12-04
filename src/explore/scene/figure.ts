/**
 * The Explorer in 3D (#109): a Figure and its Outfit pieces, each a separate GLB swapped in at run
 * time and hung from a hierarchy of joint pivots (bones) built from the Figure's build. The walk
 * and run cycles (`gait.ts`) swing the limbs from their joints. Art skinned to the joints (each
 * vertex weighted over up to four of them, `skinJoints.ts`) bends smoothly at the shoulders,
 * elbows, hips and knees; older rigid art hangs each part from its joint. Outfit pieces are tinted
 * with the player's colours. The Figure's GLB carries every choice of every face feature
 * (`face-<feature>-<choice>`) and closed right hands; the chosen ones are shown, and the skin, hair
 * and eyes are recoloured in the shader. A held item hangs from the right wrist, turned so that it
 * is upright in its carry pose. Until the art has loaded (or if it cannot), the Explorer is a plain
 * stand-in shape.
 */
import {
  Bone,
  CapsuleGeometry,
  type BufferGeometry,
  Color,
  Matrix4,
  Skeleton,
  SkinnedMesh,
  Group,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
  type Material,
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
import { createCityMaterial, tintsOf } from './cityMaterial';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { ModelLibrary, Part, PreparedModel } from './models';
import { SKIN_JOINTS } from './skinJoints';

/** Body segments, and the joint each one turns about. */
export const SEGMENT_JOINT: Readonly<Record<string, string>> = {
  pelvis: 'pelvis',
  torso: 'spine',
  head: 'neck',
  hair: 'neck',
  hair_hat: 'neck',
  upperarm_l: 'shoulder_l',
  forearm_l: 'elbow_l',
  hand_l: 'wrist_l',
  upperarm_r: 'shoulder_r',
  forearm_r: 'elbow_r',
  hand_r: 'wrist_r',
  hand_grip_r: 'wrist_r',
  hand_hold_r: 'wrist_r',
  thigh_l: 'hip_l',
  shin_l: 'knee_l',
  foot_l: 'ankle_l',
  thigh_r: 'hip_r',
  shin_r: 'knee_r',
  foot_r: 'ankle_r',
};

/** Each joint's parent joint (the root is the pelvis). */
export const JOINT_PARENT: Readonly<Record<string, string | null>> = {
  pelvis: null,
  spine: 'pelvis',
  neck: 'spine',
  shoulder_l: 'spine',
  elbow_l: 'shoulder_l',
  wrist_l: 'elbow_l',
  shoulder_r: 'spine',
  elbow_r: 'shoulder_r',
  wrist_r: 'elbow_r',
  hip_l: 'pelvis',
  knee_l: 'hip_l',
  ankle_l: 'knee_l',
  hip_r: 'pelvis',
  knee_r: 'hip_r',
  ankle_r: 'knee_r',
};

/** Joint positions when the art gives none: a 1.75 m average build, facing +z. */
export const DEFAULT_BUILD: BuildEntry = {
  joints: {
    pelvis: [0, 0.98, 0],
    spine: [0, 1.08, 0],
    neck: [0, 1.5, 0],
    shoulder_l: [0.19, 1.44, 0],
    elbow_l: [0.22, 1.16, -0.01],
    wrist_l: [0.24, 0.9, 0.01],
    shoulder_r: [-0.19, 1.44, 0],
    elbow_r: [-0.22, 1.16, -0.01],
    wrist_r: [-0.24, 0.9, 0.01],
    hip_l: [0.095, 0.93, 0],
    knee_l: [0.1, 0.5, 0.01],
    ankle_l: [0.1, 0.08, -0.01],
    hip_r: [-0.095, 0.93, 0],
    knee_r: [-0.1, 0.5, 0.01],
    ankle_r: [-0.1, 0.08, -0.01],
  },
  legLength: 0.85,
  grips: { grip: [-0.288, 0.78, 0.054], hold: [-0.249, 0.808, 0.049] },
};

/**
 * The joint a node of the Figure or an Outfit piece turns about (face pieces move with the head;
 * a variant fitted over one top, `<segment>~<top>`, moves with its segment).
 */
export function jointOf(name: string): string | undefined {
  const base = name.split('~')[0]!;
  return base.startsWith('face-') ? 'neck' : SEGMENT_JOINT[base];
}

/** The right hands, only one of which is shown (open, or closed round a held item). */
export const RIGHT_HANDS = new Set(['hand_r', 'hand_grip_r', 'hand_hold_r']);

/**
 * Which nodes of an Outfit piece to show: a variant `<segment>~<top>` only with that top (and
 * then instead of a plain node of the same segment), and of the right hands only the one shown.
 */
export function pieceNodes(names: Iterable<string>, top: string | null, hand: string): Set<string> {
  const all = [...names];
  const variants = new Set(all.filter((n) => n.includes('~')));
  const out = new Set<string>();
  for (const name of all) {
    const [base, variant] = name.split('~') as [string, string | undefined];
    if (RIGHT_HANDS.has(base) && base !== hand) continue;
    if (variant !== undefined) {
      if (variant === top) out.add(name);
    } else if (top === null || !variants.has(`${base}~${top}`)) out.add(name);
  }
  return out;
}

/** The GLB of the hair style a look wears on its Figure, if the art has one. */
export function hairFile(
  art: ExplorerManifest,
  look: ResolvedLook,
  figure: string,
): string | undefined {
  return art.hair.find((h) => h.id === look.hairStyle)?.files[figure];
}

const isSegment = (name: string): boolean => jointOf(name) !== undefined;

/** A held item is one model: nothing in it is kept apart. */
const WHOLE = (): boolean => false;

/** Loads every GLB a look needs. */
export async function loadLook(
  art: ExplorerManifest,
  look: ResolvedLook,
  library: ModelLibrary,
): Promise<void> {
  const figure = art.figures.find((f) => f.id === look.figure) ?? art.figures[0];
  if (!figure) return;
  const files = [figure.file];
  const hair = hairFile(art, look, figure.id);
  if (hair) files.push(hair);
  const hidden = hiddenParts(look, art);
  for (const slot of ALL_SLOTS) {
    if (hidden.has(slot)) continue;
    const file = wornStyle(look, art, slot)?.files[figure.build];
    if (file) files.push(file);
  }
  const held = art.held.find((h) => h.id === look.held);
  await Promise.all([
    ...files.map((f) => library.load(f, isSegment, true)),
    ...(held ? [library.load(held.file, WHOLE, true)] : []),
  ]);
}

/** Per channel, how far to multiply a baked colour to turn it into the chosen one (linear). */
export function colourScale(from: string, to: string, out = new Color()): Color {
  // A Color made from a CSS colour is already in the linear working space.
  const a = new Color(from);
  const b = new Color(to);
  const div = (x: number, y: number): number => x / Math.max(y, 0.002);
  return out.setRGB(div(b.r, a.r), div(b.g, a.g), div(b.b, a.b));
}

/** The Explorer's 3D body, posed each frame. */
export class ExplorerFigure {
  readonly root = new Group();
  private readonly joints = new Map<string, Bone>();
  /** Skinned pieces (hung from the root, bent by the joints), and the skeleton they share. */
  private readonly skinned: SkinnedMesh[] = [];
  private skeleton: Skeleton | null = null;
  private readonly material: MeshStandardMaterial;
  /** See-through parts of the Figure and held item (stubble, a lantern's glass). */
  private readonly clear: MeshStandardMaterial;
  private readonly standIn: Mesh | null;
  private build: BuildEntry = DEFAULT_BUILD;
  private phase = 0;
  private lastPose: Pose = STANDING;
  /** The pose the right arm holds while carrying an item, and how it is carried. */
  private carry: (CarryPose & { kind: HeldEntry['carry'] }) | null = null;
  private held: Group | null = null;

  constructor(material?: MeshStandardMaterial) {
    this.material = material ?? createCityMaterial();
    this.clear = createCityMaterial({ clear: true });
    this.clear.name = 'explore-explorer-clear';
    this.root.name = 'explorer';
    // The stand-in until the art is there: a capsule the Explorer's height.
    const shape = new CapsuleGeometry(0.28, 1.2, 6, 16);
    shape.translate(0, 0.88, 0);
    this.standIn = new Mesh(shape, new MeshStandardMaterial({ color: 0x2f6fb5, roughness: 0.6 }));
    this.standIn.castShadow = true;
    this.root.add(this.standIn);
  }

  /** Height of the eyes, for the first-person camera. */
  get eyeHeight(): number {
    const neck = this.build.joints['neck'];
    return neck ? neck[1] + 0.12 : 1.62;
  }

  /**
   * Dresses the Explorer in a look whose GLBs are loaded. Returns false (keeping the stand-in)
   * when the Figure's art is missing.
   */
  dress(art: ExplorerManifest, look: ResolvedLook, library: ModelLibrary): boolean {
    const figureEntry = art.figures.find((f) => f.id === look.figure) ?? art.figures[0];
    const figure = figureEntry ? library.get(figureEntry.file) : undefined;
    if (!figureEntry || !figure) return false;
    this.clearBody();
    this.build = art.builds[figureEntry.build] ?? DEFAULT_BUILD;
    this.buildJoints();
    const hidden = hiddenParts(look, art);
    const headwear = wornStyle(look, art, 'headwear');
    const hatOn = headwear !== undefined;
    const noHair = headwear?.hair === 'none';
    // The hair style's own GLB; older art keeps each Figure's hair in its GLB.
    const hairPath = hairFile(art, look, figureEntry.id);
    const hairModel = hairPath ? library.get(hairPath) : undefined;
    // Headbands and tiaras sit on the hair as it is; hats flatten it.
    const hairNode = noHair ? null : hatOn && headwear?.hair !== 'full' ? 'hair_hat' : 'hair';
    // Body nodes the garments worn hide completely need not be drawn.
    const covered = new Set<string>();
    for (const slot of ALL_SLOTS)
      if (!hidden.has(slot))
        for (const n of wornStyle(look, art, slot)?.hides[figureEntry.build] ?? []) covered.add(n);
    const heldEntry = art.held.find((h) => h.id === look.held);
    const heldModel = heldEntry ? library.get(heldEntry.file) : undefined;
    const holding = heldEntry && heldModel ? heldEntry : null;
    // Older art has no closed hands: keep the open one then.
    const hand =
      holding && figure.nodes.has(`hand_${holding.grip}_r`) ? `hand_${holding.grip}_r` : 'hand_r';
    const faceNodes = new Set(
      FACE_FEATURES.flatMap((k) =>
        look.face[k] && !hidden.has(k) ? [`face-${k}-${look.face[k]}`] : [],
      ),
    );
    this.attach(figure, (name) => {
      if (name === 'hair' || name === 'hair_hat') return !hairModel && name === hairNode;
      if (name.startsWith('face-')) return faceNodes.has(name);
      if (RIGHT_HANDS.has(name)) return name === hand && !covered.has('hand_r');
      return !covered.has(name);
    });
    if (hairModel) this.attach(hairModel, (name) => name === hairNode);
    const tints = tintsOf(this.material);
    const top = hidden.has('top') ? null : look.slots.top.style;
    for (const slot of ALL_SLOTS) {
      if (hidden.has(slot)) continue;
      const chosen = look.slots[slot];
      const file = wornStyle(look, art, slot)?.files[figureEntry.build];
      const model = file ? library.get(file) : undefined;
      if (!model) continue;
      const show = pieceNodes(model.nodes.keys(), top, hand);
      this.attach(model, (name) => show.has(name), slot, chosen.colour, chosen.trim);
    }
    // The body's own material carries one pair of tints; each Outfit piece gets its own copy.
    tints.tintA.value.set(0xffffff);
    tints.tintB.value.set(0xffffff);
    for (const t of [tints, tintsOf(this.clear)]) {
      colourScale(figureEntry.skinTone, look.skin, t.skinScale.value);
      colourScale(figureEntry.hairColour, look.hair, t.hairScale.value);
      colourScale(figureEntry.eyeColour, look.eyeColour, t.irisScale.value);
    }
    this.carry = holding
      ? { ...(art.carry[holding.carry] ?? DEFAULT_CARRY[holding.carry]), kind: holding.carry }
      : null;
    if (holding && heldModel) this.hold(holding, heldModel);
    if (this.standIn) this.standIn.visible = false;
    this.applyPose(this.lastPose);
    return true;
  }

  /** The id of the item in the right hand, if any (for tests). */
  get holding(): string | null {
    return (this.held?.userData['id'] as string | undefined) ?? null;
  }

  /**
   * Hangs a held item from the right wrist: at the hand's grip centre, turned so that it stands
   * upright in its carry pose (its model is upright there), so it swings with the hand.
   */
  private hold(entry: HeldEntry, model: PreparedModel): void {
    const wrist = this.joints.get('wrist_r');
    if (!wrist || !this.carry) return;
    const rest = this.build.joints['wrist_r'] ?? DEFAULT_BUILD.joints['wrist_r']!;
    const grip = this.build.grips[entry.grip] ?? DEFAULT_BUILD.grips[entry.grip]!;
    const group = new Group();
    group.name = 'held';
    group.userData['id'] = entry.id;
    group.position.set(grip[0] - rest[0], grip[1] - rest[1], grip[2] - rest[2]);
    // The hand is turned by the shoulder and elbow (both about x): undo that.
    group.rotation.x = MathUtils.degToRad(this.carry.shoulder + this.carry.elbow);
    for (const mesh of meshesOf(model.body, this.material, this.clear)) group.add(mesh);
    wrist.add(group);
    this.held = group;
  }

  private clearBody(): void {
    for (const joint of this.joints.values()) {
      joint.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh && mesh.material !== this.material && mesh.material !== this.clear)
          (mesh.material as Material).dispose();
        // Geometry merged by `compact` is the Figure's own; the rest belongs to the library.
        if (mesh.isMesh && mesh.userData['merged']) mesh.geometry.dispose();
      });
      joint.removeFromParent();
    }
    for (const mesh of this.skinned) {
      if (mesh.material !== this.material && mesh.material !== this.clear)
        (mesh.material as Material).dispose();
      if (mesh.userData['merged']) mesh.geometry.dispose();
      mesh.removeFromParent();
    }
    this.skinned.length = 0;
    this.skeleton?.dispose();
    this.skeleton = null;
    this.joints.clear();
    this.held = null;
    this.carry = null;
  }

  private buildJoints(): void {
    const at = (name: string): Vector3 => {
      const p = this.build.joints[name] ?? DEFAULT_BUILD.joints[name]!;
      return new Vector3(p[0], p[1], p[2]);
    };
    for (const name of Object.keys(JOINT_PARENT)) {
      const pivot = new Bone();
      pivot.name = `joint-${name}`;
      this.joints.set(name, pivot);
    }
    for (const [name, parent] of Object.entries(JOINT_PARENT)) {
      const pivot = this.joints.get(name)!;
      const local = at(name).sub(parent ? at(parent) : new Vector3());
      pivot.position.copy(local);
      (parent ? this.joints.get(parent)! : this.root).add(pivot);
    }
    this.skeleton = restSkeleton((name) => this.joints.get(name)!, this.build);
  }

  /** Hangs a model's segments from their joints, tinting Outfit pieces. */
  private attach(
    model: PreparedModel,
    keep: (segment: string) => boolean,
    slot?: string,
    colour?: string,
    trim?: string,
  ): void {
    let material = this.material;
    if (slot) {
      material = createCityMaterial();
      material.name = `explore-outfit-${slot}`;
      const t = tintsOf(material);
      t.tintA.value.copy(new Color(colour ?? '#ffffff').convertSRGBToLinear());
      t.tintB.value.copy(new Color(trim ?? '#ffffff').convertSRGBToLinear());
    }
    for (const [segment, { part, origin }] of model.nodes) {
      if (!keep(segment)) continue;
      const jointName = jointOf(segment);
      const joint = jointName ? this.joints.get(jointName) : undefined;
      if (!joint) continue;
      const rest = this.build.joints[jointName!] ?? DEFAULT_BUILD.joints[jointName!]!;
      for (const mesh of meshesOf(part, material, this.clear)) {
        if (this.skeleton && isSkinned(mesh.geometry)) {
          // Skinned: hung from the root where it was modelled, bent by every joint it is weighted to.
          const skin = toSkinned(mesh);
          skin.position.copy(origin);
          this.root.add(skin);
          skin.updateMatrix();
          skin.bind(this.skeleton, skin.matrix);
          this.skinned.push(skin);
          continue;
        }
        mesh.position.set(origin.x - rest[0], origin.y - rest[1], origin.z - rest[2]);
        joint.add(mesh);
      }
    }
  }

  /** Where the walk cycle is, 0 to 1 (one cycle is two steps; heels strike at 0 and 0.5). */
  get cycle(): number {
    return this.phase;
  }

  /** Advances the walk cycle by `distance` metres at `speed` and poses the limbs. */
  animate(distance: number, speed: number): void {
    const leg = this.build.legLength;
    if (speed >= 0.05) this.phase = advancePhase(this.phase, distance, speed, leg);
    this.applyPose(poseAt(this.phase, speed, leg));
  }

  /** Holds a riding pose (`riding.ts`): both hands on the grips, whatever is carried. */
  ride(pose: Pose): void {
    const carry = this.carry;
    this.carry = null;
    this.applyPose(pose);
    this.carry = carry;
  }

  /**
   * For a crowd of Figures (`crowd.ts`): merges the meshes hung from each joint that share a
   * material into one, so a dressed Figure is a few draws per joint instead of one per body part
   * and garment piece, and sets whether it casts a shadow. Its look cannot change afterwards.
   */
  compact(shadows: boolean): void {
    // Garments have a material each for their tints: bake the tints into their vertex colours so
    // they share the body's material, and so merge with it.
    const spent = new Set<Material>();
    for (const joint of this.joints.values())
      for (const child of joint.children) {
        const mesh = child as Mesh;
        const material = mesh.material as MeshStandardMaterial;
        if (!mesh.isMesh || material === this.material || material === this.clear) continue;
        const tints = material.userData['tints'] as ReturnType<typeof tintsOf> | undefined;
        if (!tints) continue;
        mesh.geometry = bakeTints(mesh.geometry, tints.tintA.value, tints.tintB.value);
        mesh.userData['merged'] = true;
        mesh.material = this.material;
        spent.add(material);
      }
    for (const m of spent) m.dispose();
    for (const joint of this.joints.values()) {
      const groups = new Map<string, Mesh[]>();
      for (const child of [...joint.children]) {
        const mesh = child as Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) continue;
        const attrs = Object.keys(mesh.geometry.attributes).sort().join(',');
        const key = `${(mesh.material as Material).uuid}|${attrs}|${!!mesh.geometry.index}|${mesh.renderOrder}`;
        const list = groups.get(key);
        if (list) list.push(mesh);
        else groups.set(key, [mesh]);
      }
      for (const list of groups.values()) {
        if (list.length < 2) continue;
        const parts = list.map((m) => {
          m.updateMatrix();
          return m.geometry.clone().applyMatrix4(m.matrix);
        });
        const merged = mergeGeometries(parts, false);
        for (const p of parts) p.dispose();
        if (!merged) continue;
        for (const m of list) if (m.userData['merged']) m.geometry.dispose();
        const first = list[0]!;
        const mesh = new Mesh(merged, first.material);
        mesh.renderOrder = first.renderOrder;
        mesh.receiveShadow = first.receiveShadow;
        mesh.userData['merged'] = true;
        for (const m of list) joint.remove(m);
        joint.add(mesh);
      }
    }
    this.compactSkinned();
    this.shadows = shadows;
  }

  /** Merges the skinned pieces sharing a material into one skinned mesh (see `compact`). */
  private compactSkinned(): void {
    const spent = new Set<Material>();
    for (const mesh of this.skinned) {
      const material = mesh.material as MeshStandardMaterial;
      if (material === this.material || material === this.clear) continue;
      const tints = material.userData['tints'] as ReturnType<typeof tintsOf> | undefined;
      if (!tints) continue;
      const baked = bakeTints(mesh.geometry, tints.tintA.value, tints.tintB.value);
      if (mesh.userData['merged']) mesh.geometry.dispose();
      mesh.geometry = baked;
      mesh.userData['merged'] = true;
      mesh.material = this.material;
      spent.add(material);
    }
    for (const m of spent) m.dispose();
    const groups = new Map<string, SkinnedMesh[]>();
    for (const mesh of this.skinned) {
      const attrs = Object.keys(mesh.geometry.attributes).sort().join(',');
      const key = `${(mesh.material as Material).uuid}|${attrs}|${!!mesh.geometry.index}|${mesh.renderOrder}`;
      const list = groups.get(key);
      if (list) list.push(mesh);
      else groups.set(key, [mesh]);
    }
    const out: SkinnedMesh[] = [];
    for (const list of groups.values()) {
      if (list.length < 2 || !this.skeleton) {
        out.push(...list);
        continue;
      }
      const parts = list.map((m) => {
        m.updateMatrix();
        return m.geometry.clone().applyMatrix4(m.matrix);
      });
      const merged = mergeGeometries(parts, false);
      for (const p of parts) p.dispose();
      if (!merged) {
        out.push(...list);
        continue;
      }
      for (const m of list) {
        if (m.userData['merged']) m.geometry.dispose();
        m.removeFromParent();
      }
      const first = list[0]!;
      const mesh = new SkinnedMesh(merged, first.material);
      mesh.renderOrder = first.renderOrder;
      mesh.receiveShadow = first.receiveShadow;
      mesh.frustumCulled = false;
      mesh.userData['merged'] = true;
      this.root.add(mesh);
      mesh.bind(this.skeleton, new Matrix4());
      out.push(mesh);
    }
    this.skinned.length = 0;
    this.skinned.push(...out);
  }

  /** Whether the Figure casts a shadow (crowd Figures beyond the nearest few do not). */
  set shadows(on: boolean) {
    this.root.traverse((o) => {
      const mesh = o as Mesh;
      if (mesh.isMesh) mesh.castShadow = on && mesh.renderOrder !== 2;
    });
  }

  /** The build (joint pivots) of the Figure worn now. */
  get buildEntry(): BuildEntry {
    return this.build;
  }

  private applyPose(pose: Pose): void {
    this.lastPose = pose;
    poseJoints((name) => this.joints.get(name), pose, this.carry, this.build);
    if (this.standIn) this.standIn.position.y = pose.bob;
  }

  dispose(): void {
    this.clearBody();
    if (this.standIn) {
      this.standIn.geometry.dispose();
      (this.standIn.material as Material).dispose();
    }
    this.material.dispose();
    this.clear.dispose();
    this.root.removeFromParent();
  }
}

/**
 * Turns the joints of a body (pivots or bones, by joint name) to a pose of the walk cycle: the
 * Explorer and every passer-by use this, so they walk alike. While carrying an item the right arm
 * holds its carry pose and swings only a little.
 */
export function poseJoints(
  j: (name: string) => Object3D | undefined,
  pose: Pose,
  carry: (CarryPose & { kind: HeldEntry['carry'] }) | null,
  build: BuildEntry,
): void {
  const set = (name: string, x: number): void => {
    const o = j(name);
    if (o) o.rotation.x = x;
  };
  // Forward swing turns a limb about -x (the body faces +z); knees fold back, elbows forward.
  set('hip_l', -pose.hipL);
  set('knee_l', pose.kneeL);
  set('hip_r', -pose.hipR);
  set('knee_r', pose.kneeR);
  set('ankle_l', -pose.kneeL * 0.35);
  set('ankle_r', -pose.kneeR * 0.35);
  set('shoulder_l', -pose.shoulderL);
  set('elbow_l', -pose.elbowL);
  if (!carry) {
    set('shoulder_r', -pose.shoulderR);
    set('elbow_r', -pose.elbowR);
  } else {
    // Carrying: the arm holds its pose; a hanging item still swings a little with the walk.
    const swing = carry.kind === 'down' ? 0.35 : 0.08;
    set('shoulder_r', -(MathUtils.degToRad(carry.shoulder) + pose.shoulderR * swing));
    set('elbow_r', -(MathUtils.degToRad(carry.elbow) + Math.max(0, pose.elbowR - 0.08) * swing));
  }
  set('spine', pose.lean);
  // Turns about the other axes: the head, the torso's twist and the arms out to the side (the
  // body faces +z with its left at +x, so the left arm swings out about +z, the right about -z).
  const turn = (name: string, y: number, z: number): void => {
    const o = j(name);
    if (!o) return;
    o.rotation.y = y;
    o.rotation.z = z;
  };
  turn('spine', pose.twist ?? 0, 0);
  turn('neck', pose.headYaw ?? 0, 0);
  set('neck', pose.headPitch ?? 0);
  turn('shoulder_l', 0, pose.raiseL ?? 0);
  if (!carry) turn('shoulder_r', 0, -(pose.raiseR ?? 0));
  // The legs out to the sides (left about +z, right about -z, as the arms).
  const spread = (name: string, z: number): void => {
    const o = j(name);
    if (o) o.rotation.z = z;
  };
  spread('hip_l', pose.spreadL ?? 0);
  spread('hip_r', -(pose.spreadR ?? 0));
  spread('knee_l', -(pose.tuckL ?? 0));
  spread('knee_r', pose.tuckR ?? 0);
  const pelvis = j('pelvis');
  const rest = build.joints['pelvis'] ?? DEFAULT_BUILD.joints['pelvis']!;
  if (pelvis) pelvis.position.y = rest[1] + pose.bob - 0.012 * Math.max(pose.kneeL, pose.kneeR);
}

/** Meshes for a prepared part (solid and see-through geometry, textured pieces). */
export function meshesOf(part: Part, material: Material, clear?: Material): Mesh[] {
  const out: Mesh[] = [];
  if (part.solid) {
    const m = new Mesh(part.solid, material);
    m.castShadow = true;
    m.receiveShadow = true;
    out.push(m);
  }
  if (part.clear && clear) {
    const m = new Mesh(part.clear, clear);
    m.renderOrder = 2;
    out.push(m);
  }
  for (const t of part.textured) {
    const m = new Mesh(t.geometry, t.material);
    m.castShadow = true;
    m.receiveShadow = true;
    out.push(m);
  }
  return out;
}

/** Surface classes of the two Outfit tints (see `surfaces.ts`). */
const TINT_A = 20;
const TINT_B = 21;

/**
 * A copy of `geometry` with the tints multiplied into the colours of its tinted parts, which
 * become plain surfaces: drawn with any city material, they look the same as with their own.
 */
export function bakeTints(geometry: BufferGeometry, a: Color, b: Color): BufferGeometry {
  const out = geometry.clone();
  const colour = out.attributes['color'];
  const surface = out.attributes['surface'];
  if (!colour || !surface) return out;
  for (let i = 0; i < surface.count; i++) {
    const cls = Math.round(surface.getW(i));
    if (cls !== TINT_A && cls !== TINT_B) continue;
    const t = cls === TINT_A ? a : b;
    colour.setXYZ(i, colour.getX(i) * t.r, colour.getY(i) * t.g, colour.getZ(i) * t.b);
    surface.setW(i, 0);
  }
  colour.needsUpdate = true;
  surface.needsUpdate = true;
  return out;
}

/** Whether a piece of geometry is skinned to the joints (`models.ts` keeps the weights). */
export function isSkinned(geometry: BufferGeometry): boolean {
  return !!geometry.attributes['skinIndex'] && !!geometry.attributes['skinWeight'];
}

/** A skinned mesh standing in for a plain one (same geometry, material and shadow settings). */
function toSkinned(mesh: Mesh): SkinnedMesh {
  const skin = new SkinnedMesh(mesh.geometry, mesh.material);
  skin.castShadow = mesh.castShadow;
  skin.receiveShadow = mesh.receiveShadow;
  skin.renderOrder = mesh.renderOrder;
  // The skinned bounds move with the pose; a person is never worth culling piece by piece.
  skin.frustumCulled = false;
  return skin;
}

/**
 * The skeleton of a body whose bones (by joint name, in `SKIN_JOINTS` order) stand at the build's
 * rest pose. Each bone's inverse is taken from the build rather than from the bones' world
 * matrices, relative to the body's root, so a skinned piece bound with its matrix in the root's
 * space is right wherever the body stands or is turned.
 */
export function restSkeleton(bone: (name: string) => Bone, build: BuildEntry): Skeleton {
  const bones = SKIN_JOINTS.map(bone);
  const inverses = SKIN_JOINTS.map((name) => {
    const p = build.joints[name] ?? DEFAULT_BUILD.joints[name]!;
    return new Matrix4().makeTranslation(-p[0], -p[1], -p[2]);
  });
  return new Skeleton(bones, inverses);
}
