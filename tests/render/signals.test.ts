/** Traffic lights' timing and roundabouts as drawn (ADR-0017). */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  roundaboutFrame,
  signalsRoadFrame,
  speedCameraFrame,
  speedCameraVanFrame,
  trafficLightsFrame,
} from '../../src/render/autotile';
import {
  islandCentre,
  ringRadius,
  ROUNDABOUT,
  SIGNAL_CYCLE,
  SIGNAL_TIMING,
  signalAspect,
  signalAxis,
  signalOffset,
  signalPhase,
  viewPhase,
} from '../../src/render/signals';
import { roundaboutRing } from '../../src/render/vehicles';
import { isJunctionMask } from '../../src/sim/trafficControl';

describe('traffic light phases', () => {
  it('give each axis green then amber in turn, never both green', () => {
    const seen: number[] = [];
    for (let t = 0; t < SIGNAL_CYCLE; t += 0.25) {
      const phase = signalPhase(t - signalOffset(3), 3);
      if (seen.at(-1) !== phase) seen.push(phase);
      const ns = signalAspect(phase, 'ns');
      const ew = signalAspect(phase, 'ew');
      expect(ns === 'red' || ew === 'red').toBe(true);
      expect(ns !== ew).toBe(true);
    }
    expect(seen).toEqual([0, 1, 2, 3]);
  });

  it('show green for longer than amber', () => {
    let green = 0;
    let amber = 0;
    for (let t = 0; t < SIGNAL_CYCLE; t += 0.5) {
      const aspect = signalAspect(signalPhase(t, 0), 'ns');
      if (aspect === 'green') green += 0.5;
      if (aspect === 'amber') amber += 0.5;
    }
    expect(green).toBeCloseTo(SIGNAL_TIMING.green, 0);
    expect(amber).toBeCloseTo(SIGNAL_TIMING.amber, 0);
  });

  it('differ from junction to junction', () => {
    const phases = new Set(Array.from({ length: 20 }, (_, k) => signalPhase(0, k * 37)));
    expect(phases.size).toBeGreaterThan(1);
  });

  it('name approaches by axis, and swap axes on a map turned a quarter', () => {
    expect([0, 1, 2, 3].map(signalAxis)).toEqual(['ns', 'ew', 'ns', 'ew']);
    expect(viewPhase(0, 0)).toBe(0);
    expect(viewPhase(0, 1)).toBe(2);
    expect(viewPhase(3, 2)).toBe(3);
    expect(viewPhase(3, 3)).toBe(1);
  });
});

describe('junction sprites', () => {
  const masks = Array.from({ length: 16 }, (_, m) => m).filter(isJunctionMask);

  it('exist for every T-junction and crossroads, and every light phase', () => {
    expect(masks).toEqual([7, 11, 13, 14, 15]);
    const frames = masks.flatMap((m) => [
      roundaboutFrame(m),
      signalsRoadFrame(m),
      ...[0, 1, 2, 3].map((p) => trafficLightsFrame(m, p)),
    ]);
    for (const frame of frames)
      expect(existsSync(`assets/sprites/${frame}@1x.png`), frame).toBe(true);
  });

  it('include speed cameras and their vans along either axis, on the map and in Explore', () => {
    for (const axis of ['x', 'y'] as const)
      for (const frame of [speedCameraFrame(axis), speedCameraVanFrame(axis)]) {
        expect(existsSync(`assets/sprites/${frame}@1x.png`), frame).toBe(true);
        expect(existsSync(`public/explore/models/${frame}.glb`), frame).toBe(true);
      }
  });

  it('have an Explore model for the roads and the unlit poles', () => {
    for (const m of masks)
      for (const frame of [roundaboutFrame(m), signalsRoadFrame(m), trafficLightsFrame(m, null)])
        expect(existsSync(`public/explore/models/${frame}.glb`), frame).toBe(true);
  });
});

describe('roundabouts', () => {
  it('sit in the middle of a crossroads, and off the middle of a T away from its missing side', () => {
    expect(islandCentre(0b1111)).toEqual({ x: 0, y: 0 });
    // Missing west: the island moves east.
    expect(islandCentre(0b0111)).toEqual({ x: ROUNDABOUT.offset, y: 0 });
    // Missing north: the island moves south.
    expect(islandCentre(0b1110)).toEqual({ x: 0, y: ROUNDABOUT.offset });
  });

  it('push map vehicles out round the island, and leave those clear of it alone', () => {
    const pushed = roundaboutRing(5.05, 7.02, 0b1111);
    expect(Math.hypot(pushed.x - 5, pushed.y - 7)).toBeCloseTo(ringRadius(0b1111), 6);
    expect(roundaboutRing(5.45, 7, 0b1111)).toEqual({ x: 5.45, y: 7 });
    const middle = roundaboutRing(5, 7, 0b1111);
    expect(Math.hypot(middle.x - 5, middle.y - 7)).toBeCloseTo(ringRadius(0b1111), 6);
  });
});
