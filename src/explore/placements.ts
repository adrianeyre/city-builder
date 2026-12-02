/**
 * What Explore draws, and where (#106): every model the map draws for the city, as a list of
 * placements in metres, built from the same Layers and the same frame rules as the map (ground
 * networks and their auto-tile masks, Level crossings, Junctions, Bridge decks, power lines, flood
 * walls, zone tints, trees and Buildings, traffic lights and roundabouts), plus the pieces only the 3D city needs: Rock faces
 * between tiles of different Elevation, retaining walls along ramps and Approaches, and the
 * Tunnels themselves (their entrances' portals are part of the ground mesh, see `portal.ts`). Pure, so the scene's contents are unit-tested against the
 * map's rules.
 */
import {
  crossingFrame,
  junctionFrame,
  motorwayFrame,
  railFrame,
  roadFrame,
  roadMask,
  roundaboutFrame,
  signalsRoadFrame,
  pedCrossingFrame,
  pedCrossingRoadFrame,
  speedCameraFrame,
  speedCameraVanFrame,
  streetLightFrame,
  trafficLightsFrame,
} from '../render/autotile';
import {
  buildingFrame,
  bridgeFrame,
  floodWallFrame,
  powerLineFrame,
  stationFrame,
  zoneFrame,
} from '../render/frames';
import { seasonalFrame, TREE_FRAMES } from '../render/seasons';
import { variantFor } from '../render/variant';
import { deckNetworkAt } from '../sim/networks';
import { isPowerPlantKind } from '../sim/placeables';
import { controlAt, TrafficControl } from '../sim/trafficControl';
import { crossingKindOf, streetLightSide, type CrossingKind } from '../render/signals';
import type { Season } from '../sim/tick';
import { BuildingKind, NEIGHBOURS, Terrain } from '../sim/world';
import { towards, type City3D } from './city';
import { hash01 } from './parking';
import { portalOn } from './portal';
import { METRES_PER_TILE, pixelsToMetres, ROCK_SETBACK, STEP_METRES } from './units';

const M = METRES_PER_TILE;

/**
 * How far a motorway's model is lifted off the ground (metres). Its asphalt is modelled at the
 * ground's own height, where the grass of the ground mesh fights it and shows through; a road's
 * carriageway is modelled 0.08 m up, so it needs no lift.
 */
export const MOTORWAY_LIFT = 0.05;

export type PlacementKind =
  | 'building'
  | 'network'
  | 'deck'
  | 'tree'
  | 'utility'
  | 'zone'
  | 'rock'
  | 'lip'
  | 'wall'
  | 'tunnel'
  /**
   * Traffic lights' poles over a junction, and a crossing's signals or Belisha beacons (ADR-0018);
   * their lamps are lit by `scene/signalLamps.ts`.
   */
  | 'signals'
  /** Street lights along a straight road (ADR-0018). */
  | 'streetlight'
  /** Speed cameras over a straight road; their flashes are fired by `scene/speedCameras.ts`. */
  | 'camera';

/**
 * One model placed in the city. The model's origin goes to (x, y, z), turned `yaw` radians about
 * +y (on top of the manifest's own yaw). A ramp shears it: every point is lifted by
 * `sx * (wx - x) + sz * (wz - z)` (world metres from the origin). `sy` stretches it upright and
 * `scale` grows it all over.
 */
export interface Placement {
  readonly frame: string;
  readonly kind: PlacementKind;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly sx: number;
  readonly sz: number;
  readonly sy: number;
  readonly scale: number;
  /** Point of the model (local x, z) that goes to (x, z) and that it turns about. */
  readonly pivot: readonly [number, number];
  /** The tile it stands on (for spatial grouping). */
  readonly tile: number;
  /** Whether its geometry blocks movement (worked out from the model's triangles). */
  readonly solid: boolean;
  /**
   * Whether it blocks only people on foot: a railway's rails and a level crossing's would stop
   * every car, but its signals and buffer stops are in the Explorer's way.
   */
  readonly walkerOnly: boolean;
}

/** Frames of the pieces only Explore uses (exported by the art repo with the GLBs). */
export const EXPLORE_FRAMES = {
  rock: 'explore/rockface_l1_1x1_a',
  lip: 'explore/rocklip_l1_1x1_a',
  wall: 'explore/retainingwall_l1_1x1_a',
} as const;

export function tunnelFrame(network: 'road' | 'rail', mask: number): string {
  return `explore/tunnel-${network}_l1_1x1_m${mask.toString().padStart(2, '0')}`;
}

