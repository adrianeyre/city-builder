import { describe, expect, it } from 'vitest';
import { applyCommand, placementProblem } from '../../src/sim/commands';
import { ACTION_TOOLS, actionFailure, commandFor } from '../../src/input/controller';
import { problemTitle, tipFor } from '../../src/ui/guidance';
import { relatedTiles } from '../../src/ui/showMe';
import { groupOf, TOOL_BUTTONS, TOOL_GROUPS } from '../../src/ui/tools';
import { undergroundAfterPicking, type Tool } from '../../src/ui/store';
import { BuildingKind, tileIndex } from '../../src/sim/world';
import { addLot, addWater, flatWorld } from '../sim/helpers';

describe('tool menu groups', () => {
  it('puts every tool with a key in exactly one group', () => {
    const tools = Object.values(ACTION_TOOLS) as Tool[];
    for (const tool of tools) {
      const groups = TOOL_GROUPS.filter((g) => g.tools.some((t) => t.tool === tool));
      expect(
        groups.map((g) => g.id),
        tool,
      ).toHaveLength(1);
    }
    expect(TOOL_BUTTONS.size).toBe(tools.length);
    expect(groupOf('waterPipe')?.id).toBe('water');
    expect(groupOf('powerCable')?.id).toBe('power');
  });
});

describe('the underground view follows the tool', () => {
  it('opens for pipes and cables, stays for pan, query and bulldoze, and closes for the rest', () => {
    expect(undergroundAfterPicking('waterPipe', false)).toBe(true);
    expect(undergroundAfterPicking('powerCable', false)).toBe(true);
    expect(undergroundAfterPicking('bulldoze', true)).toBe(true);
    expect(undergroundAfterPicking('query', true)).toBe(true);
    expect(undergroundAfterPicking('bulldoze', false)).toBe(false);
    expect(undergroundAfterPicking('road', true)).toBe(false);
  });

  it('bulldozes only pipes and cables in the underground view', () => {
    const from = { x: 0, y: 0 };
    const to = { x: 2, y: 2 };
    expect(commandFor('bulldoze', from, to, { underground: true })).toEqual({
      type: 'bulldoze',
      from,
      to,
      underground: true,
    });
    expect(commandFor('bulldoze', from, to, {})).toEqual({ type: 'bulldoze', from, to });
    expect(commandFor('waterPipe', from, to)).toEqual({ type: 'placeWaterPipe', from, to });
    expect(commandFor('powerCable', from, to)).toEqual({ type: 'placePowerCable', from, to });
  });
});

