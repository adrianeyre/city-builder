/**
 * The 3D city's contents (#106): built from the same state and frame rules as the map, every
 * Building, network piece and Elevation step in its place; the camera's wall rule (#108); the GLB
 * manifest and the shared scale (#105).
 */
import { existsSync, readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4 } from 'three';
import { describe, expect, it } from 'vitest';
import { blocked, thirdPerson } from '../../src/explore/cameraRig';
import {
  ACCESSORY_SLOTS,
  ALL_SLOTS,
  FACE_FEATURES,
  parseManifest,
} from '../../src/explore/manifest';
import {
  cityPlacements,
  edgePose,
  MOTORWAY_LIFT,
  TREES_PER_TILE,
  tunnelFrame,
} from '../../src/explore/placements';
import { portalEdges } from '../../src/explore/portal';
import { surfaceClass, Surface } from '../../src/explore/scene/surfaces';
import { unquantized } from '../../src/explore/scene/models';
import { buildTerrain, createGroundMaterial } from '../../src/explore/scene/terrain';
import { METRES_PER_TILE, ROCK_SETBACK, STEP_METRES, DECK_METRES } from '../../src/explore/units';
import { buildingFrame, stationFrame } from '../../src/render/frames';
import { variantFor } from '../../src/render/variant';
import { bridgeCode } from '../../src/sim/networks';
import { BuildingKind, Density, tileIndex, Terrain, Zone } from '../../src/sim/world';
import { addLot, addWater } from '../sim/helpers';
import { cityOf, col, flat, M, paint, row } from './helpers';

