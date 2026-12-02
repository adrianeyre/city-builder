/** Save slots, compression, files and autosave (#66, #67, #68). */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { AutosaveSchedule } from '../../src/save/autosave';
import { compressSave, decompressSave, gzip, isGzip } from '../../src/save/compress';
import { saveFileName, SAVE_FILE_EXTENSION } from '../../src/save/file';
import {
  loadWorld,
  migrateSave,
  SAVE_VERSION,
  saveWorld,
  validateSave,
  type SaveFile,
} from '../../src/save/snapshot';
import { AUTOSAVE_ID, MemorySaveStore, newSlotId, type SlotMeta } from '../../src/save/storage';
import { AUTOSAVE } from '../../src/sim/balance';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { createRng } from '../../src/sim/rng';
import { BuildingKind, Density, hashWorld, Terrain, worldsEqual, Zone } from '../../src/sim/world';
import { orderSlots, slotSummary } from '../../src/ui/saves';
import { SimHost } from '../../src/worker/host';
import { buildCity } from '../sim/city';
import { addLot, runMonths } from '../sim/helpers';

const meta = (id: string, savedAt: number): SlotMeta => ({
  id,
  name: id,
  savedAt,
  tick: 30,
  population: 120,
  funds: 5000,
  seed: 1,
  size: 64,
});

describe('save format version 3 (#66)', () => {
  it('round-trips the economy, density and levels', () => {
    const sim = buildCity();
    sim.execute({ type: 'setTaxRate', rate: 13 });
    sim.execute({
      type: 'paintZone',
      from: { x: 3, y: 12 },
      to: { x: 8, y: 14 },
      zone: Zone.Residential,
      density: Density.High,
    });
    runMonths(sim, 4);
    sim.world.monthsInDebt = 2;
    const loaded = loadWorld(saveWorld(sim.world));
    expect(worldsEqual(loaded, sim.world)).toBe(true);
    expect(loaded.taxRate).toBe(13);
    expect(loaded.lastBudget).toEqual(sim.world.lastBudget);
    expect(loaded.monthsInDebt).toBe(2);
  });

  it('migrates a version 2 save: default taxes, low density, every Building at level 1', () => {
    const sim = buildCity();
    runMonths(sim, 3);
    const current = saveWorld(sim.world);
    const layers = { ...current.layers };
    delete layers['density'];
    delete layers['level'];
    const { taxRate: _t, monthsInDebt: _m, lastBudget: _b, ...rest } = current;
    const old: SaveFile = { ...rest, version: 2, layers };
    expect(migrateSave(old).version).toBe(SAVE_VERSION);
    const world = loadWorld(old);
    for (let i = 0; i < world.building.length; i++) {
      const growable = world.building[i]! >= BuildingKind.Residential && world.building[i]! <= 3;
      expect(world.level[i], `tile ${i}`).toBe(growable ? 1 : 0);
      expect(world.density[i]).toBe(Density.Low);
    }
  });

  it('rejects malformed saves with a plain-language reason', () => {
    const save = saveWorld(generateWorld(3, 64));
    expect(() => validateSave(null)).toThrow('Not a City Builder save');
    expect(() => validateSave({ ...save, width: 1.5 })).toThrow(
      "The save's width is not a whole number",
    );
    expect(() => validateSave({ ...save, width: 5000 })).toThrow('impossible map size');
    expect(() => validateSave({ ...save, lastBudget: { income: {} } })).toThrow(
      'budget is malformed',
    );
    expect(() => validateSave({ ...save, demand: null })).toThrow('demand is malformed');
  });

  it('save then load gives an identical world (property test)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2 ** 32 - 1 }),
        fc.integer({ min: 0, max: 3 }),
        (seed, months) => {
          const sim = new Simulation(generateWorld(seed, 64));
          sim.execute({ type: 'placeRoad', from: { x: 5, y: 20 }, to: { x: 50, y: 20 } });
          sim.execute({
            type: 'paintZone',
            from: { x: 6, y: 21 },
            to: { x: 30, y: 24 },
            zone: Zone.Residential,
          });
          sim.execute({ type: 'setTaxRate', rate: 3 + (seed % 15) });
          runMonths(sim, months);
          const loaded = loadWorld(JSON.parse(JSON.stringify(saveWorld(sim.world))) as SaveFile);
          expect(hashWorld(loaded)).toBe(hashWorld(sim.world));
        },
      ),
      { numRuns: 12 },
    );
  });
});

