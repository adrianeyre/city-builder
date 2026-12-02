import { describe, expect, it } from 'vitest';
import { TICKS_PER_MONTH, TICKS_PER_SECOND_AT_1X } from '../../src/sim/balance';
import { generateWorld } from '../../src/sim/systems/terrain';
import { LAYER_NAMES, LAYER_TYPES, Terrain, tileIndex } from '../../src/sim/world';
import { decodeTileDiff, encodeFullWorld, encodeTileDiff } from '../../src/worker/diff';
import { SimHost } from '../../src/worker/host';
import { TileMirror } from '../../src/worker/mirror';
import { isToWorker, type FromWorker, type Outgoing } from '../../src/worker/protocol';

function only(out: Outgoing[]): FromWorker {
  expect(out).toHaveLength(1);
  return out[0]!.message;
}

function firstLandRun(mirror: TileMirror, length: number): { x: number; y: number } {
  for (let y = 0; y < mirror.height; y++) {
    for (let x = 0; x + length <= mirror.width; x++) {
      let ok = true;
      for (let i = 0; i < length; i++) if (mirror.terrainAt(x + i, y) === Terrain.Water) ok = false;
      if (ok) return { x, y };
    }
  }
  throw new Error('no land');
}

describe('tile diffs', () => {
  it('round-trip tile values through one transferable buffer', () => {
    const world = generateWorld(3, 64);
    world.road[10] = 1;
    world.elevation[11] = -3;
    const buffer = encodeTileDiff(world, [10, 11, 10, 4095]);
    const diff = decodeTileDiff(buffer);
    expect(diff.count).toBe(3);
    expect([...diff.indices]).toEqual([10, 11, 4095]);
    expect(diff.layers.road[0]).toBe(1);
    expect(diff.layers.elevation[1]).toBe(-3);
    expect(diff.layers.terrain[2]).toBe(world.terrain[4095]);
    expect(buffer.byteLength % 4).toBe(0);
  });

  it('are compact: a 4-byte index plus one value per Layer for each changed tile', () => {
    const world = generateWorld(3, 64);
    const perTile =
      4 + LAYER_NAMES.reduce((sum, name) => sum + LAYER_TYPES[name].BYTES_PER_ELEMENT, 0);
    // 41 Layers since tunnels (road and rail tunnels, Tunnel entrances): under 60 bytes a tile.
    expect(perTile).toBeLessThanOrEqual(60);
    expect(encodeTileDiff(world, [1, 2, 3, 4, 5]).byteLength).toBeLessThanOrEqual(
      4 + 5 * perTile + 3,
    );
  });

  it('let the mirror rebuild the full world', () => {
    const world = generateWorld(8, 64);
    const mirror = new TileMirror(64, 64, 8);
    mirror.applyDiff(encodeFullWorld(world));
    expect(mirror.tiles.terrain).toEqual(world.terrain);
    expect(mirror.tiles.elevation).toEqual(world.elevation);
  });
});

describe('message validation', () => {
  it('accepts well-formed messages only', () => {
    expect(isToWorker({ type: 'init', seed: 1, size: 64 })).toBe(true);
    expect(isToWorker({ type: 'init', seed: 1, size: 65 })).toBe(false);
    expect(isToWorker({ type: 'init', seed: 1, size: 64, planned: true })).toBe(true);
    expect(isToWorker({ type: 'init', seed: 1, size: 64, planned: 'yes' })).toBe(false);
    expect(isToWorker({ type: 'setSpeed', speed: '4x' })).toBe(true);
    expect(isToWorker({ type: 'setSpeed', speed: 'warp' })).toBe(false);
    expect(isToWorker({ type: 'undo' })).toBe(true);
    expect(isToWorker({ type: 'command', command: { type: 'nope' } })).toBe(false);
    expect(isToWorker('hello')).toBe(false);
  });
});