describe('placements', () => {
  it('puts every Building at its Lot origin, with the map’s own frame, at its Elevation', () => {
    const world = flat(12);
    world.elevation.fill(1);
    addLot(world, 2, 3, 2, BuildingKind.Library);
    addLot(world, 6, 6, 3, BuildingKind.Residential);
    world.level[tileIndex(world, 6, 6)] = 2;
    world.density[tileIndex(world, 6, 6)] = Density.High;
    const { city } = cityOf(world);
    const buildings = cityPlacements(city, 'summer').filter((p) => p.kind === 'building');
    expect(buildings).toHaveLength(2);
    const lib = buildings.find((b) => b.tile === tileIndex(world, 2, 3))!;
    expect(lib.frame).toBe(buildingFrame(BuildingKind.Library, 2, variantFor(2, 3, 7)));
    expect([lib.x, lib.y, lib.z]).toEqual([2 * M, STEP_METRES, 3 * M]);
    const flats = buildings.find((b) => b.tile === tileIndex(world, 6, 6))!;
    expect(flats.frame).toBe('buildings/flats_l2_3x3_a');
  });

  it('auto-tiles roads, rail, Level crossings, motorways and Junctions with the map’s masks', () => {
    const world = flat(10);
    paint(world, 'road', row(1, 5, 4));
    paint(world, 'rail', col(3, 1, 7));
    paint(world, 'motorway', [...col(7, 0, 9), ...col(8, 0, 9)]);
    paint(world, 'road', [[6, 4]]);
    world.junction[tileIndex(world, 6, 4)] = 1;
    const { city } = cityOf(world);
    const at = (x: number, y: number) =>
      cityPlacements(city, 'summer')
        .filter((p) => p.kind === 'network' && p.tile === tileIndex(world, x, y))
        .map((p) => p.frame);
    expect(at(2, 4)).toEqual(['roads/road_l1_1x1_m10']);
    // Rail over a road is a Level crossing, drawn over the road.
    expect(at(3, 4)).toEqual(['roads/road_l1_1x1_m10', 'rail/crossing_l1_1x1_m05']);
    expect(at(3, 2)).toEqual(['rail/rail_l1_1x1_m05']);
    expect(at(7, 5)).toEqual(['motorway/motorway_l1_1x1_m07']);
    // The Junction's slip road joins the motorway beside it (east).
    expect(at(6, 4)).toEqual(['roads/road_l1_1x1_m08', 'motorway/junction_l1_1x1_m02']);
  });

  it('lifts a motorway just clear of the ground, so the grass does not show through its asphalt', () => {
    const world = flat(6);
    paint(world, 'road', row(0, 5, 1));
    paint(world, 'motorway', [...row(0, 5, 3), ...row(0, 5, 4)]);
    const { city } = cityOf(world);
    const net = (x: number, y: number) =>
      cityPlacements(city, 'summer').find(
        (p) => p.kind === 'network' && p.tile === tileIndex(world, x, y),
      )!;
    const ground = city.groundHeight(2 * M + 1e-3, 3 * M + 1e-3);
    expect(MOTORWAY_LIFT).toBeGreaterThan(0);
    expect(net(2, 3).y).toBeCloseTo(ground + MOTORWAY_LIFT, 6);
    expect(net(2, 1).y).toBeCloseTo(ground, 6);
  });

  it('a ramp’s road is sheared to its slope, with retaining walls along its sides', () => {
    const world = flat(8);
    paint(world, 'road', row(0, 7, 4));
    for (let x = 4; x < 8; x++)
      for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, x, y)] = 1;
    const { city } = cityOf(world);
    const all = cityPlacements(city, 'summer');
    const ramp = all.find((p) => p.kind === 'network' && p.tile === tileIndex(world, 3, 4))!;
    expect(ramp.y).toBeCloseTo(0, 2);
    expect(ramp.sx).toBeCloseTo(STEP_METRES / M, 3);
    expect(ramp.sz).toBeCloseTo(0, 5);
    const walls = all.filter((p) => p.kind === 'wall' && p.tile === tileIndex(world, 3, 4));
    expect(walls).toHaveLength(2);
  });

  it('a road turning at the foot of a step climbs a Cutting, walled against the hill', () => {
    const world = flat(8);
    // North along column 3 to a corner at (3, 4), then east up onto the hill from column 4.
    paint(world, 'road', [...col(3, 4, 7), ...row(3, 7, 4)]);
    for (let x = 4; x < 8; x++)
      for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, x, y)] = 1;
    const { city } = cityOf(world);
    // The corner stays flat; the tile above it slopes from the corner's level up to the hill's.
    expect(city.ramp(tileIndex(world, 3, 4))).toBeNull();
    expect(city.ramp(tileIndex(world, 4, 4))).toMatchObject({ dir: 1, base: 0, cutting: true });
    expect(city.groundHeight(4 * M + 0.01, 4.5 * M)).toBeCloseTo(0, 2);
    expect(city.groundHeight(4.5 * M, 4.5 * M)).toBeCloseTo(STEP_METRES / 2, 3);
    expect(city.groundHeight(5 * M - 0.01, 4.5 * M)).toBeCloseTo(STEP_METRES, 2);
    const all = cityPlacements(city, 'summer');
    const road = all.find((p) => p.kind === 'network' && p.tile === tileIndex(world, 4, 4))!;
    expect(road.y).toBeCloseTo(0, 2);
    expect(road.sx).toBeCloseTo(STEP_METRES / M, 3);
    // No Rock face across the road where the Cutting meets the corner.
    expect(all.filter((p) => p.kind === 'rock' && p.tile === tileIndex(world, 4, 4))).toEqual([]);
    expect(all.filter((p) => p.kind === 'lip' && p.tile === tileIndex(world, 4, 4))).toEqual([]);
    // The hillside either side is held back by a wall on its own edge, facing the road, level
    // with the hill's top and reaching down below the road.
    for (const [y, side] of [
      [3, 2],
      [5, 0],
    ] as const) {
      const [wall] = all.filter((p) => p.kind === 'wall' && p.tile === tileIndex(world, 4, y));
      const pose = edgePose(4, y, side);
      expect(wall).toMatchObject({ x: pose.x, z: pose.z, yaw: pose.yaw, sx: 0, sz: 0 });
      expect(wall!.y).toBeCloseTo(STEP_METRES);
      expect(wall!.sy).toBeGreaterThan(STEP_METRES);
    }
  });

  it('a Junction at the foot of a step is climbed by a Cutting; a straight foot keeps its ramp', () => {
    const world = flat(8);
    paint(world, 'road', [...col(3, 1, 7), ...row(3, 7, 4)]);
    paint(world, 'junction', [[3, 4]]);
    for (let x = 4; x < 8; x++)
      for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, x, y)] = 1;
    expect(cityOf(world).city.ramp(tileIndex(world, 4, 4))?.cutting).toBe(true);
    const straight = flat(8);
    paint(straight, 'road', row(0, 7, 4));
    for (let x = 4; x < 8; x++)
      for (let y = 0; y < 8; y++) straight.elevation[tileIndex(straight, x, y)] = 1;
    const { city } = cityOf(straight);
    expect(city.ramp(tileIndex(straight, 3, 4))?.cutting).toBe(false);
    expect(city.ramp(tileIndex(straight, 4, 4))).toBeNull();
  });

  it('stands Rock faces a little out from the edge, so the ground behind never shows through', () => {
    const world = flat(8);
    for (let y = 0; y < 8; y++) world.elevation[tileIndex(world, 4, y)] = 1;
    const { city } = cityOf(world);
    const faces = cityPlacements(city, 'summer').filter(
      (p) => p.kind === 'rock' && p.tile === tileIndex(world, 4, 2),
    );
    expect(faces.map((p) => p.x).sort((a, b) => a - b)).toEqual([
      4 * M - ROCK_SETBACK,
      5 * M + ROCK_SETBACK,
    ]);
  });

  it('puts a Rock face panel on every Elevation step, and a headwall at a Tunnel entrance', () => {
    const world = flat(9);
    for (let y = 0; y < 9; y++) world.elevation[tileIndex(world, 4, y)] = 3;
    paint(world, 'road', [...row(0, 3, 4), ...row(5, 8, 4)]);
    paint(world, 'roadTunnel', [[4, 4]]);
    world.tunnelPortal[tileIndex(world, 3, 4)] = 2;
    world.tunnelPortal[tileIndex(world, 5, 4)] = 4;
    const { city } = cityOf(world);
    const all = cityPlacements(city, 'summer');
    const onTile = (x: number, y: number, kind: string) =>
      all.filter((p) => p.kind === kind && p.tile === tileIndex(world, x, y));
    // An ordinary rock tile: three steps on each of its two open sides, and a lip on each.
    expect(onTile(4, 1, 'rock')).toHaveLength(6);
    expect(onTile(4, 1, 'lip')).toHaveLength(2);
    expect(
      onTile(4, 1, 'rock')
        .map((p) => p.y)
        .sort(),
    ).toEqual([0, 0, STEP_METRES, STEP_METRES, 2 * STEP_METRES, 2 * STEP_METRES].sort());
    // Where the entrances are cut, the portal's headwall (part of the ground) covers the face up
    // to three steps, so no rock panel stands there.
    expect(onTile(4, 4, 'rock')).toHaveLength(0);
    expect(onTile(4, 4, 'lip')).toHaveLength(2);
    expect(portalEdges(city).map((p) => [p.side, p.steps, p.bored, p.network])).toEqual([
      [1, 3, true, 'road'],
      [3, 3, true, 'road'],
    ]);
    // And the tunnel itself, open east and west.
    expect(onTile(4, 4, 'tunnel').map((p) => p.frame)).toEqual([tunnelFrame('road', 0b1010)]);
    // The face looks out of the tile: west at x = 4 M.
    const west = edgePose(4, 4, 3);
    expect(west).toEqual({ x: 4 * M, z: 5 * M, yaw: Math.PI / 2 });
  });

  it('places Bridge decks, the Station on its track, trees in the season, and zone tints', () => {
    const world = flat(12);
    addWater(world, 4, 0, 6, 11);
    paint(world, 'road', row(0, 11, 2));
    for (let x = 4; x <= 6; x++) world.bridge[tileIndex(world, x, 2)] = bridgeCode('beam');
    paint(world, 'rail', row(0, 3, 8));
    addLot(world, 1, 8, 1, BuildingKind.Station);
    world.terrain[tileIndex(world, 9, 9)] = Terrain.Trees;
    world.zone[tileIndex(world, 10, 10)] = Zone.Commercial;
    const { city } = cityOf(world);
    const all = cityPlacements(city, 'winter');
    const decks = all.filter((p) => p.kind === 'deck').map((p) => p.frame);
    expect(decks).toEqual([
      'bridges/beam_l1_1x1_xs',
      'bridges/beam_l1_1x1_xm',
      'bridges/beam_l1_1x1_xe',
    ]);
    expect(all.find((p) => p.kind === 'building')!.frame).toBe(stationFrame('x'));
    const trees = all.filter((p) => p.kind === 'tree');
    expect(trees).toHaveLength(TREES_PER_TILE);
    for (const t of trees) {
      expect(t.frame).toMatch(/^trees\/tree-winter_l1_1x1_[a-h]$/);
      expect(Math.floor(t.x / M)).toBe(9);
      expect(Math.floor(t.z / M)).toBe(9);
    }
    expect(all.find((p) => p.kind === 'zone')!.frame).toBe('zones/commercial_l1_1x1_a');
    // Decks stand on the water tiles' level; the walk surface is a deck's height above it.
    expect(city.deckHeight(tileIndex(world, 5, 2))).toBeCloseTo(DECK_METRES);
  });
});

