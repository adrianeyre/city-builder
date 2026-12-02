/** The transport tools in the UI (#45 to #54): Commands, previews, reasons, costs and queries. */
import { describe, expect, it } from 'vitest';
import {
  ACTION_TOOLS,
  commandFor,
  previewKindFor,
  previewTilesFor,
  toolCostFor,
  toolHintFor,
} from '../../src/input/controller';
import { actionFor, DEFAULT_KEYMAP, shortcutFor } from '../../src/input/keymap';
import {
  AIRPORT_TYPE,
  BRIDGE_TYPES,
  JUNCTION_TYPE,
  NETWORK_TYPES,
  STATION_TYPE,
} from '../../src/data/transport';
import { applyCommand } from '../../src/sim/commands';
import { updateLayers } from '../../src/sim/systems/layers';
import { BuildingKind, tileIndex } from '../../src/sim/world';
import { describeTile } from '../../src/ui/query';
import { DEFAULT_BRIDGES, isNetworkTool } from '../../src/ui/store';
import { addLot, addWater, flatWorld } from '../sim/helpers';

const at = (x: number, y: number) => ({ x, y });
const key = (k: string, shift = false) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: shift,
  altKey: false,
});

describe('transport tools', () => {
  it('have keyboard shortcuts', () => {
    expect(actionFor(key('j'))).toBe('toolRail');
    expect(actionFor(key('J', true))).toBe('toolStation');
    expect(actionFor(key('M', true))).toBe('toolMotorway');
    expect(actionFor(key('N', true))).toBe('toolJunction');
    expect(actionFor(key('A', true))).toBe('toolAirport');
    expect(actionFor(key('a'))).toBe('panLeft');
    expect(actionFor(key('['))).toBe('bridgePrevious');
    expect(actionFor(key(']'))).toBe('bridgeNext');
    expect(actionFor(key('L', true))).toBe('toggleLevelCrossings');
    expect(ACTION_TOOLS.toolRail).toBe('rail');
    expect(ACTION_TOOLS.toolMotorway).toBe('motorway');
    expect(ACTION_TOOLS.toolJunction).toBe('junction');
    expect(ACTION_TOOLS.toolStation).toBe('station');
    expect(ACTION_TOOLS.toolAirport).toBe('airport');
    expect(shortcutFor('toolRail', DEFAULT_KEYMAP)).toBe('J');
  });

  it('issue network Commands with the picked Bridge type and Level crossing choice', () => {
    const options = {
      bridges: { ...DEFAULT_BRIDGES, rail: 'cantilever' as const },
      levelCrossings: false,
    };
    expect(commandFor('rail', at(1, 1), at(9, 1), options)).toEqual({
      type: 'placeRail',
      from: at(1, 1),
      to: at(9, 1),
      bridge: 'cantilever',
      levelCrossings: false,
    });
    expect(commandFor('motorway', at(1, 1), at(9, 1), options)).toMatchObject({
      type: 'placeMotorway',
      bridge: 'concreteViaduct',
    });
    expect(commandFor('road', at(1, 1), at(9, 1), options)).toMatchObject({ bridge: 'beam' });
    expect(commandFor('junction', at(1, 1), at(4, 4))).toEqual({
      type: 'placeJunction',
      at: at(4, 4),
    });
    expect(commandFor('station', at(1, 1), at(4, 4))).toEqual({
      type: 'placeBuilding',
      kind: 'station',
      at: at(4, 4),
    });
    expect(isNetworkTool('rail')).toBe(true);
    expect(isNetworkTool('junction')).toBe(false);
    expect(previewKindFor('rail')).toBe('rail');
    expect(previewKindFor('station')).toBe('station');
    expect(previewKindFor('airport')).toBe('airport');
  });

  it('preview a drag with its Bridge tiles marked, and explain a Span that is too long', () => {
    const world = flatWorld(32);
    addWater(world, 10, 0, 13, 31);
    const tiles = previewTilesFor(world, 'road', at(5, 5), at(20, 5), undefined, {
      bridges: { road: 'arch' },
    });
    expect(tiles.filter((t) => t.bridge).map((t) => t.x)).toEqual([10, 11, 12, 13]);
    expect(tiles.every((t) => t.valid)).toBe(true);
    const beam = { bridges: { road: 'beam' as const } };
    expect(
      previewTilesFor(world, 'road', at(5, 5), at(20, 5), undefined, beam).some((t) => !t.valid),
    ).toBe(true);
    expect(toolHintFor(world, 'road', at(20, 5), undefined, beam, at(5, 5))).toBe(
      'Beam bridge: span 4 is longer than its 3-tile limit',
    );
    // Hovering without a drag only judges the tile under the cursor.
    expect(toolHintFor(world, 'road', at(5, 5), undefined, beam)).toBeNull();
    expect(toolHintFor(world, 'road', at(11, 5), undefined, beam)).toBe(
      'A bridge needs land at both ends',
    );
  });

  it('show what a drag or placement would cost', () => {
    const world = flatWorld(32);
    addWater(world, 10, 0, 12, 31);
    expect(toolCostFor(world, 'rail', at(5, 5), at(15, 5))).toBe(
      11 * NETWORK_TYPES.rail.costPerTile + 3 * BRIDGE_TYPES.brickArchViaduct.costPerTile,
    );
    expect(toolCostFor(world, 'motorway', at(1, 20), at(4, 20))).toBe(
      8 * NETWORK_TYPES.motorway.costPerTile,
    );
    expect(toolCostFor(world, 'junction', null, at(1, 1))).toBe(JUNCTION_TYPE.cost);
    expect(toolCostFor(world, 'station', null, at(1, 1))).toBe(STATION_TYPE.cost);
    expect(toolCostFor(world, 'airport', null, at(1, 1))).toBe(AIRPORT_TYPE.cost);
    expect(toolCostFor(world, 'pan', null, at(1, 1))).toBeNull();
  });

  it('explain why a Junction, Station or Airport cannot go somewhere', () => {
    const world = flatWorld(32);
    applyCommand(world, { type: 'placeMotorway', from: at(0, 10), to: at(31, 10) });
    applyCommand(world, { type: 'placeRoad', from: at(4, 2), to: at(4, 9) });
    expect(toolHintFor(world, 'junction', at(4, 9))).toBeNull();
    expect(toolHintFor(world, 'junction', at(4, 5))).toBe(
      'Junctions go on a road beside a motorway',
    );
    expect(previewTilesFor(world, 'junction', at(4, 5), at(4, 5))).toEqual([
      { x: 4, y: 5, valid: false },
    ]);
    expect(toolHintFor(world, 'station', at(7, 7), 0)).toBe('Stations go on rail track');
    expect(toolHintFor(world, 'airport', null, 0)).toBe(
      `Unlocks at ${AIRPORT_TYPE.unlockPopulation.toLocaleString('en-GB')} residents`,
    );
  });
});