/** Trees on a forest tile: how many, and how far each strays from its spot. */
export const TREES_PER_TILE = 3;

/** A tile edge, as placed for a model whose face is in its local plane z = 0, facing -z. */
export function edgePose(
  tx: number,
  ty: number,
  side: number,
): { x: number; z: number; yaw: number } {
  // The edge starts at the corner where the model's x axis begins, going round the tile
  // clockwise seen from above, so the face looks out through `side`.
  switch (side) {
    case 0:
      return { x: tx * M, z: ty * M, yaw: 0 };
    case 1:
      return { x: (tx + 1) * M, z: ty * M, yaw: -Math.PI / 2 };
    case 2:
      return { x: (tx + 1) * M, z: (ty + 1) * M, yaw: Math.PI };
    default:
      return { x: tx * M, z: (ty + 1) * M, yaw: Math.PI / 2 };
  }
}

function place(
  frame: string,
  kind: PlacementKind,
  tile: number,
  x: number,
  y: number,
  z: number,
  extra: Partial<
    Pick<Placement, 'yaw' | 'sx' | 'sz' | 'sy' | 'scale' | 'solid' | 'walkerOnly' | 'pivot'>
  > = {},
): Placement {
  return {
    frame,
    kind,
    tile,
    x,
    y,
    z,
    yaw: extra.yaw ?? 0,
    sx: extra.sx ?? 0,
    sz: extra.sz ?? 0,
    sy: extra.sy ?? 1,
    scale: extra.scale ?? 1,
    pivot: extra.pivot ?? [0, 0],
    solid: extra.solid ?? false,
    walkerOnly: extra.walkerOnly ?? false,
  };
}

/** The slope of a tile's ground: its height at the tile's corner and its rise per metre. */
function slope(city: City3D, i: number): { y0: number; sx: number; sz: number } {
  const tx = i % city.width;
  const ty = (i - tx) / city.width;
  const x0 = tx * M;
  const z0 = ty * M;
  const y0 = city.groundHeight(x0 + 1e-3, z0 + 1e-3);
  const yx = city.groundHeight(x0 + M - 1e-3, z0 + 1e-3);
  const yz = city.groundHeight(x0 + 1e-3, z0 + M - 1e-3);
  return { y0, sx: (yx - y0) / (M - 2e-3), sz: (yz - y0) / (M - 2e-3) };
}

/** Placements for a tile's ground networks, bottom first, as the map's ground layer draws them. */
function networkPlacements(city: City3D, i: number, out: Placement[]): void {
  const t = city.tiles;
  const { width } = city;
  const x = i % width;
  const y = (i - x) / width;
  const inMap = (mx: number, my: number): boolean => city.inBounds(mx, my);
  const at = (layer: Uint8Array) => (mx: number, my: number) =>
    inMap(mx, my) && layer[my * width + mx] === 1;
  const deck = deckNetworkAt(t, i);
  const road = t.road[i] === 1 && deck !== 'road';
  const rail = t.rail[i] === 1 && deck !== 'rail';
  const motorway = t.motorway[i] === 1 && deck !== 'motorway';
  if (!road && !rail && !motorway) return;
  const portal = t.tunnelPortal[i]!;
  const into = portal === 0 ? 0 : 1 << (portal - 1);
  const { y0, sx, sz } = slope(city, i);
  // Plain roads and Junctions are flat; a roundabout's island and signs, a motorway's crash
  // barriers and a railway's signals and buffer stops stand in the way.
  const add = (frame: string, solid: 'none' | 'all' | 'walker' = 'none', lift = 0): void => {
    out.push(
      place(frame, 'network', i, x * M, y0 + lift, y * M, {
        sx,
        sz,
        solid: solid !== 'none',
        walkerOnly: solid === 'walker',
      }),
    );
  };
  // A junction run by traffic lights or a roundabout has its own road, and lights have their
  // poles (ADR-0017).
  const control = road ? controlAt(t, i) : TrafficControl.None;
  const roads = road ? roadMask({ roadAt: at(t.road) }, x, y) : 0;
  if (control === TrafficControl.Roundabout) add(roundaboutFrame(roads), 'all');
  else if (control === TrafficControl.Lights) {
    add(signalsRoadFrame(roads));
    out.push(
      place(trafficLightsFrame(roads, null), 'signals', i, x * M, y0, y * M, { solid: true }),
    );
  } else if (crossingKindOf(control)) {
    // A crossing or central reservation: its own road, and its signals or beacons (ADR-0018).
    const kind = crossingKindOf(control)!;
    const axis = roads === 0b1010 ? 'x' : 'y';
    add(pedCrossingRoadFrame(kind, axis));
    out.push(
      place(pedCrossingFrame(kind, axis, null), 'signals', i, x * M, y0, y * M, { solid: true }),
    );
  } else if (road) {
    add(roadFrame(roads | into));
    // A street light on every other plain straight (ADR-0018).
    const side =
      control === TrafficControl.None &&
      !rail &&
      portal === 0 &&
      t.bridge[i] === 0 &&
      t.junction[i] === 0 &&
      t.motorway[i] === 0
        ? streetLightSide(x, y, roads)
        : null;
    if (side !== null)
      out.push(place(streetLightFrame(side), 'streetlight', i, x * M, y0, y * M, { solid: true }));
    const axis = roads === 0b1010 ? 'x' : 'y';
    const camera =
      control === TrafficControl.SpeedCamera
        ? speedCameraFrame(axis)
        : control === TrafficControl.SpeedCameraVan
          ? speedCameraVanFrame(axis)
          : null;
    if (camera) out.push(place(camera, 'camera', i, x * M, y0, y * M, { solid: true }));
  } else if (motorway)
    add(motorwayFrame(roadMask({ roadAt: at(t.motorway) }, x, y)), 'all', MOTORWAY_LIFT);
  if (rail) {
    const mask = roadMask({ roadAt: at(t.rail) }, x, y) | into;
    add(road ? crossingFrame(mask) : railFrame(mask), 'walker');
  }
  if (road && t.junction[i] === 1) add(junctionFrame(roadMask({ roadAt: at(t.motorway) }, x, y)));
}