describe('the ground', () => {
  it('has no holes where the land steps up diagonally, at the corners of its cliffs', () => {
    const world = flat(8);
    // A hillside that climbs corner to corner, so cliffs meet raised land at their ends.
    const rows = [
      '00000000',
      '00000011',
      '00000111',
      '00001111',
      '00011111',
      '00111112',
      '00011122',
      '00000000',
    ];
    rows.forEach((r, y) =>
      [...r].forEach((c, x) => (world.elevation[tileIndex(world, x, y)] = Number(c))),
    );
    const { city } = cityOf(world);
    const material = createGroundMaterial({
      grassA: null,
      grassB: null,
      grassColour: new Color(),
      rock: null,
      waterNormal: null,
    });
    const [mesh] = buildTerrain(city, material, new Group());
    const pos = mesh!.geometry.getAttribute('position').array;
    const point = (k: number): string =>
      [pos[k * 3]!, pos[k * 3 + 1]!, pos[k * 3 + 2]!].map((v) => v.toFixed(3)).join(',');
    // Every edge of every triangle, counted: inside the map each is shared by two triangles.
    const edges = new Map<string, number>();
    for (let t = 0; t < pos.length / 9; t++) {
      const p = [point(t * 3), point(t * 3 + 1), point(t * 3 + 2)];
      if (new Set(p).size < 3) continue;
      for (let e = 0; e < 3; e++) {
        const [a, b] = [p[e]!, p[(e + 1) % 3]!].sort();
        edges.set(`${a}|${b}`, (edges.get(`${a}|${b}`) ?? 0) + 1);
      }
    }
    const edge = 8 * M;
    const onMapEdge = (q: string): boolean => {
      const [x, y, z] = q.split(',').map(Number);
      return x === 0 || z === 0 || x === edge || z === edge || y! < 0;
    };
    const open = [...edges]
      .filter(([, n]) => n === 1)
      .map(([k]) => k.split('|') as [string, string])
      .filter(([a, b]) => !onMapEdge(a) && !onMapEdge(b))
      // A two-step cliff meets two one-step cliffs along one upright line: no gap there.
      .filter(([a, b]) => {
        const [ax, , az] = a.split(',');
        const [bx, , bz] = b.split(',');
        return ax !== bx || az !== bz;
      });
    expect(open).toEqual([]);
  });
});

