/**
 * The sprite of a Bridge Approach (see `bridges.ts`): a tile's ground frames mapped onto a sloped
 * quad with a mesh, standing on a retaining wall whose faces towards the viewer are drawn in the
 * shade (down-right) and the light (down-left), with a coping along their tops. Rendered once to
 * a texture anchored at the tile's bottom corner.
 */
import { Container, Graphics, MeshSimple, Rectangle, type Renderer, type Texture } from 'pixi.js';
import type { ApproachDirection } from './bridges';
import { TILE_H, TILE_W } from './projection';

/** Retaining wall colours: concrete, like the Bridge abutments. */
const WALL = { shade: 0x8f8b82, light: 0xc8c3b6, coping: 0xe6e2d8, foot: 0x6d6a63 } as const;

/** Corners clockwise from the top, relative to the bottom corner: top, right, bottom, left. */
const CORNERS = [
  [0, -TILE_H],
  [TILE_W / 2, -TILE_H / 2],
  [0, 0],
  [-TILE_W / 2, -TILE_H / 2],
] as const;

/** Which corners stand at the high (Bridge) edge for each direction, as in a ground ramp. */
const HIGH_CORNERS: Record<ApproachDirection, readonly number[]> = {
  0: [0, 1],
  1: [1, 2],
  2: [2, 3],
  3: [3, 0],
};

/**
 * Renders an Approach rising towards view direction `dir`, `low` pixels above the ground at its far
 * edge and `high` at its Bridge edge. `sources` are its ground frames, bottom first.
 */
export function approachTexture(
  renderer: Renderer,
  sources: readonly Texture[],
  dir: ApproachDirection,
  low: number,
  high: number,
): Texture {
  const heights = CORNERS.map((_, k) => (HIGH_CORNERS[dir].includes(k) ? high : low));
  const up = (k: number): [number, number] => [CORNERS[k]![0], CORNERS[k]![1] - heights[k]!];
  const base = (k: number): [number, number] => [CORNERS[k]![0], CORNERS[k]![1]];
  const target = new Container();
  const walls = new Graphics();
  // The two faces towards the viewer: right (corners 1 to 2) and left (2 to 3).
  for (const [a, b, fill] of [
    [1, 2, WALL.shade],
    [2, 3, WALL.light],
  ] as const) {
    if (heights[a]! + heights[b]! === 0) continue;
    walls.poly([...up(a), ...up(b), ...base(b), ...base(a)]).fill(fill);
    walls
      .moveTo(...base(a))
      .lineTo(...base(b))
      .stroke({ color: WALL.foot, width: 1.5, alpha: 0.6 });
  }
  target.addChild(walls);
  const vertices = new Float32Array(CORNERS.flatMap((_, k) => up(k)));
  const uvs = new Float32Array([0.5, 0, 1, 0.5, 0.5, 1, 0, 0.5]);
  const indices = new Uint32Array([0, 1, 2, 0, 2, 3]);
  for (const texture of sources)
    target.addChild(new MeshSimple({ texture, vertices, uvs, indices }));
  // A coping along the top of the side wall towards the viewer, over the edge of the road. (Not
  // across the road: its ends meet the deck and the ground.)
  const coping = new Graphics();
  const [a, b] = dir === 0 || dir === 2 ? [1, 2] : [2, 3];
  if (heights[a]! + heights[b]! > 0)
    coping
      .moveTo(...up(a))
      .lineTo(...up(b))
      .stroke({ color: WALL.coping, width: 2 });
  target.addChild(coping);
  const texture = renderer.generateTexture({
    target,
    frame: new Rectangle(-TILE_W / 2, -TILE_H - high, TILE_W, TILE_H + high),
    resolution: 2,
  });
  target.destroy({ children: true });
  return texture;
}