describe('SimHost (worker side, headless)', () => {
  it('rejects malformed messages and commands before init', () => {
    const host = new SimHost();
    expect(only(host.handle({ type: 'bogus' }))).toEqual({
      type: 'rejected',
      reason: 'Malformed message',
    });
    expect(only(host.handle({ type: 'undo' })).type).toBe('rejected');
  });

  it('founds a Planned city on init when asked, with nothing to undo', () => {
    const host = new SimHost();
    const ready = only(host.handle({ type: 'init', seed: 42, size: 64, planned: true }));
    if (ready.type !== 'ready') throw new Error('expected ready');
    const mirror = new TileMirror(ready.width, ready.height, ready.seed);
    mirror.applyDiff(ready.tiles);
    expect(mirror.tiles.road.some((v) => v === 1)).toBe(true);
    expect(mirror.tiles.zone.some((v) => v !== 0)).toBe(true);
    expect(ready.stats.canUndo).toBe(false);
  });

  it('sends the whole world on init and diffs for commands, undo and redo', () => {
    const host = new SimHost();
    const ready = host.handle({ type: 'init', seed: 42, size: 64 });
    const readyMsg = only(ready);
    if (readyMsg.type !== 'ready') throw new Error('expected ready');
    expect(ready[0]!.transfer).toEqual([readyMsg.tiles]);
    const mirror = new TileMirror(readyMsg.width, readyMsg.height, readyMsg.seed);
    mirror.applyDiff(readyMsg.tiles);

    const start = firstLandRun(mirror, 4);
    const placed = only(
      host.handle({
        type: 'command',
        command: { type: 'placeRoad', from: start, to: { x: start.x + 3, y: start.y } },
      }),
    );
    if (placed.type !== 'diff' || !placed.tiles) throw new Error('expected diff with tiles');
    expect(placed.stats.canUndo).toBe(true);
    mirror.applyDiff(placed.tiles);
    for (let i = 0; i < 4; i++) expect(mirror.roadAt(start.x + i, start.y)).toBe(true);

    const undone = only(host.handle({ type: 'undo' }));
    if (undone.type !== 'diff' || !undone.tiles) throw new Error('expected diff');
    mirror.applyDiff(undone.tiles);
    expect(mirror.roadAt(start.x, start.y)).toBe(false);
    expect(undone.stats.canRedo).toBe(true);

    const redone = only(host.handle({ type: 'redo' }));
    if (redone.type !== 'diff' || !redone.tiles) throw new Error('expected diff');
    mirror.applyDiff(redone.tiles);
    expect(mirror.roadAt(start.x, start.y)).toBe(true);

    // The mirror, built only from diffs, matches the worker's world.
    const world = host.simulation!.world;
    expect(mirror.tiles.road).toEqual(world.road);
    expect(mirror.tiles.terrain).toEqual(world.terrain);
  });

  it('runs ticks on the fixed timestep, reports Month boundaries and commits undo', () => {
    const host = new SimHost();
    host.handle({ type: 'init', seed: 1, size: 64 });
    host.handle({
      type: 'command',
      command: { type: 'bulldoze', from: { x: 0, y: 0 }, to: { x: 63, y: 63 } },
    });
    expect(host.advance(1000)).toEqual([]); // paused

    const speed = only(host.handle({ type: 'setSpeed', speed: '4x' }));
    if (speed.type !== 'diff') throw new Error('expected diff');
    expect(speed.stats.speed).toBe('4x');
    expect(host.running).toBe(true);

    const events: number[] = [];
    let tick = 0;
    for (let i = 0; i < 100; i++) {
      for (const { message } of host.advance(100)) {
        if (message.type !== 'diff') continue;
        tick = message.stats.tick;
        expect(message.stats.canUndo).toBe(false);
        for (const e of message.events) if (e.type === 'monthEnded') events.push(e.tick);
      }
    }
    expect(tick).toBe(10 * TICKS_PER_SECOND_AT_1X * 4);
    expect(events).toEqual(
      Array.from(
        { length: Math.floor(tick / TICKS_PER_MONTH) },
        (_, i) => (i + 1) * TICKS_PER_MONTH,
      ),
    );
  });

  it('keeps the same sim code headless: identical worlds for identical inputs', () => {
    const run = (): Uint8Array => {
      const host = new SimHost();
      host.handle({ type: 'init', seed: 5, size: 64 });
      host.handle({
        type: 'command',
        command: { type: 'placeRoad', from: { x: 2, y: 2 }, to: { x: 20, y: 2 } },
      });
      return host.simulation!.world.road.slice();
    };
    expect(run()).toEqual(run());
    expect(tileIndex({ width: 64 }, 2, 2)).toBe(130);
  });
});

describe('command results', () => {
  it('answers a Command sent with an id with whether it changed anything', () => {
    const host = new SimHost();
    host.handle({ type: 'init', seed: 42, size: 64 });
    const events = (out: Outgoing[]) => {
      const message = only(out);
      return message.type === 'diff' ? message.events : [];
    };
    // Off the map: nothing changes.
    const refused = host.handle({
      type: 'command',
      id: 7,
      command: { type: 'placeBuilding', kind: 'powerPlant', at: { x: -5, y: -5 } },
    });
    expect(events(refused)).toEqual([{ type: 'commandResult', id: 7, changed: false }]);
    const built = host.handle({
      type: 'command',
      id: 8,
      command: { type: 'placeWaterPipe', from: { x: 1, y: 1 }, to: { x: 4, y: 1 } },
    });
    expect(events(built)).toEqual([{ type: 'commandResult', id: 8, changed: true }]);
    // Without an id, no result event.
    const plain = host.handle({
      type: 'command',
      command: { type: 'placePowerCable', from: { x: 1, y: 2 }, to: { x: 4, y: 2 } },
    });
    expect(events(plain)).toEqual([]);
    expect(isToWorker({ type: 'command', id: 'x', command: { type: 'setTaxRate', rate: 9 } })).toBe(
      false,
    );
  });
});