describe('the third-person camera', () => {
  it('stops short of a wall instead of going through it', () => {
    const t = cityOf(flat(8));
    // A tall wall right behind the Explorer (west of them, as they face east).
    const world = { city: t.city, topAt: (x: number) => (x < 3 * M && x > 2 * M ? 20 : -Infinity) };
    const pose = thirdPerson(world, 3.5 * M, 1.6, 4 * M, Math.PI / 2, -0.2, 9);
    expect(pose.x).toBeGreaterThanOrEqual(3 * M);
    const open = thirdPerson(
      { city: t.city, topAt: () => -Infinity },
      3.5 * M,
      1.6,
      4 * M,
      Math.PI / 2,
      -0.2,
      9,
    );
    expect(3.5 * M - open.x).toBeGreaterThan(8);
  });

  it('never goes below the ground, and stays inside a Tunnel', () => {
    const world = flat(9);
    for (let y = 0; y < 9; y++) world.elevation[tileIndex(world, 4, y)] = 3;
    paint(world, 'road', [...row(0, 3, 4), ...row(5, 8, 4)]);
    paint(world, 'roadTunnel', [[4, 4]]);
    world.tunnelPortal[tileIndex(world, 3, 4)] = 2;
    world.tunnelPortal[tileIndex(world, 5, 4)] = 4;
    const t = cityOf(world);
    const w = { city: t.city, topAt: () => -Infinity };
    expect(blocked(w, 2 * M, -0.5, 2 * M, 1.6)).toBe(true);
    // Inside the tunnel, looking down from high up: the camera stays under the roof.
    const pose = thirdPerson(w, 4.5 * M, 1.6, 4.5 * M, Math.PI / 2, -1.1, 9);
    expect(pose.y).toBeLessThan(6.2);
    // And not through the tunnel's side wall.
    const side = thirdPerson(w, 4.5 * M, 1.6, 4.5 * M, 0, -0.1, 9);
    expect(side.z).toBeGreaterThan(4.5 * M - 4.6);
  });
});