/**
 * Rock faces on tile `i`'s edges where its ground stands above a neighbour's: one panel per
 * Elevation step, with the grassy lip on top. Where a Tunnel entrance is cut into the face, the
 * entrance's headwall (part of the ground mesh, see `portal.ts`) stands in the lowest steps' place.
 */
function rockPlacements(city: City3D, i: number, out: Placement[]): void {
  const t = city.tiles;
  if (city.isWater(i)) return;
  const tx = i % city.width;
  const ty = (i - tx) / city.width;
  const level = t.elevation[i]!;
  // A ramp's or Approach's own sides are retaining walls (see `wallPlacements`).
  NEIGHBOURS.forEach((n, side) => {
    const nx = tx + n.x;
    const ny = ty + n.y;
    if (!city.inBounds(nx, ny)) return;
    const j = ny * city.width + nx;
    // Water lies at level 0 with its bed shelving from the shore, so only raised land has a face
    // down into it.
    const below = city.isWater(j) ? (level > 0 ? -1 : 0) : t.elevation[j]!;
    if (below >= level) return;
    // A ramp climbing to this tile meets its edge at this tile's level: its rise hides the face.
    // A Cutting meets its lower neighbour at that neighbour's level, so it has no face there.
    const ramp = city.ramp(i);
    if (ramp?.cutting && side === (ramp.dir + 2) % 4) return;
    const edge = edgePose(tx, ty, side);
    // The rock's relief dips a little behind its plane: stood that far out from the edge, none of
    // it falls behind the ground's own plain cliff, which would show through in patches.
    const pose = { ...edge, x: edge.x + n.x * ROCK_SETBACK, z: edge.z + n.y * ROCK_SETBACK };
    // A Tunnel entrance's headwall (part of the ground, see `portal.ts`) stands in the place of
    // the face's lowest steps.
    const portal = portalOn(city, i, side);
    const from = portal ? below + portal.steps : below;
    for (let k = from; k < level; k++)
      out.push(
        place(EXPLORE_FRAMES.rock, 'rock', i, pose.x, k * STEP_METRES, pose.z, { yaw: pose.yaw }),
      );
    out.push(
      place(EXPLORE_FRAMES.lip, 'lip', i, pose.x, level * STEP_METRES, pose.z, { yaw: pose.yaw }),
    );
  });
}

/**
 * Retaining walls along the sides of a ramp or Approach. Beside lower ground the wall holds up the
 * sloping road: its top follows the slope and it reaches down past the neighbour's ground. Beside
 * higher ground (a Cutting into the hill, or a ramp climbing past a hillside) it holds back the
 * hill: it stands on the neighbour's edge facing the road, level with the hill's top, and reaches
 * down past the road. The wall panel is 1 m tall with its top at 0, so it is sheared to follow a
 * slope and stretched down.
 */
