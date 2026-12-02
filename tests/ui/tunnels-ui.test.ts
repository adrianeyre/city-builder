/** The rock face, Tunnel entrance and tunnel tools in the UI (ADR-0013). */
import { describe, expect, it } from 'vitest';
import {
  ACTION_TOOLS,
  actionFailure,
  commandFor,
  previewTilesFor,
  toolCostFor,
  toolHintFor,
} from '../../src/input/controller';
import { actionFor } from '../../src/input/keymap';
import { effectForCommand } from '../../src/audio/select';
import { linkedTunnels } from '../../src/render/underground';
import { COSTS, ELEVATION } from '../../src/sim/balance';
import { applyCommand } from '../../src/sim/commands';
import { tileIndex, type World } from '../../src/sim/world';
import { tipFor } from '../../src/ui/guidance';
import { describeTile } from '../../src/ui/query';
import { groupOf, TOOL_BUTTONS } from '../../src/ui/tools';
import { isTerrainTool, isUndergroundTool, undergroundAfterPicking } from '../../src/ui/store';
import { flatWorld } from '../sim/helpers';

const at = (x: number, y: number) => ({ x, y });
const key = (k: string) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
});

/** A road running east into a rock face three steps high along x = 5. */
function roadToRock(): World {
  const world = flatWorld(10);
  for (let k = 0; k < 3; k++) applyCommand(world, commandFor('rockFace', at(5, 0), at(5, 9)));
  applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(4, 4) });
  return world;
}

describe('rock face tool', () => {
  it('is a terrain tool with a key that raises past the slope limit', () => {
    expect(actionFor(key('#'))).toBe('toolRockFace');
    expect(ACTION_TOOLS.toolRockFace).toBe('rockFace');
    expect(isTerrainTool('rockFace')).toBe(true);
    expect(groupOf('rockFace')?.id).toBe('land');
    expect(commandFor('rockFace', at(2, 2), at(2, 2))).toEqual({
      type: 'terraform',
      from: at(2, 2),
      to: at(2, 2),
      direction: 'raise',
      cliff: true,
    });
    expect(effectForCommand(commandFor('rockFace', at(2, 2), at(2, 2)))).toBe('bulldoze');
  });

  it('previews a tile the raise tool would call too steep as movable', () => {
    const world = flatWorld(8);
    applyCommand(world, commandFor('raiseLand', at(3, 3), at(3, 3)));
    expect(previewTilesFor(world, 'raiseLand', at(3, 3), at(3, 3))[0]!.valid).toBe(false);
    expect(previewTilesFor(world, 'rockFace', at(3, 3), at(3, 3))[0]!.valid).toBe(true);
    expect(toolHintFor(world, 'rockFace', at(3, 3))).toBeNull();
    expect(toolCostFor(world, 'rockFace', null, at(3, 3))).toBe(COSTS.terraformPerTile);
    for (let k = 0; k < ELEVATION.maxRockSteps; k++)
      applyCommand(world, commandFor('rockFace', at(3, 3), at(3, 3)));
    expect(toolHintFor(world, 'rockFace', at(3, 3))).toMatch(/as high as it goes/);
  });
});

describe('Tunnel entrance tool', () => {
  it('places an entrance where the click ends, and explains why it cannot', () => {
    const world = roadToRock();
    expect(actionFor(key('.'))).toBe('toolTunnelEntrance');
    expect(groupOf('tunnelEntrance')?.id).toBe('transport');
    expect(commandFor('tunnelEntrance', at(0, 0), at(4, 4))).toEqual({
      type: 'placeTunnelPortal',
      at: at(4, 4),
    });
    expect(previewTilesFor(world, 'tunnelEntrance', at(4, 4), at(4, 4))).toEqual([
      { x: 4, y: 4, valid: true },
    ]);
    expect(toolCostFor(world, 'tunnelEntrance', null, at(3, 4))).toBe(COSTS.tunnelPortal);
    const problem = toolHintFor(world, 'tunnelEntrance', at(3, 4));
    expect(problem).toMatch(/rock face at least 2 steps high/);
    expect(tipFor('tunnelEntrance', problem!)).toMatch(/rock face tool/);
    expect(actionFailure(world, 'tunnelEntrance', at(3, 4), at(3, 4), 0, {}, 1e6)).toBe(problem);
  });

  it('shows in the query panel', () => {
    const world = roadToRock();
    applyCommand(world, commandFor('tunnelEntrance', at(4, 4), at(4, 4)));
    const info = describeTile(world, 4, 4);
    expect(info?.title).toBe('Tunnel entrance');
    expect(info?.rows).toContainEqual({
      label: 'Tunnel',
      value: 'Leads the road into the rock face beside it',
    });
  });
});

describe('tunnel tools', () => {
  it('are underground tools that open the underground view', () => {
    expect(actionFor(key('\\'))).toBe('toolRoadTunnel');
    expect(actionFor(key('`'))).toBe('toolRailTunnel');
    for (const tool of ['roadTunnel', 'railTunnel'] as const) {
      expect(isUndergroundTool(tool)).toBe(true);
      expect(undergroundAfterPicking(tool, false)).toBe(true);
      expect(TOOL_BUTTONS.get(tool)?.hint).toMatch(/^Underground:/);
    }
    expect(commandFor('roadTunnel', at(1, 1), at(4, 1))).toEqual({
      type: 'placeRoadTunnel',
      from: at(1, 1),
      to: at(4, 1),
    });
    expect(commandFor('railTunnel', at(1, 1), at(1, 4))).toMatchObject({ type: 'placeRailTunnel' });
  });

  it('preview, cost and report what is already there', () => {
    const world = roadToRock();
    expect(toolCostFor(world, 'roadTunnel', at(5, 4), at(7, 4))).toBe(3 * COSTS.roadTunnelPerTile);
    applyCommand(world, commandFor('roadTunnel', at(5, 4), at(7, 4)));
    expect(previewTilesFor(world, 'roadTunnel', at(5, 4), at(8, 4)).map((t) => t.valid)).toEqual([
      false,
      false,
      false,
      true,
    ]);
    expect(actionFailure(world, 'roadTunnel', at(6, 4), at(6, 4), 0, {}, 1e6)).toBe(
      'A road tunnel is already here',
    );
    expect(describeTile(world, 6, 4)?.rows).toContainEqual({
      label: 'Underground',
      value: 'a road tunnel',
    });
    expect(
      actionFailure(world, 'bulldoze', at(0, 0), at(0, 0), 0, { underground: true }, 1e6),
    ).toBe('There are no water pipes, power cables or tunnels here');
  });

  it('are drawn bright in the underground view only when an entrance leads into them', () => {
    const world = roadToRock();
    applyCommand(world, commandFor('roadTunnel', at(5, 4), at(7, 4)));
    applyCommand(world, commandFor('roadTunnel', at(5, 8), at(7, 8)));
    expect(linkedTunnels(world, world.roadTunnel, world.road).every((v) => v === 0)).toBe(true);
    applyCommand(world, commandFor('tunnelEntrance', at(4, 4), at(4, 4)));
    const linked = linkedTunnels(world, world.roadTunnel, world.road);
    expect(linked[tileIndex(world, 7, 4)]).toBe(1);
    expect(linked[tileIndex(world, 6, 8)]).toBe(0);
    // A road entrance does not light a rail tunnel.
    applyCommand(world, commandFor('railTunnel', at(5, 4), at(7, 4)));
    expect(linkedTunnels(world, world.railTunnel, world.rail)[tileIndex(world, 5, 4)]).toBe(0);
  });
});