describe('surface classes', () => {
  it('reads the material from its palette name', () => {
    expect(surfaceClass('brick_red')).toBe(Surface.Brick);
    expect(surfaceClass('roof_terracotta')).toBe(Surface.RoofTile);
    expect(surfaceClass('roof_slate')).toBe(Surface.Slate);
    expect(surfaceClass('glass_dark')).toBe(Surface.Glass);
    expect(surfaceClass('grass_tile')).toBe(Surface.Lawn);
    expect(surfaceClass('leaf_dark')).toBe(Surface.Foliage);
    expect(surfaceClass('water_tile')).toBe(Surface.Water);
    expect(surfaceClass('custom_car_red')).toBe(Surface.Plain);
    expect(surfaceClass('tint_a')).toBe(Surface.TintA);
    expect(surfaceClass('lips')).toBe(Surface.Lips);
    expect(surfaceClass('hair')).toBe(Surface.Hair);
    expect(surfaceClass('stubble')).toBe(Surface.Hair);
    expect(surfaceClass('iris')).toBe(Surface.Iris);
    // Item materials never pick up building-scale detail by accident.
    expect(surfaceClass('item_hair_tie')).toBe(Surface.Plain);
    expect(surfaceClass('paving.001')).toBe(Surface.Paving);
  });
});

