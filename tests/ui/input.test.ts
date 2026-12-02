import { describe, expect, it } from 'vitest';
import {
  UNBOUND_TOOL_ACTIONS,
  ACTIONS,
  actionFor,
  bindingFor,
  DEFAULT_KEYMAP,
  describeBinding,
} from '../../src/input/keymap';
import { createStore, redoAvailable, undoAvailable } from '../../src/ui/store';
import { formatDate } from '../../src/ui/format';
import { TICKS_PER_MONTH } from '../../src/sim/balance';
import { commandFor, previewTilesFor, toolHintFor } from '../../src/input/controller';
import { applyCommand } from '../../src/sim/commands';
import { BuildingKind, createWorld, Terrain, Zone } from '../../src/sim/world';

const key = (
  k: string,
  mods: Partial<{ ctrl: boolean; meta: boolean; shift: boolean; alt: boolean }> = {},
) => ({
  key: k,
  ctrlKey: mods.ctrl ?? false,
  metaKey: mods.meta ?? false,
  shiftKey: mods.shift ?? false,
  altKey: mods.alt ?? false,
});

describe('keymap', () => {
  it('binds every action and has no conflicting bindings', () => {
    const seen = new Map<string, string>();
    // The 100 buildings added with and after the 3D tool menu, and the 21 more power plants and
    // water pumps, and the six crossings, start unbound (there are not enough keys); players bind
    // them in the settings.
    const unbound = new Set(UNBOUND_TOOL_ACTIONS);
    expect(unbound.size).toBe(127);
    for (const action of ACTIONS) {
      if (unbound.has(action)) {
        expect(DEFAULT_KEYMAP[action], action).toEqual([]);
        continue;
      }
      expect(DEFAULT_KEYMAP[action].length, action).toBeGreaterThan(0);
      for (const binding of DEFAULT_KEYMAP[action]) {
        expect(seen.get(binding), `${binding} bound twice`).toBeUndefined();
        seen.set(binding, action);
      }
    }
  });

  it('maps key events to actions', () => {
    expect(actionFor(key('ArrowUp'))).toBe('panUp');
    expect(actionFor(key('W', { shift: true }))).toBe(null);
    expect(actionFor(key('w'))).toBe('panUp');
    expect(actionFor(key('z', { ctrl: true }))).toBe('undo');
    expect(actionFor(key('z', { meta: true }))).toBe('undo');
    expect(actionFor(key('Z', { meta: true, shift: true }))).toBe('redo');
    expect(actionFor(key('y', { ctrl: true }))).toBe('redo');
    expect(actionFor(key('+', { shift: true }))).toBe('zoomIn');
    expect(actionFor(key(' '))).toBe('togglePause');
    expect(actionFor(key('3'))).toBe('speed4x');
    expect(actionFor(key('r', { alt: true }))).toBe(null);
    expect(bindingFor(key('Escape'))).toBe('Escape');
  });

  it('can be remapped by passing a different keymap', () => {
    expect(actionFor(key('k'), { ...DEFAULT_KEYMAP, toolRoad: ['k'] })).toBe('toolRoad');
  });

  it('describes bindings for tooltips', () => {
    expect(describeBinding(' ')).toBe('Space');
    expect(describeBinding('r')).toBe('R');
  });
});

describe('store', () => {
  it('notifies subscribers only when something changed', () => {
    const store = createStore({ a: 1, b: 'x' });
    const seen: number[] = [];
    const off = store.subscribe((v) => seen.push(v.a));
    store.update({ a: 1 });
    store.update({ a: 2 });
    off();
    store.update({ a: 3 });
    expect(seen).toEqual([1, 2]);
    expect(store.get().a).toBe(3);
    expect(Object.isFrozen(store.get())).toBe(true);
  });

  it('offers undo and redo only while paused', () => {
    expect(undoAvailable({ canUndo: true, speed: 'paused' })).toBe(true);
    expect(undoAvailable({ canUndo: true, speed: '1x' })).toBe(false);
    expect(redoAvailable({ canRedo: true, speed: '4x' })).toBe(false);
  });

  it('formats the date for the top bar', () => {
    expect(formatDate(0)).toBe('1 Jun, Year 1');
    expect(formatDate(TICKS_PER_MONTH * 13 + 4)).toBe('5 Jul, Year 2');
  });
});

