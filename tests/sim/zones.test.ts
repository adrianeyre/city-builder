import { describe, expect, it } from 'vitest';
import { applyCommand, canZone, isCommand } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import {
  BuildingKind,
  cloneWorld,
  tileIndex,
  worldsEqual,
  Zone,
  Terrain,
} from '../../src/sim/world';
import { addLot, addWater, flatWorld } from './helpers';

describe('zone painting (#24)', () => {
  it('drag-paints a rectangle of a Zone, from either corner', () => {
    for (const zone of [Zone.Residential, Zone.Commercial, Zone.Industrial] as const) {
      const world = flatWorld(10);
      const patch = applyCommand(world, {
        type: 'paintZone',
        from: { x: 6, y: 5 },
        to: { x: 2, y: 3 },
        zone,
      });
      expect(patch.indices).toHaveLength(5 * 3);
      for (let y = 0; y < 10; y++) {
        for (let x = 0; x < 10; x++) {
          const inside = x >= 2 && x <= 6 && y >= 3 && y <= 5;
          expect(world.zone[tileIndex(world, x, y)]).toBe(inside ? zone : Zone.None);
        }
      }
    }
  });

  it('repaints empty tiles with a different Zone, and painting the same Zone changes nothing', () => {
    const world = flatWorld(6);
    const paint = (zone: 1 | 2 | 3) =>
      applyCommand(world, { type: 'paintZone', from: { x: 0, y: 0 }, to: { x: 1, y: 1 }, zone });
    expect(paint(Zone.Residential).indices).toHaveLength(4);
    expect(paint(Zone.Residential).indices).toHaveLength(0);
    expect(paint(Zone.Industrial).indices).toHaveLength(4);
    expect(world.zone[0]).toBe(Zone.Industrial);
  });

  it('cannot zone water or road tiles (nor power lines or Buildings)', () => {
    const world = flatWorld(8);
    addWater(world, 0, 0, 7, 0);
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 7, y: 2 } });
    applyCommand(world, { type: 'placePowerLine', from: { x: 3, y: 1 }, to: { x: 3, y: 7 } });
    addLot(world, 5, 5, 2, BuildingKind.PowerPlant);
    expect(canZone(world, 1, 0)).toBe(false);
    expect(canZone(world, 1, 2)).toBe(false);
    expect(canZone(world, 3, 4)).toBe(false);
    expect(canZone(world, 6, 6)).toBe(false);
    expect(canZone(world, 1, 4)).toBe(true);
    applyCommand(world, {
      type: 'paintZone',
      from: { x: 0, y: 0 },
      to: { x: 7, y: 7 },
      zone: Zone.Residential,
    });
    for (let i = 0; i < world.zone.length; i++) {
      const blocked =
        world.terrain[i] === Terrain.Water ||
        world.road[i] === 1 ||
        world.powerLine[i] === 1 ||
        world.building[i] !== BuildingKind.None;
      expect(world.zone[i]).toBe(blocked ? Zone.None : Zone.Residential);
    }
  });

  it('a road or power line laid across a Zone removes the Zone under it', () => {
    const world = flatWorld(8);
    applyCommand(world, {
      type: 'paintZone',
      from: { x: 0, y: 0 },
      to: { x: 7, y: 7 },
      zone: Zone.Commercial,
    });
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 3 }, to: { x: 7, y: 3 } });
    applyCommand(world, { type: 'placePowerLine', from: { x: 5, y: 0 }, to: { x: 5, y: 7 } });
    expect(world.zone[tileIndex(world, 2, 3)]).toBe(Zone.None);
    expect(world.zone[tileIndex(world, 5, 6)]).toBe(Zone.None);
    expect(world.zone[tileIndex(world, 2, 4)]).toBe(Zone.Commercial);
  });

  it('bulldoze clears a Zone from empty tiles', () => {
    const world = flatWorld(8);
    applyCommand(world, {
      type: 'paintZone',
      from: { x: 0, y: 0 },
      to: { x: 7, y: 7 },
      zone: Zone.Residential,
    });
    const patch = applyCommand(world, {
      type: 'bulldoze',
      from: { x: 2, y: 2 },
      to: { x: 4, y: 3 },
    });
    expect(patch.indices).toHaveLength(6);
    expect(world.zone[tileIndex(world, 3, 3)]).toBe(Zone.None);
    expect(world.zone[tileIndex(world, 5, 3)]).toBe(Zone.Residential);
  });

  it('zone painting is undoable exactly', () => {
    const sim = new Simulation(flatWorld(8));
    const before = cloneWorld(sim.world);
    sim.execute({
      type: 'paintZone',
      from: { x: 1, y: 1 },
      to: { x: 5, y: 5 },
      zone: Zone.Industrial,
    });
    sim.undo();
    expect(worldsEqual(sim.world, before)).toBe(true);
  });

  it('validates paintZone commands from the worker boundary', () => {
    const at = { x: 1, y: 1 };
    expect(isCommand({ type: 'paintZone', from: at, to: at, zone: Zone.Residential })).toBe(true);
    expect(isCommand({ type: 'paintZone', from: at, to: at, zone: Zone.None })).toBe(false);
    expect(isCommand({ type: 'paintZone', from: at, to: at, zone: 9 })).toBe(false);
    expect(isCommand({ type: 'paintZone', from: at, to: at })).toBe(false);
  });
});
