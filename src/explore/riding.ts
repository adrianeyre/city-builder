/**
 * The Explorer on an open vehicle: pedalling a bicycle, astride a motorbike, sitting in a go-kart,
 * a golf buggy or a tractor's seat, where the rider shows. Inside a car, van, bus or fire engine
 * the Explorer is hidden as before.
 *
 * The limbs swing in the Figure's side plane only (as in the walk), so each leg and arm is a
 * two-bone chain solved for where its end must be: the ankle over the pedal or peg, the wrist at
 * the grip. Points are in vehicle-local metres: `f` forward from the vehicle's centre, `z` up from
 * the road. Pure, so it is unit-tested.
 */
import type { BuildEntry, Vec3 } from './manifest';
import { vehicleKind } from './driving';
import type { Pose } from './gait';

/** (f, z): metres forward of the vehicle's centre and up from the road. */
export type SidePoint = readonly [number, number];

export interface Ride {
  /** How the rider sits: pedalling, astride with feet on pegs, or seated with feet forward. */
  readonly style: 'pedal' | 'astride' | 'seated';
  /** Where the hip joints go. */
  readonly hip: SidePoint;
  /** Where the wrists go (the grips, or the steering wheel's rim). */
  readonly grips: SidePoint;
  /** Where the ankles go when not pedalling (pegs, the floor). */
  readonly feet: SidePoint;
  /** Pedalling: the bottom bracket and the crank length. */
  readonly bb?: SidePoint;
  readonly crank?: number;
  /** Metres to the rider's right of the centre line (a buggy's driver sits to one side). */
  readonly side: number;
  /**
   * Astride something broad (a horse): each thigh out to its side round the barrel (radians), and
   * each shin back in under the knee, so the legs hang down the flanks rather than through them.
   */
  readonly spread?: number;
  readonly tuck?: number;
}

/**
 * The rider's seat on each open vehicle kind; null for an enclosed cab. Measured from the art
 * (vehicle-local: `f` forward of the anchor, up from the road), and checked against the riders the
 * art itself seats on its moving models (`cycle-ebike-grey`, `moto-police`): the hip joints a
 * little above the saddle's top, the wrists at the grips, the ankles just above the pedals or pegs.
 */
function astrideAt(hip: SidePoint, grips: SidePoint, feet: SidePoint): Ride {
  return { style: 'astride', hip, grips, feet, side: 0 };
}

const RIDES: Partial<Record<ReturnType<typeof vehicleKind>, Ride>> = {
  // The everyday bicycle frame (`bicycle-red`, `-blue`, `-black`, `-green`, the e-bike): the
  // saddle's top at (-0.30, 1.08), grips at (0.235, 1.085), the bottom bracket (the crank node) at
  // (-0.11, 0.365) with 170 mm cranks.
  bicycle: {
    style: 'pedal',
    hip: [-0.3, 1.11],
    grips: [0.235, 1.085],
    feet: [-0.11, 0.45],
    bb: [-0.11, 0.365],
    crank: 0.17,
    side: 0,
  },
  // The service and touring motorbikes (`moto-police`, `-paramedic`, `-blood-bike`, `-tourer`):
  // the art's own rider's waistband at 1.2, gloves at (0.40, 1.145), boots on the pegs at about
  // (0.11, 0.45 to 0.55).
  motorbike: {
    style: 'astride',
    hip: [-0.25, 1.15],
    grips: [0.4, 1.145],
    feet: [0.06, 0.54],
    side: 0,
  },
  kart: { style: 'seated', hip: [-0.3, 0.3], grips: [0.18, 0.5], feet: [0.55, 0.2], side: 0 },
  buggy: { style: 'seated', hip: [-0.15, 0.78], grips: [0.3, 1.0], feet: [0.4, 0.32], side: 0.3 },
  tractor: { style: 'seated', hip: [-0.45, 1.62], grips: [0.2, 1.78], feet: [0.15, 1.12], side: 0 },
  /** On a rowing boat's thwart, hands forward on the oars; a swan's seat is a little higher. */
  boat: { style: 'seated', hip: [-0.1, 0.5], grips: [0.35, 0.62], feet: [0.5, 0.18], side: 0 },
  /** In a dodgem's tub, hands on its little wheel. */
  dodgem: { style: 'seated', hip: [-0.35, 0.88], grips: [0.1, 1.0], feet: [0.5, 0.62], side: 0 },
  /** Astride a quad bike's saddle, boots on its footboards. */
  quad: astrideAt([-0.35, 1.08], [0.4, 1.12], [0.0, 0.36]),
  /** Astride a jet ski (its waterline the road), feet in its footwells. */
  jetski: astrideAt([-0.65, 0.8], [0.35, 0.83], [-0.4, 0.4]),
  /** At a speedboat's helm, on the left of its cockpit. */
  speedboat: {
    style: 'seated',
    hip: [-0.2, 0.8],
    grips: [0.12, 0.9],
    feet: [0.2, 0.36],
    side: -0.45,
  },
};