describe('"can\'t build here" messages', () => {
  it('has a tip for every reason a placement can fail', () => {
    const problems = [
      'Water pumps must be next to water',
      'Water pumps must touch a road or a water pipe',
      'Stations go on rail track',
      'Stations need plain track, not a crossing or bridge',
      'Stations need straight track, not a corner or junction',
      'Needs a road along one side',
      'Cannot build on water',
      'The land is flooded',
      'Clear the rubble first',
      'Something is already built here',
      'Clear the flood wall first',
      'Clear the road, rail or power line first',
      'Needs flat land',
      'The airport needs flat land',
      'Only one airport per city',
      'Unlocks at 2,000 residents',
      'Junctions go on a road beside a motorway',
      'Junctions need a plain road tile, not a crossing or bridge',
      'There is already a junction here',
      'A bridge needs land at both ends',
      'Roads cannot cross rail at the same level: a flyover needs land at both ends',
      'Beam bridge: span 9 is longer than its 6-tile limit',
      'Too steep: road can climb only one step at a time',
      'Zones need open land: no water, roads, power lines or buildings',
      'Not on water, motorways or buildings',
      'Flood walls need open land: no water, networks, zones or buildings',
      'A water pipe is already here',
      'Not enough funds: £20 short',
      'The city is in debt: nothing new can be built',
      'The city is bankrupt: load a save or start a new city',
      'Off the map',
    ];
    for (const problem of problems) expect(tipFor('road', problem), problem).toBeTruthy();
  });

  it('tells a player with a pump in the wrong place what to do', () => {
    const tip = tipFor('waterPump', 'Water pumps must be next to water');
    expect(tip).toMatch(/river, lake or sea/);
    expect(tipFor('waterPump', 'Water pumps must touch a road or a water pipe')).toMatch(
      // Shortcuts are written for the host platform: ⇧I on a Mac, Shift+I elsewhere (as on CI).
      /water pipe \((⇧|Shift\+)I\)/,
    );
    expect(tipFor('station', 'Stations go on rail track')).toMatch(/Lay rail first \(J\)/);
    expect(problemTitle('waterPump')).toBe("Can't build a water pump here");
    expect(problemTitle('airport')).toBe("Can't build an airport here");
    expect(problemTitle('residential')).toBe("Can't zone here");
  });

  it('reports a click that builds nothing, but not a drag that builds some of it', () => {
    const world = flatWorld(12);
    addWater(world, 0, 0, 0, 11);
    // A pump with no water beside it.
    expect(actionFailure(world, 'waterPump', { x: 5, y: 5 }, { x: 5, y: 5 }, 0, {}, 1e6)).toBe(
      placementProblem(world, 'waterPump', { x: 5, y: 5 }),
    );
    // A pump dragged from inland to the shore goes on the shore, where it can.
    applyCommand(world, { type: 'placeRoad', from: { x: 2, y: 0 }, to: { x: 2, y: 11 } });
    expect(
      actionFailure(world, 'waterPump', { x: 5, y: 5 }, { x: 1, y: 5 }, 0, {}, 1e6),
    ).toBeNull();
    // A station off the track.
    expect(actionFailure(world, 'station', { x: 5, y: 5 }, { x: 5, y: 5 }, 0, {}, 1e6)).toBe(
      'Stations go on rail track',
    );
    // A road that is partly on water still builds its land part.
    expect(actionFailure(world, 'road', { x: 0, y: 3 }, { x: 6, y: 3 }, 0, {}, 1e6)).toBeNull();
    // Too little money.
    expect(actionFailure(world, 'road', { x: 2, y: 3 }, { x: 9, y: 3 }, 0, {}, 5)).toMatch(
      /^Not enough funds/,
    );
    // Bulldozing nothing underground.
    expect(
      actionFailure(world, 'bulldoze', { x: 2, y: 3 }, { x: 4, y: 4 }, 0, { underground: true }, 0),
    ).toBe('There are no water pipes, power cables or tunnels here');
    expect(actionFailure(world, 'bulldoze', { x: 2, y: 3 }, { x: 4, y: 4 }, 0, {}, 0)).toBeNull();
    // A pipe dragged over one already there is free and fine.
    applyCommand(world, { type: 'placeWaterPipe', from: { x: 2, y: 2 }, to: { x: 6, y: 2 } });
    expect(
      actionFailure(world, 'waterPipe', { x: 1, y: 2 }, { x: 8, y: 2 }, 0, {}, 1e6),
    ).toBeNull();
    expect(actionFailure(world, 'waterPipe', { x: 3, y: 2 }, { x: 3, y: 2 }, 0, {}, 1e6)).toBe(
      'A water pipe is already here',
    );
  });
});

describe('"Show me"', () => {
  it('outlines every other Building without power for a power notification', () => {
    const world = flatWorld(12);
    const named = addLot(world, 1, 1, 2, BuildingKind.Residential);
    addLot(world, 5, 5, 1, BuildingKind.Commercial);
    const lit = addLot(world, 8, 8, 1, BuildingKind.Residential);
    world.powered[lit] = 1;
    const tile = { x: 1, y: 1 };
    const tiles = relatedTiles(world, { key: 'power', tile });
    expect(tiles).toEqual([{ x: 5, y: 5 }]);
    expect(tiles.some((t) => tileIndex(world, t.x, t.y) === named)).toBe(false);
    expect(relatedTiles(world, { key: 'congestion', tile })).toEqual([]);
  });
});