describe('query tool for transport', () => {
  it('shows Station ridership against its capacity', () => {
    const world = flatWorld(48, 16);
    addLot(world, 1, 3, 3, BuildingKind.Residential);
    addLot(world, 44, 3, 3, BuildingKind.Commercial);
    applyCommand(world, { type: 'placeRoad', from: at(0, 7), to: at(47, 7) });
    applyCommand(world, { type: 'placeRail', from: at(2, 8), to: at(45, 8) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(3, 8) });
    applyCommand(world, { type: 'placeBuilding', kind: 'station', at: at(44, 8) });
    updateLayers(world);
    const station = describeTile(world, 3, 8)!;
    expect(station.title).toBe('Station');
    expect(station.rows).toContainEqual({
      label: 'Ridership',
      value: '67 boarding or leaving a month (4% of 1,500)',
      warn: false,
    });
    const track = describeTile(world, 20, 8)!;
    expect(track.title).toBe('Rail track');
    // 45 commuters and 22 shoppers.
    expect(track.rows).toContainEqual({ label: 'Ridership', value: '67 a month' });
  });

  it('names Level crossings, Junctions, motorways and Bridges', () => {
    const world = flatWorld(32);
    addWater(world, 20, 0, 22, 31);
    applyCommand(world, { type: 'placeRoad', from: at(2, 5), to: at(28, 5), bridge: 'suspension' });
    applyCommand(world, { type: 'placeRail', from: at(5, 1), to: at(5, 9) });
    applyCommand(world, { type: 'placeMotorway', from: at(0, 14), to: at(31, 14) });
    applyCommand(world, { type: 'placeRoad', from: at(8, 6), to: at(8, 13) });
    applyCommand(world, { type: 'placeJunction', at: at(8, 13) });
    expect(describeTile(world, 5, 5)!.title).toBe('Level crossing');
    expect(describeTile(world, 5, 5)!.rows).toContainEqual({
      label: 'Road capacity',
      value: 'Lowered by the level crossing',
      warn: true,
    });
    expect(describeTile(world, 8, 13)!.title).toBe('Junction');
    expect(describeTile(world, 10, 14)!.title).toBe('Motorway');
    const bridge = describeTile(world, 21, 5)!;
    expect(bridge.title).toBe('Suspension bridge');
    expect(bridge.rows).toContainEqual({ label: 'Carries', value: 'Road' });
    expect(bridge.rows).toContainEqual({ label: 'Over', value: 'Water' });
    expect(bridge.rows).toContainEqual({ label: 'Landmark', value: 'Land value +25 nearby' });
  });

  it('shows what the Airport does, and when it is not working', () => {
    const world = flatWorld(32);
    const origin = tileIndex(world, 4, 4);
    for (let dy = 0; dy < 10; dy++)
      for (let dx = 0; dx < 6; dx++) {
        const i = origin + dy * world.width + dx;
        world.building[i] = BuildingKind.Airport;
        world.lot[i] = origin + 1;
        world.lotSize[i] = 6;
        world.lotDepth[i] = 10;
      }
    expect(describeTile(world, 6, 6)!.rows[0]).toEqual({
      label: 'Effects',
      value: 'Not working: no road along any side',
      warn: true,
    });
    applyCommand(world, { type: 'placeRoad', from: at(3, 0), to: at(3, 20) });
    expect(describeTile(world, 6, 6)!.title).toBe('Airport');
    expect(describeTile(world, 6, 6)!.rows[0]!.value).toMatch(/^Commercial demand \+15/);
  });
});
