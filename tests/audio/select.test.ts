/** Which sound to make, and how loud (PRD §7). */
import { describe, expect, it } from 'vitest';
import {
  ambienceFor,
  AMBIENCE_THRESHOLDS,
  clampVolumes,
  effectsLevel,
  DEFAULT_VOLUMES,
  effectForCommand,
  effectForNotification,
  gainFor,
} from '../../src/audio/select';
import type { Command } from '../../src/sim/commands';

const at = { x: 1, y: 1 };

describe('effectForCommand', () => {
  it('maps each kind of Command to its sound', () => {
    const cases: [Command, string][] = [
      [{ type: 'placeRoad', from: at, to: at }, 'build'],
      [{ type: 'placeRail', from: at, to: at }, 'build'],
      [{ type: 'placeMotorway', from: at, to: at }, 'build'],
      [{ type: 'paintZone', from: at, to: at, zone: 1 } as Command, 'zone'],
      [{ type: 'bulldoze', from: at, to: at }, 'bulldoze'],
      [{ type: 'setTaxRate', rate: 9 } as Command, 'click'],
      [{ type: 'setOptions' } as Command, 'click'],
      [{ type: 'startDisaster', disaster: 'fire' } as Command, 'disaster'],
      [{ type: 'placeBuilding', kind: 'clinic', at } as unknown as Command, 'build'],
    ];
    for (const [command, effect] of cases) expect(effectForCommand(command)).toBe(effect);
  });
});

describe('effectForNotification', () => {
  it('stings when a disaster strikes', () => {
    expect(effectForNotification({ key: 'disaster:3:impact', severity: 'danger' })).toBe(
      'disaster',
    );
    expect(effectForNotification({ key: 'disaster:3:impact', severity: 'info' })).toBe('disaster');
  });

  it('warns of other dangers and chimes for everything else', () => {
    expect(effectForNotification({ key: 'disaster:3:warning', severity: 'danger' })).toBe(
      'warning',
    );
    expect(effectForNotification({ key: 'power', severity: 'danger' })).toBe('warning');
    expect(effectForNotification({ key: 'power', severity: 'warning' })).toBe('notify');
    expect(effectForNotification({ key: 'unlock:airport', severity: 'info' })).toBe('notify');
  });
});

describe('ambienceFor', () => {
  it('is all birdsong in a small town', () => {
    expect(ambienceFor(0, [])).toEqual({ birds: 1, hum: 0, traffic: 0, alarm: 0 });
    expect(ambienceFor(400, [])).toEqual({ birds: 1, hum: 0, traffic: 0, alarm: 0 });
  });

  it('grows a hum and traffic with the city as the birds thin', () => {
    const small = ambienceFor(5_000, []);
    const big = ambienceFor(80_000, []);
    expect(big.hum).toBeGreaterThan(small.hum);
    expect(big.traffic).toBeGreaterThan(small.traffic);
    expect(big.birds).toBeLessThan(small.birds);
    const huge = ambienceFor(1_000_000, []);
    expect(huge.birds).toBeCloseTo(AMBIENCE_THRESHOLDS.birdsFloor);
    expect(huge).toMatchObject({ hum: 1, traffic: 1, alarm: 0 });
  });

  it('keeps every level between 0 and 1', () => {
    for (const population of [-5, 0, 1, 999, 12_345, 50_000, 1e9, Number.NaN]) {
      const mix = ambienceFor(population, [{ type: 'flood', phase: 'impact' }]);
      for (const level of Object.values(mix)) {
        expect(level).toBeGreaterThanOrEqual(0);
        expect(level).toBeLessThanOrEqual(1);
      }
    }
  });

  it('sounds the alarm only while a disaster is in its impact phase', () => {
    expect(ambienceFor(10_000, [{ type: 'fire', phase: 'warning' }]).alarm).toBe(0);
    expect(ambienceFor(10_000, [{ type: 'fire', phase: 'recovery' }]).alarm).toBe(0);
    const striking = ambienceFor(10_000, [
      { type: 'fire', phase: 'recovery' },
      { type: 'monster', phase: 'impact' },
    ]);
    expect(striking.alarm).toBe(1);
    expect(striking.birds).toBeLessThan(ambienceFor(10_000, []).birds);
  });
});

describe('volumes', () => {
  it('clamps to 0 to 1 and fills gaps from the defaults', () => {
    expect(clampVolumes({ master: 2, ambient: -1, effects: 0.25, effectsOn: 'no' })).toEqual({
      master: 1,
      ambient: 0,
      effects: 0.25,
      effectsOn: true,
    });
    expect(clampVolumes({ effectsOn: false }).effectsOn).toBe(false);
    expect(clampVolumes({})).toEqual(DEFAULT_VOLUMES);
    expect(clampVolumes({ master: Number.NaN, ambient: '0.2', effects: null })).toEqual(
      DEFAULT_VOLUMES,
    );
  });

  it('has the documented defaults', () => {
    expect(DEFAULT_VOLUMES).toEqual({ master: 0.7, ambient: 0.5, effects: 0.8, effectsOn: true });
  });

  it('multiplies the master volume by the channel', () => {
    expect(gainFor(DEFAULT_VOLUMES, 'ambient')).toBeCloseTo(0.35);
    expect(gainFor(DEFAULT_VOLUMES, 'effects')).toBeCloseTo(0.56);
    expect(gainFor({ master: 0, ambient: 1, effects: 1, effectsOn: true }, 'effects')).toBe(0);
    expect(gainFor({ master: 3, ambient: 0.5, effects: 1, effectsOn: true }, 'ambient')).toBe(0.5);
  });

  it('silences only the effects when they are switched off', () => {
    const off = { ...DEFAULT_VOLUMES, effectsOn: false };
    expect(gainFor(off, 'effects')).toBe(0);
    expect(effectsLevel(off)).toBe(0);
    expect(gainFor(off, 'ambient')).toBeCloseTo(0.35);
    expect(effectsLevel(DEFAULT_VOLUMES)).toBe(0.8);
  });
});
