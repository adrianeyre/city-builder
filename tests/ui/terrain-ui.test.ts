/** The raise and lower land tools in the UI: keys, Commands, previews, reasons and costs. */
import { describe, expect, it } from 'vitest';
import {
  ACTION_TOOLS,
  commandFor,
  previewKindFor,
  previewTilesFor,
  toolCostFor,
  toolHintFor,
} from '../../src/input/controller';
import { actionFor, shortcutFor } from '../../src/input/keymap';
import { effectForCommand } from '../../src/audio/select';
import { COSTS } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { BuildingKind, tileIndex } from '../../src/sim/world';
import { isTerrainTool } from '../../src/ui/store';
import { addLot, addWater, flatWorld } from '../sim/helpers';

const at = (x: number, y: number) => ({ x, y });
const key = (k: string, shift = false) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: shift,
  altKey: false,
});

describe('terrain tools', () => {
  it('have keyboard shortcuts', () => {
    expect(actionFor(key('F', true))).toBe('toolRaiseLand');
    expect(actionFor(key('O', true))).toBe('toolLowerLand');
    expect(ACTION_TOOLS.toolRaiseLand).toBe('raiseLand');
    expect(ACTION_TOOLS.toolLowerLand).toBe('lowerLand');
    expect(shortcutFor('toolRaiseLand')).toMatch(/F$/);
    expect(isTerrainTool('raiseLand')).toBe(true);
    expect(isTerrainTool('bulldoze')).toBe(false);
  });

  it('issue terraform Commands over the dragged rectangle', () => {
    expect(commandFor('raiseLand', at(1, 1), at(3, 2))).toEqual({
      type: 'terraform',
      from: at(1, 1),
      to: at(3, 2),
      direction: 'raise',
    });
    expect(commandFor('lowerLand', at(4, 4), at(4, 4))).toMatchObject({ direction: 'lower' });
    expect(effectForCommand(commandFor('raiseLand', at(1, 1), at(1, 1)))).toBe('bulldoze');
    expect(previewKindFor('raiseLand')).toBe('raiseLand');
  });

  it('preview which tiles move, and say why a tile cannot', () => {
    const world = flatWorld(8);
    addWater(world, 0, 0, 0, 7);
    addLot(world, 3, 3, 1, BuildingKind.PowerPlant);
    const tiles = previewTilesFor(world, 'raiseLand', at(0, 3), at(4, 3));
    // Water fills in as land, so only the building stays put.
    expect(tiles.map((t) => t.valid)).toEqual([true, true, true, false, true]);
    expect(toolHintFor(world, 'raiseLand', at(0, 3))).toBeNull();
    expect(toolHintFor(world, 'lowerLand', at(0, 3))).toBe('Water cannot go any lower');
    expect(toolHintFor(world, 'raiseLand', at(3, 3))).toBe('Clear the building first');
    expect(toolHintFor(world, 'raiseLand', at(5, 5))).toBeNull();
    expect(toolHintFor(world, 'lowerLand', at(5, 5))).toBeNull();
    applyCommand(world, { type: 'terraform', from: at(5, 5), to: at(5, 5), direction: 'raise' });
    expect(world.elevation[tileIndex(world, 5, 5)]).toBe(1);
    expect(toolHintFor(world, 'raiseLand', at(5, 5))).toBe(
      'Too steep: raise the land around it first',
    );
    // Dragged over the land around it too, the whole rectangle rises and nothing is too steep.
    expect(toolHintFor(world, 'raiseLand', at(6, 6), undefined, {}, at(4, 4))).toBeNull();
    expect(
      previewTilesFor(world, 'raiseLand', at(4, 4), at(6, 6)).every((tile) => tile.valid),
    ).toBe(true);
  });

  it('show the cost of what would move', () => {
    const world = flatWorld(8);
    expect(toolCostFor(world, 'raiseLand', at(1, 1), at(2, 2))).toBe(4 * COSTS.terraformPerTile);
    expect(toolCostFor(world, 'lowerLand', null, at(2, 2))).toBe(COSTS.terraformPerTile);
  });
});