describe('compression (#66, #68)', () => {
  it('compresses saves with gzip and reads them back', async () => {
    const save = saveWorld(buildCity().world);
    const bytes = await compressSave(save);
    expect(isGzip(bytes)).toBe(true);
    expect(await decompressSave(bytes)).toEqual(save);
    // Plain JSON is accepted too.
    expect(await decompressSave(new TextEncoder().encode(JSON.stringify(save)))).toEqual(save);
  });

  it('keeps a large, built-up city under 2 MB (PRD §6.4)', async () => {
    // A 256x256 map covered in Buildings, roads every fourth row, and noisy Layers: harder to
    // compress than any real city.
    const sim = new Simulation(generateWorld(11, 256));
    const world = sim.world;
    world.terrain.fill(Terrain.Grass);
    const rng = createRng(99);
    for (let y = 0; y + 3 <= 256; y += 4) {
      for (let x = 0; x < 256; x++) world.road[y * 256 + x] = 1;
      for (let x = 0; x + 3 <= 256; x += 3) {
        const kind = 1 + rng.nextInt(3);
        addLot(world, x, y + 1, 3, kind);
        for (const t of [0, 1, 2]) world.level[(y + 1 + t) * 256 + x] = 1 + rng.nextInt(3);
      }
    }
    for (let i = 0; i < world.landValue.length; i++) {
      world.landValue[i] = rng.nextInt(200);
      world.happiness[i] = rng.nextInt(100);
      world.traffic[i] = world.road[i] ? rng.nextInt(255) : 0;
    }
    runMonths(sim, 1);
    const bytes = await compressSave(saveWorld(world));
    expect(bytes.length).toBeLessThan(2 * 1024 * 1024);
  }, 60_000);

  it('imports a file saved by an older version, migrating it', async () => {
    const current = saveWorld(buildCity().world);
    const layers = { ...current.layers };
    delete layers['density'];
    delete layers['level'];
    const { taxRate: _t, monthsInDebt: _m, lastBudget: _b, ...rest } = current;
    const old: SaveFile = { ...rest, version: 2, layers };
    const read = await decompressSave(await compressSave(old));
    expect(read.version).toBe(2);
    expect(loadWorld(read).taxRate).toBe(9);
  });

  it('turns damaged or foreign files into plain-language errors', async () => {
    await expect(decompressSave(new Uint8Array())).rejects.toThrow('The file is empty');
    await expect(decompressSave(new TextEncoder().encode('hello'))).rejects.toThrow(
      'Not a City Builder save',
    );
    const truncated = (await gzip(new TextEncoder().encode('{"format":'))).slice(0, 12);
    await expect(decompressSave(truncated)).rejects.toThrow('damaged');
    const other = await gzip(new TextEncoder().encode(JSON.stringify({ format: 'other' })));
    await expect(decompressSave(other)).rejects.toThrow('Not a City Builder save');
  });
});

describe('save slots (#66, #67)', () => {
  it('lists, overwrites and deletes slots, newest first', async () => {
    const store = new MemorySaveStore();
    await store.write(meta('a', 1), new Uint8Array([1]));
    await store.write(meta('b', 2), new Uint8Array([2]));
    expect((await store.list()).map((s) => s.id)).toEqual(['b', 'a']);
    await store.write(meta('a', 3), new Uint8Array([3]));
    expect((await store.list()).map((s) => s.id)).toEqual(['a', 'b']);
    expect(await store.read('a')).toEqual(new Uint8Array([3]));
    await store.remove('a');
    expect(await store.read('a')).toBeNull();
    expect(newSlotId(1000)).toMatch(/^slot-/);
  });

  it('shows the autosave first in the dialog, with a summary of each slot', () => {
    const slots = orderSlots([meta('x', 5), meta(AUTOSAVE_ID, 1), meta('y', 9)]);
    expect(slots.map((s) => s.id)).toEqual([AUTOSAVE_ID, 'y', 'x']);
    expect(slotSummary(slots[0]!)).toBe('1 Jul, Year 1 · 120 residents · £5,000');
  });
});

describe('autosave (#67)', () => {
  it('is due every few Months, and never twice for the same Tick', () => {
    const schedule = new AutosaveSchedule();
    for (let m = 1; m < AUTOSAVE.everyMonths; m++) expect(schedule.monthEnded()).toBe(false);
    expect(schedule.monthEnded()).toBe(true);
    expect(schedule.shouldSave(90)).toBe(true);
    expect(schedule.shouldSave(90)).toBe(false);
    expect(schedule.shouldSave(91)).toBe(true);
    expect(schedule.monthEnded()).toBe(false);
    schedule.reset();
  });
});

describe('files (#68)', () => {
  it('names an exported city after its seed and in-game date', () => {
    expect(saveFileName(1234, 0)).toBe(`city-1234-year-1-jun${SAVE_FILE_EXTENSION}`);
    expect(saveFileName(7, 30 * 14)).toBe('city-7-year-2-aug.citybuilder');
  });
});

describe('saving and loading through the worker (#66)', () => {
  it('answers a snapshot request and loads a save in place of the running city', () => {
    const host = new SimHost();
    host.handle({ type: 'init', seed: 5, size: 64 });
    host.handle({
      type: 'command',
      command: { type: 'placeRoad', from: { x: 1, y: 1 }, to: { x: 30, y: 1 } },
    });
    const [reply] = host.handle({ type: 'requestSnapshot', id: 7 });
    if (reply!.message.type !== 'snapshot') throw new Error('expected a snapshot');
    expect(reply!.message.id).toBe(7);
    const save = reply!.message.save;
    const saved = hashWorld(host.simulation!.world);

    host.handle({ type: 'init', seed: 6, size: 128 });
    const [ready] = host.handle({ type: 'load', save });
    expect(ready!.message.type).toBe('ready');
    if (ready!.message.type === 'ready') expect(ready!.message.width).toBe(64);
    expect(hashWorld(host.simulation!.world)).toBe(saved);
    expect(host.running).toBe(false);

    const [failed] = host.handle({ type: 'load', save: { ...save, version: 99 } });
    expect(failed!.message).toEqual({
      type: 'loadFailed',
      reason: 'This save is from a newer version (99) of the game',
    });
    expect(hashWorld(host.simulation!.world)).toBe(saved);
  });
});
