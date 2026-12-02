import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  applyPatch,
  canPlaceRoad,
  isCommand,
  rectTiles,
  roadLine,
} from '../../src/sim/commands';
import {
  cloneWorld,
  createWorld,
  Terrain,
  tileIndex,
  worldsEqual,
  type World,
} from '../../src/sim/world';

function flatWorld(size = 10): World {
  return createWorld(size, size, 1);
}

describe('roadLine', () => {
  it('runs along the dominant axis of the drag', () => {
    expect(roadLine({ x: 1, y: 1 }, { x: 4, y: 2 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 4, y: 1 },
    ]);
    expect(roadLine({ x: 2, y: 5 }, { x: 3, y: 2 })).toEqual([
      { x: 2, y: 5 },
      { x: 2, y: 4 },
      { x: 2, y: 3 },
      { x: 2, y: 2 },
    ]);
    expect(roadLine({ x: 3, y: 3 }, { x: 3, y: 3 })).toEqual([{ x: 3, y: 3 }]);
  });

  it('rectTiles covers the inclusive rectangle', () => {
    expect(rectTiles({ x: 2, y: 2 }, { x: 1, y: 1 })).toHaveLength(4);
  });
});

describe('placeRoad', () => {
  it('places a straight line of road tiles', () => {
    const world = flatWorld();
    const patch = applyCommand(world, {
      type: 'placeRoad',
      from: { x: 1, y: 1 },
      to: { x: 5, y: 1 },
    });
    expect(patch.indices).toHaveLength(5);
    for (let x = 1; x <= 5; x++) expect(world.road[tileIndex(world, x, 1)]).toBe(1);
  });

  it('cannot place roads on water at ground level: a drag across it builds a bridge', () => {
    const world = flatWorld();
    world.terrain[tileIndex(world, 3, 1)] = Terrain.Water;
    expect(canPlaceRoad(world, 3, 1)).toBe(false);
    applyCommand(world, { type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 5, y: 1 } });
    expect(world.road[tileIndex(world, 3, 1)]).toBe(1);
    expect(world.bridge[tileIndex(world, 3, 1)]).not.toBe(0);
    expect(world.road[tileIndex(world, 2, 1)]).toBe(1);
    expect(world.road[tileIndex(world, 4, 1)]).toBe(1);
    // A drag that ends in the water has no land at one end, so the water is left alone.
    world.terrain[tileIndex(world, 3, 5)] = Terrain.Water;
    applyCommand(world, { type: 'placeRoad', from: { x: 1, y: 5 }, to: { x: 3, y: 5 } });
    expect(world.road[tileIndex(world, 3, 5)]).toBe(0);
    expect(world.road[tileIndex(world, 2, 5)]).toBe(1);
  });

  it('clears trees under a new road and ignores off-map tiles', () => {
    const world = flatWorld(4);
    world.terrain[tileIndex(world, 1, 0)] = Terrain.Trees;
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 0 }, to: { x: 9, y: 0 } });
    expect(world.terrain[tileIndex(world, 1, 0)]).toBe(Terrain.Grass);
    expect(world.road.slice(0, 4)).toEqual(new Uint8Array([1, 1, 1, 1]));
  });

  it('reports only tiles that actually changed', () => {
    const world = flatWorld();
    applyCommand(world, { type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 3, y: 1 } });
    const again = applyCommand(world, {
      type: 'placeRoad',
      from: { x: 1, y: 1 },
      to: { x: 4, y: 1 },
    });
    expect(again.indices).toEqual([tileIndex(world, 4, 1)]);
  });
});

describe('bulldoze', () => {
  it('removes roads and trees in an area but never water', () => {
    const world = flatWorld();
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 9, y: 2 } });
    world.terrain[tileIndex(world, 3, 3)] = Terrain.Trees;
    world.terrain[tileIndex(world, 4, 3)] = Terrain.Water;
    applyCommand(world, { type: 'bulldoze', from: { x: 2, y: 1 }, to: { x: 5, y: 3 } });
    for (let x = 2; x <= 5; x++) expect(world.road[tileIndex(world, x, 2)]).toBe(0);
    expect(world.road[tileIndex(world, 1, 2)]).toBe(1);
    expect(world.road[tileIndex(world, 6, 2)]).toBe(1);
    expect(world.terrain[tileIndex(world, 3, 3)]).toBe(Terrain.Grass);
    expect(world.terrain[tileIndex(world, 4, 3)]).toBe(Terrain.Water);
  });
});

describe('patches', () => {
  it('restore the exact previous and next state', () => {
    const world = flatWorld();
    world.terrain[tileIndex(world, 2, 1)] = Terrain.Trees;
    const before = cloneWorld(world);
    const patch = applyCommand(world, {
      type: 'placeRoad',
      from: { x: 0, y: 1 },
      to: { x: 6, y: 1 },
    });
    const after = cloneWorld(world);
    applyPatch(world, patch, 'before');
    expect(worldsEqual(world, before)).toBe(true);
    applyPatch(world, patch, 'after');
    expect(worldsEqual(world, after)).toBe(true);
  });
});

describe('isCommand', () => {
  it('accepts valid commands and rejects malformed ones', () => {
    expect(isCommand({ type: 'placeRoad', from: { x: 1, y: 2 }, to: { x: 3, y: 2 } })).toBe(true);
    expect(isCommand({ type: 'bulldoze', from: { x: 1, y: 2 }, to: { x: 3, y: 2 } })).toBe(true);
    expect(isCommand({ type: 'launchRocket', from: { x: 1, y: 2 }, to: { x: 3, y: 2 } })).toBe(
      false,
    );
    expect(isCommand({ type: 'placeRoad', from: { x: 1.5, y: 2 }, to: { x: 3, y: 2 } })).toBe(
      false,
    );
    expect(isCommand(null)).toBe(false);
  });
});