describe('the GLB manifest', () => {
  it('keeps every well-formed entry and skips the rest', () => {
    const m = parseManifest({
      version: 1,
      metresPerTile: 13,
      stepMetres: 2.65,
      deckMetres: 4.98,
      models: {
        'buildings/a_l1_1x1_a': {
          file: 'a.glb',
          bounds: [
            [0, 0, 0],
            [13, 9, 13],
          ],
          yaw: 0,
        },
        'vehicles/x_l1_1x1_yp': {
          file: 'x.glb',
          yaw: 7,
          bounds: [
            [3, 0, 5],
            [10, 2, 8],
          ],
          anchor: [6.5, 0, 6.5],
          wheels: ['wheel_fl', { node: 'wheel_fr', steers: true }, 3],
        },
        bad: { file: 'b.glb' },
      },
      explorer: { figures: [{ id: 'f', build: 'slim', file: 'f.glb' }, { id: 'broken' }] },
    });
    expect([...m.models.keys()]).toEqual(['buildings/a_l1_1x1_a', 'vehicles/x_l1_1x1_yp']);
    expect(m.models.get('vehicles/x_l1_1x1_yp')!.yaw).toBe(3);
    expect(m.models.get('vehicles/x_l1_1x1_yp')!.wheels).toEqual(['wheel_fl', 'wheel_fr']);
    expect(m.models.get('vehicles/x_l1_1x1_yp')!.steering).toEqual(['wheel_fr']);
    expect(m.explorer.figures.map((f) => f.id)).toEqual(['f']);
    expect(m.explorer.slots.top).toEqual([]);
    expect(m.explorer.held).toEqual([]);
    expect(m.explorer.carry.forward.elbow).toBeGreaterThan(45);
  });

  it("reads the Explorer's face choices, colours and held items", () => {
    const m = parseManifest({
      explorer: {
        builds: { slim: { joints: {}, grips: { grip: [-0.3, 0.8, 0.05], hold: 'x' } } },
        figures: [
          {
            id: 'f',
            build: 'slim',
            file: 'f.glb',
            skinTone: '#AABBCC',
            face: { eyes: 'round', beard: 7 },
          },
        ],
        face: { eyes: [{ id: 'round', name: 'Round' }, { name: 'no id' }], glasses: 'x' },
        skinTones: ['#ffeedd', 'beige'],
        held: [
          { id: 'cup', name: 'Cup', file: 'c.glb', carry: 'forward', grip: 'hold' },
          { id: 'odd', file: 'o.glb', carry: 'sideways' },
          { name: 'no id' },
        ],
        carry: { forward: { shoulder: 10, elbow: 70 } },
      },
    });
    const x = m.explorer;
    expect(x.builds['slim']!.grips).toEqual({ grip: [-0.3, 0.8, 0.05] });
    expect(x.figures[0]!.skinTone).toBe('#aabbcc');
    expect(x.figures[0]!.face).toMatchObject({ eyes: 'round', beard: null, nose: null });
    expect(x.face.eyes).toEqual([{ id: 'round', name: 'Round' }]);
    expect(x.face.glasses).toEqual([]);
    expect(x.skinTones).toEqual(['#ffeedd']);
    expect(x.held).toEqual([
      { id: 'cup', name: 'Cup', file: 'c.glb', carry: 'forward', grip: 'hold' },
      { id: 'odd', name: 'odd', file: 'o.glb', carry: 'down', grip: 'grip' },
    ]);
    expect(x.carry.forward).toEqual({ shoulder: 10, elbow: 70 });
    expect(x.carry.down.shoulder).toBe(0);
  });

  it('ships the held items, hair styles, accessories and every face feature for every Figure', () => {
    const path = 'public/explore/manifest.json';
    if (!existsSync(path)) return;
    const x = parseManifest(JSON.parse(readFileSync(path, 'utf8'))).explorer;
    // Older art (before hair styles were their own choice) has 20 items and six face features.
    const v2 = x.hair.length > 0;
    expect(x.held.length).toBeGreaterThanOrEqual(v2 ? 26 : 20);
    expect(new Set(x.held.map((h) => h.id)).size).toBe(x.held.length);
    for (const h of x.held) expect(existsSync(`public/explore/${h.file}`)).toBe(true);
    const features = v2 ? FACE_FEATURES : FACE_FEATURES.filter((f) => x.face[f].length > 0);
    for (const f of features) expect(x.face[f].length).toBeGreaterThanOrEqual(4);
    for (const fig of x.figures) for (const f of FACE_FEATURES) expect(f in fig.face).toBe(true);
    for (const b of Object.values(x.builds)) expect(b.grips.grip && b.grips.hold).toBeTruthy();
    expect(x.skinTones.length).toBeGreaterThanOrEqual(10);
    if (!v2) return;
    // Every hair style on every Figure, each Figure's own among them.
    expect(x.hair.length).toBeGreaterThanOrEqual(19);
    for (const h of x.hair)
      for (const fig of x.figures) {
        expect(h.files[fig.id]).toBeTruthy();
        expect(existsSync(`public/explore/${h.files[fig.id]}`)).toBe(true);
      }
    for (const fig of x.figures) expect(x.hair.map((h) => h.id)).toContain(fig.hairStyle);
    for (const slot of ACCESSORY_SLOTS) expect(x.slots[slot].length).toBeGreaterThanOrEqual(2);
    for (const slot of ALL_SLOTS)
      for (const style of x.slots[slot])
        for (const build of Object.keys(x.builds)) expect(style.files[build]).toBeTruthy();
  });

  it('uses the same metres per tile and step height as the art export', () => {
    const path = 'public/explore/manifest.json';
    if (!existsSync(path)) return;
    const m = parseManifest(JSON.parse(readFileSync(path, 'utf8')));
    expect(m.metresPerTile).toBe(METRES_PER_TILE);
    expect(m.stepMetres).toBeCloseTo(STEP_METRES, 3);
    expect(m.deckMetres).toBeCloseTo(DECK_METRES, 3);
  });
});

describe('textured models', () => {
  it('keep their full size when a quantized GLB is moved into place', () => {
    // A Rock face as exported: x from -1 to 1 as normalized int16, under a node scaled by 6.5.
    const g = new BufferGeometry();
    g.setAttribute(
      'position',
      new BufferAttribute(new Int16Array([-32767, 0, 0, 32767, 0, 0, 0, 32767, 0]), 3, true),
    );
    const placed = unquantized(g).applyMatrix4(
      new Matrix4().makeScale(6.5, 6.5, 6.5).setPosition(6.5, 0, 0),
    );
    const x = placed.getAttribute('position');
    expect([x.getX(0), x.getX(1), x.getY(2)].map((v) => Math.round(v * 100) / 100)).toEqual([
      0, 13, 6.5,
    ]);
  });
});