const astride = (hip: SidePoint, grips: SidePoint, feet: SidePoint): Ride => ({
  style: 'astride',
  hip,
  grips,
  feet,
  side: 0,
});

/**
 * Models whose seat differs from their kind's (by model name prefix). Each motorbike family is
 * measured from the rider the art seats on its moving model: the hips just under the waistband,
 * the wrists in the gloves, the ankles just above the boots' soles.
 */
const MODEL_RIDES: readonly [string, Ride][] = [
  // The road fleet's newer motorbikes (tools/attractions): the hips on each saddle, the wrists at
  // its grips, the ankles over its pegs, as its own riders sit.
  ['moto-superbike', astride([-0.22, 0.9], [0.38, 0.9], [-0.12, 0.44])],
  ['moto-streetfighter', astride([-0.22, 0.88], [0.38, 1.05], [-0.05, 0.38])],
  [
    'moto-chopper',
    { style: 'seated', hip: [-0.3, 0.72], grips: [0.5, 1.12], feet: [0.38, 0.34], side: 0 },
  ],
  [
    'moto-moped',
    { style: 'seated', hip: [-0.3, 0.84], grips: [0.36, 1.05], feet: [0.05, 0.32], side: 0 },
  ],
  ['moto-trail', astride([-0.22, 0.96], [0.4, 1.18], [-0.02, 0.44])],
  ['moto-classic', astride([-0.22, 0.86], [0.4, 0.98], [-0.05, 0.38])],
  ['moto-touring', astride([-0.22, 0.86], [0.42, 1.08], [-0.05, 0.4])],
  ['moto-dirtbike', astride([-0.22, 1.01], [0.42, 1.2], [-0.05, 0.47])],
  ['moto-adventure', astride([-0.25, 1.23], [0.42, 1.225], [0.04, 0.6])],
  ['moto-cafe', astride([-0.25, 1.11], [0.38, 1.065], [0.0, 0.54])],
  ['moto-delivery', astride([-0.29, 1.1], [0.3, 1.105], [0.06, 0.5])],
  ['moto-dirt', astride([-0.2, 1.28], [0.42, 1.305], [0.02, 0.64])],
  ['moto-naked', astride([-0.2, 1.13], [0.4, 1.125], [0.0, 0.56])],
  ['moto-sports', astride([-0.22, 1.13], [0.38, 1.105], [-0.03, 0.56])],
  // A cruiser: sat low (its seat's top at 0.91), feet forward on the boards, arms up to wide bars.
  [
    'moto-cruiser',
    { style: 'seated', hip: [-0.27, 0.97], grips: [0.42, 1.185], feet: [0.48, 0.62], side: 0 },
  ],
  // A BMX: a low saddle (top at (-0.275, 0.88)), high bars, its cranks at (-0.12, 0.37), 160 mm.
  [
    'bicycle-bmx',
    {
      style: 'pedal',
      hip: [-0.275, 0.93],
      grips: [0.235, 1.065],
      feet: [-0.12, 0.45],
      bb: [-0.12, 0.37],
      crank: 0.16,
      side: 0,
    },
  ],
  // The hire bike's swept-back bars: grips at (0.195, 1.125).
  [
    'bicycle-hire',
    {
      style: 'pedal',
      hip: [-0.3, 1.11],
      grips: [0.195, 1.125],
      feet: [-0.11, 0.45],
      bb: [-0.11, 0.365],
      crank: 0.17,
      side: 0,
    },
  ],
  // A scooter: sat upright on its seat (top at (-0.395, 0.99)), feet forward on the floorboard.
  [
    'moto-scooter',
    { style: 'seated', hip: [-0.3, 1.1], grips: [0.32, 1.105], feet: [0.06, 0.5], side: 0 },
  ],
  // The tractors (ADR-0018): the two modern ones' drivers sit high in a glazed cab, the vintage
  // one's on a pan seat over the gearbox.
  [
    'tractor-red',
    { style: 'seated', hip: [-0.75, 1.72], grips: [-0.5, 1.88], feet: [-0.25, 1.15], side: 0 },
  ],
  [
    'tractor-blue',
    { style: 'seated', hip: [-0.87, 1.92], grips: [-0.5, 2.08], feet: [-0.3, 1.35], side: 0 },
  ],
  // The Air ambulance base's hangar tug: a low seat over its back axle (the cushion from -1.27 to
  // -0.57 m, its top at about 0.95), the wheel ahead of it.
  [
    'tractor-hangar-tug',
    { style: 'seated', hip: [-0.95, 1.03], grips: [-0.4, 1.32], feet: [-0.3, 0.55], side: 0 },
  ],
  [
    'tractor-vintage-grey',
    { style: 'seated', hip: [-0.55, 1.13], grips: [-0.12, 1.45], feet: [-0.05, 0.62], side: 0 },
  ],
];