function wallPlacements(city: City3D, i: number, out: Placement[]): void {
  const ramp = city.ramp(i);
  const approach = city.approach(i);
  if (!ramp && !approach) return;
  const dir = ramp ? ramp.dir : approach!.dir;
  const tx = i % city.width;
  const ty = (i - tx) / city.width;
  const base = (ramp ? ramp.base : city.tiles.elevation[i]!) * STEP_METRES;
  for (const side of [(dir + 1) % 4, (dir + 3) % 4]) {
    const n = NEIGHBOURS[side]!;
    const nx = tx + n.x;
    const ny = ty + n.y;
    const j = city.inBounds(nx, ny) ? ny * city.width + nx : -1;
    // A neighbour that is itself a ramp or Approach the same way needs no wall between them.
    if (j >= 0 && (city.ramp(j)?.dir === dir || city.approach(j)?.dir === dir)) continue;
    const pose = edgePose(tx, ty, side);
    // Surface height at the wall's two ends (local x = 0 and x = M along the edge), read a hair
    // inside this tile: exactly on its south or east edge would read the neighbour's ground.
    const along = (f: number): { x: number; z: number } => ({
      x: pose.x + Math.cos(pose.yaw) * f * M,
      z: pose.z - Math.sin(pose.yaw) * f * M,
    });
    const a = along(0.001);
    const b = along(0.999);
    const ha = city.groundHeight(a.x - n.x * 1e-3, a.z - n.y * 1e-3);
    const hb = city.groundHeight(b.x - n.x * 1e-3, b.z - n.y * 1e-3);
    const neighbour = j >= 0 ? (city.isWater(j) ? -1.5 : city.level(j)) : base;
    // Beside ground as high as the road's top end (and higher than its foot): hold back the hill.
    if (j >= 0 && neighbour + 0.02 >= Math.max(ha, hb) && neighbour > Math.min(ha, hb) + 0.02) {
      // Holding back the hill: on the neighbour's edge, facing the road.
      const hill = edgePose(nx, ny, (side + 2) % 4);
      out.push(
        place(EXPLORE_FRAMES.wall, 'wall', j, hill.x, neighbour, hill.z, {
          yaw: hill.yaw,
          sy: neighbour - Math.min(ha, hb) + 0.4,
          solid: false,
        }),
      );
      continue;
    }
    const depth = Math.max(ha, hb) - Math.min(neighbour, base) + 0.4;
    // Rise per metre along world x and z, from the ends.
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const run = Math.hypot(dx, dz);
    const grade = (hb - ha) / run;
    out.push(
      place(EXPLORE_FRAMES.wall, 'wall', i, pose.x, ha, pose.z, {
        yaw: pose.yaw,
        sx: (grade * dx) / run,
        sz: (grade * dz) / run,
        sy: depth,
        solid: false,
      }),
    );
  }
}

/** Trees on a forest tile: a few per tile, of the map's mix of kinds, in the season's frames. */
function treePlacements(city: City3D, i: number, season: Season, out: Placement[]): void {
  const t = city.tiles;
  if (t.terrain[i] !== Terrain.Trees || t.building[i] !== BuildingKind.None) return;
  if (t.road[i] || t.rail[i] || t.motorway[i]) return;
  const tx = i % city.width;
  const ty = (i - tx) / city.width;
  const y = city.level(i);
  for (let k = 0; k < TREES_PER_TILE; k++) {
    // The first tree is the map's own kind for the tile; the others vary round it.
    const kind =
      k === 0
        ? variantFor(tx, ty, TREE_FRAMES.length)
        : variantFor(tx * 7 + k, ty * 5 - k, TREE_FRAMES.length);
    const frame = seasonalFrame(TREE_FRAMES[kind]!, season);
    // Spots spread round the tile, nudged so a forest has no rows.
    const a = (k / TREES_PER_TILE) * Math.PI * 2 + hash01(tx, ty, k) * 1.2;
    const r = k === 0 ? 1.2 : 3.6 + hash01(ty, tx, k) * 1.4;
    const cx = (tx + 0.5) * M + Math.cos(a) * r;
    const cz = (ty + 0.5) * M + Math.sin(a) * r;
    const scale = 0.62 + hash01(tx, ty, k + 9) * 0.3;
    const yaw = hash01(ty, tx, k + 3) * Math.PI * 2;
    // Tree models stand in the middle of their tile: that point goes to the spot.
    out.push(
      place(frame, 'tree', i, cx, y, cz, { yaw, scale, solid: true, pivot: [M / 2, M / 2] }),
    );
  }
}

