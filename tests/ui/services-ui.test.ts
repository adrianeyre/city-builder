/** Main-thread pieces of #33-#41: query panel, coverage overlay, tools and keys, sprite frames. */
import { describe, expect, it } from 'vitest';
import { LEISURE_TYPES } from '../../src/data/leisure';
import { SERVICE_IDS, SERVICE_TYPES } from '../../src/data/services';
import {
  ACTION_TOOLS,
  commandFor,
  previewKindFor,
  previewTilesFor,
  toolHintFor,
} from '../../src/input/controller';
import { actionFor } from '../../src/input/keymap';
import { existingReach, placementReach, reachOf } from '../../src/render/coverage';
import { buildingFrame } from '../../src/render/frames';
import { applyCommand } from '../../src/sim/commands';
import { footprintOf, PLACEABLE_KINDS, type PlaceableName } from '../../src/sim/placeables';
import { LOAD_SCALE, updateServices } from '../../src/sim/systems/services';
import { BuildingKind, type World } from '../../src/sim/world';
import { capacityUse, describeTile } from '../../src/ui/query';
import { formatMoney } from '../../src/ui/format';
import { addLot, flatWorld } from '../sim/helpers';

function roadWorld(): World {
  const world = flatWorld(48);
  applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 10 }, to: { x: 47, y: 10 } });
  return world;
}

const key = (k: string) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  altKey: false,
});

describe('tool palette and keys', () => {
  it('has a keyboard shortcut for the query tool and every service and venue', () => {
    const expected = {
      i: 'query',
      f: 'fireStation',
      o: 'policeStation',
      n: 'clinic',
      m: 'hospital',
      k: 'school',
      v: 'footballStadium',
      y: 'iceRink',
    } as const;
    for (const [k, tool] of Object.entries(expected)) {
      const action = actionFor(key(k));
      expect(action, k).not.toBeNull();
      expect(ACTION_TOOLS[action!], k).toBe(tool);
    }
  });

  it('places a service where the drag ends, with the service preview colour', () => {
    expect(commandFor('hospital', { x: 1, y: 1 }, { x: 5, y: 6 })).toEqual({
      type: 'placeBuilding',
      kind: 'hospital',
      at: { x: 5, y: 6 },
    });
    expect(previewKindFor('school')).toBe('service');
    expect(previewKindFor('iceRink')).toBe('leisure');
    expect(previewKindFor('powerPlant')).toBe('powerPlant');
  });

  it('previews the whole footprint and explains invalid spots', () => {
    const world = roadWorld();
    const tiles = previewTilesFor(world, 'hospital', { x: 4, y: 6 }, { x: 4, y: 6 });
    expect(tiles).toHaveLength(16);
    expect(tiles.every((t) => t.valid)).toBe(true);
    const away = previewTilesFor(world, 'hospital', { x: 4, y: 0 }, { x: 4, y: 0 });
    expect(away.every((t) => !t.valid)).toBe(true);
    expect(toolHintFor(world, 'hospital', { x: 4, y: 0 })).toBe('Needs a road along one side');
    expect(toolHintFor(world, 'query', { x: 4, y: 0 })).toBeNull();
  });

  it('says why a locked venue cannot be placed, even off the map', () => {
    const world = roadWorld();
    const need = LEISURE_TYPES.footballStadium.unlockPopulation.toLocaleString('en-GB');
    expect(toolHintFor(world, 'footballStadium', null, 0)).toBe(`Unlocks at ${need} residents`);
    expect(toolHintFor(world, 'footballStadium', null, 1_000_000)).toBeNull();
  });
});

describe('sprite frames', () => {
  it('has a sprite for every service and venue, named for its footprint', () => {
    for (const [name, kind] of Object.entries(PLACEABLE_KINDS)) {
      const frame = buildingFrame(kind, footprintOf(name as PlaceableName).w, 0);
      expect(frame, name).not.toBeNull();
      const type =
        SERVICE_TYPES[name as keyof typeof SERVICE_TYPES] ??
        LEISURE_TYPES[name as keyof typeof LEISURE_TYPES];
      if (type) expect(frame).toContain(`_${type.footprint.w}x${type.footprint.h}_`);
    }
  });
});