/** The seat of a fleet model, or null when the driver sits inside (cars, vans, buses...). */
export function rideFor(model: string): Ride | null {
  for (const [prefix, ride] of MODEL_RIDES) if (model.startsWith(prefix)) return ride;
  return RIDES[vehicleKind(model)] ?? null;
}

/** A vehicle's pose: where its origin is, and its heading, nose-up pitch and right-down roll. */
export interface VehiclePose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly pitch: number;
  readonly roll: number;
}

/**
 * Where a rider's Figure goes in the world, and how it is turned, so it stays on its seat as the
 * vehicle pitches up a ramp or rolls across a camber: the seat's offset is turned with the vehicle
 * (as its rig is: yaw, then pitch, then roll), and the Figure is turned the same way. The rotation
 * is Euler angles for the order 'YXZ', as the vehicle rigs use.
 */
export function riderPlacement(
  r: RidePose,
  v: VehiclePose,
): { x: number; y: number; z: number; rx: number; ry: number; rz: number } {
  // The offset in the vehicle's frame: it faces +z, with its right at -x.
  let x = -r.side;
  let y = r.z;
  let z = r.f;
  // Roll about z, then pitch about x (nose up is a negative turn about x), then yaw about y.
  const cr = Math.cos(v.roll);
  const sr = Math.sin(v.roll);
  [x, y] = [x * cr - y * sr, x * sr + y * cr];
  const cp = Math.cos(-v.pitch);
  const sp = Math.sin(-v.pitch);
  [y, z] = [y * cp - z * sp, y * sp + z * cp];
  const cy = Math.cos(v.yaw);
  const sy = Math.sin(v.yaw);
  [x, z] = [x * cy + z * sy, -x * sy + z * cy];
  return { x: v.x + x, y: v.y + y, z: v.z + z, rx: -v.pitch, ry: v.yaw, rz: v.roll };
}

/** Crank turns per wheel turn (a chainring about 2.4 times its sprocket). */
export const GEAR = 2.4;

const dist = (a: Vec3 | undefined, b: Vec3 | undefined, fallback: number): number =>
  a && b ? Math.hypot(a[1] - b[1], a[2] - b[2]) || fallback : fallback;

/**
 * A two-bone chain from its root to a target `(df, dz)` away (forward, up): the first bone's angle
 * from straight down (forward positive) and the bend at the middle joint. `forward` bends the
 * middle joint forward of the line (knees); otherwise back (elbows).
 */