describe('M2 tools', () => {
  const a = { x: 1, y: 1 };
  const b = { x: 4, y: 3 };

  it('binds a key to every zone and utility tool', () => {
    expect(actionFor(key('z'))).toBe('toolResidential');
    expect(actionFor(key('x'))).toBe('toolCommercial');
    expect(actionFor(key('c'))).toBe('toolIndustrial');
    expect(actionFor(key('l'))).toBe('toolPowerLine');
    expect(actionFor(key('p'))).toBe('toolPowerPlant');
    expect(actionFor(key('u'))).toBe('toolWaterPump');
    // Ctrl+Z stays undo.
    expect(actionFor(key('z', { ctrl: true }))).toBe('undo');
  });

  it('turns each tool drag into its Command', () => {
    expect(commandFor('road', a, b)).toEqual({ type: 'placeRoad', from: a, to: b });
    expect(commandFor('powerLine', a, b)).toEqual({ type: 'placePowerLine', from: a, to: b });
    expect(commandFor('bulldoze', a, b)).toEqual({ type: 'bulldoze', from: a, to: b });
    expect(commandFor('residential', a, b)).toEqual({
      type: 'paintZone',
      from: a,
      to: b,
      zone: Zone.Residential,
    });
    expect(commandFor('commercial', a, b)).toMatchObject({ zone: Zone.Commercial });
    expect(commandFor('industrial', a, b)).toMatchObject({ zone: Zone.Industrial });
    // Placing a Building uses the tile where the pointer was released.
    expect(commandFor('powerPlant', a, b)).toEqual({
      type: 'placeBuilding',
      kind: 'powerPlant',
      at: b,
    });
    expect(commandFor('waterPump', a, b)).toMatchObject({ kind: 'waterPump', at: b });
  });

  it('previews zone rectangles, marking water and roads invalid', () => {
    const world = createWorld(8, 8, 1);
    world.terrain[0] = Terrain.Water;
    applyCommand(world, { type: 'placeRoad', from: { x: 0, y: 2 }, to: { x: 7, y: 2 } });
    const tiles = previewTilesFor(world, 'residential', { x: 0, y: 0 }, { x: 2, y: 2 });
    expect(tiles).toHaveLength(9);
    expect(tiles.filter((t) => !t.valid).map((t) => `${t.x},${t.y}`)).toEqual([
      '0,0',
      '0,2',
      '1,2',
      '2,2',
    ]);
  });

  it('previews a placed Building footprint, all valid or all invalid', () => {
    const world = createWorld(8, 8, 1);
    expect(previewTilesFor(world, 'powerPlant', a, a)).toHaveLength(4);
    expect(previewTilesFor(world, 'powerPlant', a, a).every((t) => t.valid)).toBe(true);
    const pump = previewTilesFor(world, 'waterPump', a, a);
    expect(pump).toHaveLength(1);
    expect(pump[0]!.valid).toBe(false);
  });

  it('explains why a tool cannot act on the hovered tile', () => {
    const world = createWorld(8, 8, 1);
    world.building[9] = BuildingKind.PowerPlant;
    expect(toolHintFor(world, 'waterPump', { x: 4, y: 4 })).toBe(
      'Water pumps must be next to water',
    );
    expect(toolHintFor(world, 'residential', { x: 1, y: 1 })).toMatch(/Zones need open land/);
    expect(toolHintFor(world, 'residential', { x: 3, y: 3 })).toBeNull();
    expect(toolHintFor(world, 'pan', { x: 1, y: 1 })).toBeNull();
    expect(toolHintFor(world, 'road', null)).toBeNull();
  });
});
