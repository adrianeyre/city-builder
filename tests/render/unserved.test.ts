import { describe, expect, it } from 'vitest';
import { UNSERVED_COLOURS, unservedColour, unservedZones } from '../../src/render/unserved';
import { BuildingKind, tileIndex, Zone } from '../../src/sim/world';
import { addLot, flatWorld } from '../sim/helpers';

describe('unserved Zones', () => {
  it('lists zoned tiles without power or water, built on or not, in tile order', () => {
    const world = flatWorld(8);
    world.powered.fill(1);
    world.watered.fill(1);
    const dark = tileIndex(world, 1, 0);
    const dry = tileIndex(world, 2, 0);
    const neither = tileIndex(world, 3, 0);
    const served = tileIndex(world, 4, 0);
    for (const i of [dark, dry, neither, served]) world.zone[i] = Zone.Residential;
    world.powered[dark] = 0;
    world.watered[dry] = 0;
    world.powered[neither] = 0;
    world.watered[neither] = 0;
    // A growable Building with no water.
    const house = addLot(world, 0, 2, 1, BuildingKind.Commercial);
    world.watered[house] = 0;
    // Unzoned land with no service is not a Zone waiting for utilities.
    world.powered[tileIndex(world, 6, 6)] = 0;

    expect(unservedZones(world)).toEqual([
      { index: dark, power: true, water: false },
      { index: dry, power: false, water: true },
      { index: neither, power: true, water: true },
      { index: house, power: false, water: true },
    ]);
  });

  it('skips a Zone under a placed Building that is not growable', () => {
    const world = flatWorld(6);
    const pump = addLot(world, 1, 1, 1, BuildingKind.WaterPump);
    world.zone[pump] = Zone.Industrial;
    expect(unservedZones(world)).toEqual([]);
  });

  it('shades no power yellow, no water blue and neither red', () => {
    expect(unservedColour({ power: true, water: false })).toBe(UNSERVED_COLOURS.power);
    expect(unservedColour({ power: false, water: true })).toBe(UNSERVED_COLOURS.water);
    expect(unservedColour({ power: true, water: true })).toBe(UNSERVED_COLOURS.both);
  });
});