export function twoBone(
  a: number,
  b: number,
  df: number,
  dz: number,
  forward: boolean,
): { first: number; bend: number } {
  const d = Math.min(Math.max(Math.hypot(df, dz), Math.abs(a - b) + 1e-3), (a + b) * 0.999);
  const phi = Math.atan2(df, -dz);
  const alpha = Math.acos(Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))));
  const gamma = Math.acos(Math.min(1, Math.max(-1, (a * a + b * b - d * d) / (2 * a * b))));
  const bend = Math.PI - gamma;
  return forward ? { first: phi + alpha, bend } : { first: phi - alpha, bend };
}

/** Where the Figure's root goes (forward and up from the vehicle's centre) and its pose. */
export interface RidePose {
  readonly pose: Pose;
  /** The Figure's root (feet origin) in vehicle-local metres: forward, up and to the right. */
  readonly f: number;
  readonly z: number;
  readonly side: number;
}

/** The rider's pose on `ride` for a Figure of `build`, with the cranks at `crank` radians. */
export function ridePose(ride: Ride, build: BuildEntry, crank = 0): RidePose {
  const j = build.joints;
  const hipY = j['hip_l']?.[1] ?? 0.93;
  const thigh = dist(j['hip_l'], j['knee_l'], 0.43);
  const shin = dist(j['knee_l'], j['ankle_l'], 0.42);
  const upper = dist(j['shoulder_l'], j['elbow_l'], 0.28);
  const fore = dist(j['elbow_l'], j['wrist_l'], 0.26);
  const spineY = j['spine']?.[1] ?? 1.08;
  const shoulderY = j['shoulder_l']?.[1] ?? 1.44;
  const [hf, hz] = ride.hip;
  const spread = ride.spread ?? 0;
  const tuck = ride.tuck ?? 0;

  const leg = (ankle: SidePoint): { hip: number; knee: number } => {
    // Spread out to the side, each bone shows shorter in the side plane: the thigh by the spread,
    // the shin by what is left of it once tucked back in.
    const { first, bend } = twoBone(
      thigh * Math.cos(spread),
      shin * Math.cos(spread - tuck),
      ankle[0] - hf,
      ankle[1] - hz,
      true,
    );
    return { hip: first, knee: bend };
  };
  let left: { hip: number; knee: number };
  let right: { hip: number; knee: number };
  if (ride.style === 'pedal' && ride.bb && ride.crank) {
    // The ankle sits a little above and behind the pedal.
    const at = (t: number): SidePoint => [
      ride.bb![0] + ride.crank! * Math.cos(t) - 0.03,
      ride.bb![1] + ride.crank! * Math.sin(t) + 0.09,
    ];
    left = leg(at(crank));
    right = leg(at(crank + Math.PI));
  } else {
    left = leg(ride.feet);
    right = left;
  }

  // Lean the torso towards the grips, then reach them.
  const torso = shoulderY - spineY;
  const spineZ = hz - hipY + spineY;
  const reach = ride.grips[0] - hf;
  const lean = Math.max(-0.35, Math.min(0.9, Math.atan2(reach * 0.75, torso + 0.25)));
  const sf = hf + Math.sin(lean) * torso;
  const sz = spineZ + Math.cos(lean) * torso;
  const arm = twoBone(upper, fore, ride.grips[0] - sf, ride.grips[1] - sz, false);
  // The forearm bends forward of the upper arm, so the elbow sits back and out.
  const shoulder = arm.first + lean;

  const pose: Pose = {
    hipL: left.hip,
    kneeL: left.knee,
    hipR: right.hip,
    kneeR: right.knee,
    shoulderL: shoulder,
    elbowL: arm.bend,
    shoulderR: shoulder,
    elbowR: arm.bend,
    bob: 0,
    lean,
    ...(spread ? { spreadL: spread, spreadR: spread } : {}),
    ...(tuck ? { tuckL: tuck, tuckR: tuck } : {}),
  };
  return { pose, f: hf, z: hz - hipY, side: ride.side };
}