/** Every placement for the paused city in a season. */
export function cityPlacements(city: City3D, season: Season): Placement[] {
  const t = city.tiles;
  const { width, height } = city;
  const out: Placement[] = [];
  for (let i = 0; i < width * height; i++) {
    const x = i % width;
    const y = (i - x) / width;
    const level = city.level(i);
    networkPlacements(city, i, out);
    rockPlacements(city, i, out);
    wallPlacements(city, i, out);
    treePlacements(city, i, season, out);

    // Empty zoned tiles show their zone's tint.
    if (t.building[i] === BuildingKind.None) {
      const zone = zoneFrame(t.zone[i]!, t.density[i]);
      if (zone) out.push(place(zone, 'zone', i, x * M, level, y * M));
    }

    // Bridge decks over the tile.
    const deck = city.deck(i);
    if (deck)
      out.push(place(bridgeFrame(deck.id, deck.axis, deck.piece), 'deck', i, x * M, level, y * M));

    // Power lines join each other and the power plants beside them.
    if (t.powerLine[i] === 1) {
      let mask = 0;
      NEIGHBOURS.forEach((n, bit) => {
        const nx = x + n.x;
        const ny = y + n.y;
        if (!city.inBounds(nx, ny)) return;
        const j = ny * width + nx;
        if (t.powerLine[j] === 1 || isPowerPlantKind(t.building[j]!)) mask |= 1 << bit;
      });
      out.push(place(powerLineFrame(mask), 'utility', i, x * M, level, y * M, { solid: true }));
    }
    if (t.floodWall[i] === 1) {
      let mask = 0;
      NEIGHBOURS.forEach((n, bit) => {
        const nx = x + n.x;
        const ny = y + n.y;
        if (city.inBounds(nx, ny) && t.floodWall[ny * width + nx] === 1) mask |= 1 << bit;
      });
      out.push(place(floodWallFrame(mask), 'utility', i, x * M, level, y * M, { solid: true }));
    }

    // Buildings, at their Lot's origin tile.
    const kind = t.building[i]!;
    if (kind !== BuildingKind.None && t.lot[i] === i + 1) {
      const frame =
        kind === BuildingKind.Station
          ? stationFrame(
              (x > 0 && t.rail[i - 1] === 1) || (x < width - 1 && t.rail[i + 1] === 1) ? 'x' : 'y',
            )
          : buildingFrame(kind, t.lotSize[i]!, variantFor(x, y, 7), t.density[i], t.level[i]);
      if (frame) out.push(place(frame, 'building', i, x * M, level, y * M, { solid: true }));
    }

    // Tunnels, at their floor, sloping along straight runs between differing floors and down or
    // up to an entrance's level at its mouth, as the floor the Explorer walks on does.
    const tunnel = city.tunnels.get(i);
    if (tunnel) {
      const straightX = tunnel.mask === 0b1010;
      const straightZ = tunnel.mask === 0b0101;
      const edge = (side: number): number => city.tunnelEdgeFloor(i, side);
      let y0 = tunnel.floor;
      let sx = 0;
      let sz = 0;
      if (straightX) {
        y0 = edge(3);
        sx = (edge(1) - y0) / M;
      } else if (straightZ) {
        y0 = edge(0);
        sz = (edge(2) - y0) / M;
      }
      out.push(
        place(tunnelFrame(tunnel.network, tunnel.mask), 'tunnel', i, x * M, y0, y * M, {
          sx,
          sz,
        }),
      );
    }
  }
  return out;
}

/** Height of an Approach's surface in metres at its tile's far (low) and near (high) edges. */
export function approachRise(city: City3D, i: number): { low: number; high: number } | null {
  const a = city.approach(i);
  return a ? { low: pixelsToMetres(a.low), high: pixelsToMetres(a.high) } : null;
}

/** Re-exported for the scene: the fraction across a tile towards a side. */
export { towards };

/** The crossing (or central reservation) on each tile of the city that has one (ADR-0018). */
export function crossingTiles(city: City3D): Map<number, CrossingKind> {
  const out = new Map<number, CrossingKind>();
  const t = city.tiles;
  for (let i = 0; i < t.trafficControl.length; i++) {
    if (t.trafficControl[i] === 0) continue;
    const kind = crossingKindOf(controlAt(t, i));
    if (kind) out.set(i, kind);
  }
  return out;
}