describe('query tool (#33)', () => {
  it("shows a service building's capacity use", () => {
    const world = roadWorld();
    applyCommand(world, { type: 'placeBuilding', kind: 'clinic', at: { x: 10, y: 8 } });
    for (let x = 12; x < 16; x++) addLot(world, x, 6, 1, BuildingKind.Residential); // 40 residents
    updateServices(world);
    const use = capacityUse(world, 8 * 48 + 10)!;
    expect(use).toEqual({ served: 40, capacity: 800, percent: 5, strength: 100 });
    const info = describeTile(world, 11, 9)!; // any tile of the Lot
    expect(info.title).toBe('Clinic');
    expect(info.capacity).toEqual(use);
    const row = (label: string) => info.rows.find((r) => r.label === label)?.value;
    expect(row('Capacity use')).toBe('40 / 800 residents (5%)');
    expect(row('Coverage strength')).toBe('100%');
    expect(row('Upkeep')).toBe(`${formatMoney(SERVICE_TYPES.clinic.upkeep)} a month`);
  });

  it('flags an over-capacity or roadless building', () => {
    const world = roadWorld();
    applyCommand(world, { type: 'placeBuilding', kind: 'clinic', at: { x: 10, y: 8 } });
    world.serviceLoad[8 * 48 + 10] = 1600 * LOAD_SCALE;
    let info = describeTile(world, 10, 8)!;
    expect(info.rows.find((r) => r.label === 'Capacity use')).toMatchObject({
      value: '1,600 / 800 residents (200%)',
      warn: true,
    });
    expect(info.capacity!.strength).toBe(50);
    applyCommand(world, { type: 'bulldoze', from: { x: 0, y: 10 }, to: { x: 47, y: 10 } });
    info = describeTile(world, 10, 8)!;
    expect(info.rows.find((r) => r.label === 'Coverage strength')?.value).toMatch(/^Not working/);
  });

  it('shows the Layers for any land tile, and nothing off the map', () => {
    const world = roadWorld();
    const info = describeTile(world, 3, 3)!;
    expect(info.title).toBe('Open land');
    expect(info.rows.map((r) => r.label)).toEqual(
      expect.arrayContaining(['Land value', 'Happiness', 'Crime', 'Fire risk', 'Coverage']),
    );
    expect(describeTile(world, 3, 10)!.rows.map((r) => r.label)).toContain('Traffic');
    expect(describeTile(world, -1, 0)).toBeNull();
  });
});

describe('coverage overlay (#33)', () => {
  it('shows the reach of every building of the selected type, paler when over capacity', () => {
    const world = roadWorld();
    applyCommand(world, { type: 'placeBuilding', kind: 'fireStation', at: { x: 4, y: 8 } });
    applyCommand(world, { type: 'placeBuilding', kind: 'policeStation', at: { x: 30, y: 8 } });
    updateServices(world);
    const reach = existingReach(world, 'fireStation');
    expect(reach.length).toBeGreaterThan(0);
    expect(reach.every((t) => t.strength === 100)).toBe(true);
    const range = SERVICE_TYPES.fireStation.range;
    expect(reach.some((t) => t.x === 5 + range && t.y === 9)).toBe(true);
    expect(reach.some((t) => t.x === 6 + range && t.y === 9)).toBe(false);
    // The police station's reach is not shown with the fire station tool.
    expect(reach.some((t) => t.x === 47 && t.y === 9)).toBe(false);
    world.serviceLoad[8 * 48 + 4] = 2 * SERVICE_TYPES.fireStation.capacity * LOAD_SCALE;
    expect(existingReach(world, 'fireStation')[0]!.strength).toBe(50);
  });

  it('previews the reach of a building under the cursor', () => {
    const world = roadWorld();
    for (const id of SERVICE_IDS) {
      const tiles = placementReach(world, id, { x: 20, y: 20 });
      expect(tiles.length, id).toBeGreaterThan(0);
      expect(reachOf(id)).toBe(SERVICE_TYPES[id].range);
    }
    expect(reachOf('powerPlant')).toBeNull();
    expect(placementReach(world, 'powerPlant', { x: 1, y: 1 })).toEqual([]);
    expect(reachOf('iceRink')).toBe(LEISURE_TYPES.iceRink.range);
  });
});

describe('funds', () => {
  it('formats money, including debt', () => {
    expect(formatMoney(100000)).toBe('£100,000');
    expect(formatMoney(-300)).toBe('-£300');
  });
});
