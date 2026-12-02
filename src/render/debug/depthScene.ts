/**
 * Dev-only depth-sorting test scene (PRD §6.6, §10): placeholder 1x1, 2x2 and 3x3 buildings in
 * deliberately tricky overlaps. Open it with `?scene=depth` in a dev or preview build.
 */
import { ObjectLayer } from '../depth';
import type { BuildingPlacement } from '../objects';

export const DEPTH_SCENE_SIZE = 14;

const building = (x: number, y: number, size: 1 | 2 | 3, frame: string): BuildingPlacement => ({
  footprint: { x, y, w: size, h: size, z: 0, layer: ObjectLayer.Building },
  frame,
});

/** Each group is a named tricky case. */
export const DEPTH_SCENE: readonly {
  readonly name: string;
  readonly buildings: readonly BuildingPlacement[];
}[] = [
  {
    name: 'Tall 1x1 in front of a short 3x3, plus 1x1s hugging both front faces',
    buildings: [
      building(1, 1, 3, 'buildings/factory_l1_3x3_a'),
      building(4, 1, 1, 'buildings/tower_l3_1x1_a'), // in front of the right-hand face
      building(1, 4, 1, 'buildings/house_l1_1x1_a'), // in front of the left-hand face
      building(4, 4, 1, 'buildings/tower_l3_1x1_a'), // in front of the front corner
    ],
  },
  {
    name: 'Short 1x1 behind a tall 2x2, and a 2x2 beside a 1x1',
    buildings: [
      building(8, 1, 1, 'buildings/house_l1_1x1_a'), // behind
      building(8, 2, 2, 'buildings/office_l2_2x2_a'),
      building(10, 2, 1, 'buildings/house_l1_1x1_a'), // right-hand neighbour
      building(10, 3, 1, 'buildings/tower_l3_1x1_a'),
    ],
  },
  {
    name: 'Multi-tile next to multi-tile, offset by one tile',
    buildings: [
      building(1, 8, 2, 'buildings/shop_l1_2x2_a'),
      building(3, 9, 2, 'buildings/office_l2_2x2_a'),
      building(0, 11, 3, 'buildings/factory_l1_3x3_a'),
      building(5, 8, 1, 'buildings/tower_l3_1x1_a'),
    ],
  },
  {
    name: 'A row of towers in front of a row of houses',
    buildings: [
      ...[8, 9, 10, 11].map((x) => building(x, 8, 1, 'buildings/house_l1_1x1_a')),
      ...[8, 9, 10, 11].map((x) => building(x, 9, 1, 'buildings/tower_l3_1x1_a')),
      building(8, 11, 2, 'buildings/shop_l1_2x2_a'),
      building(10, 11, 1, 'buildings/tower_l3_1x1_a'),
    ],
  },
];

export const DEPTH_SCENE_BUILDINGS: readonly BuildingPlacement[] = DEPTH_SCENE.flatMap(
  (g) => g.buildings,
);
