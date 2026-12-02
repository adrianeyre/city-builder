import { describe, expect, it, vi } from 'vitest';
import { MAX_CATCH_UP_MS, TICKS_PER_MONTH, TICKS_PER_SECOND_AT_1X } from '../../src/sim/balance';
import { Simulation } from '../../src/sim/simulation';
import { generateWorld } from '../../src/sim/systems/terrain';
import { calendarDate, isMonthBoundary, isSpeed, TickClock } from '../../src/sim/tick';

describe('TickClock', () => {
  it('runs no ticks while paused', () => {
    const clock = new TickClock();
    expect(clock.speed).toBe('paused');
    expect(clock.advance(10_000)).toBe(0);
  });

  it('runs TICKS_PER_SECOND_AT_1X ticks per second at 1x, scaled by speed', () => {
    for (const [speed, multiplier] of [
      ['1x', 1],
      ['2x', 2],
      ['4x', 4],
    ] as const) {
      const clock = new TickClock(speed);
      let ticks = 0;
      for (let i = 0; i < 100; i++) ticks += clock.advance(10); // one real second
      expect(ticks).toBe(TICKS_PER_SECOND_AT_1X * multiplier);
    }
  });

  it('accumulates partial time with a fixed timestep', () => {
    const clock = new TickClock('1x');
    const interval = 1000 / TICKS_PER_SECOND_AT_1X;
    expect(clock.advance(interval - 1)).toBe(0);
    expect(clock.advance(1)).toBe(1);
    expect(clock.tickIntervalMs).toBe(interval);
  });

  it('caps catch-up after a long pause in real time', () => {
    const clock = new TickClock('4x');
    expect(clock.advance(60_000)).toBe((MAX_CATCH_UP_MS / 1000) * TICKS_PER_SECOND_AT_1X * 4);
  });

  it('clears the accumulator when paused', () => {
    const clock = new TickClock('1x');
    clock.advance(400);
    clock.setSpeed('paused');
    clock.setSpeed('1x');
    expect(clock.advance(200)).toBe(0);
    expect(clock.tickIntervalMs).toBe(1000 / TICKS_PER_SECOND_AT_1X);
    clock.setSpeed('paused');
    expect(clock.tickIntervalMs).toBe(Infinity);
  });

  it('validates speeds', () => {
    expect(isSpeed('2x')).toBe(true);
    expect(isSpeed('3x')).toBe(false);
    expect(isSpeed('toString')).toBe(false);
  });
});

describe('calendar', () => {
  it('maps ticks to days, months and years', () => {
    // The city is founded on 1 June (month 5) of Year 1, and the year turns over in January.
    expect(calendarDate(0)).toEqual({ year: 1, month: 5, day: 1 });
    expect(calendarDate(TICKS_PER_MONTH - 1)).toEqual({ year: 1, month: 5, day: TICKS_PER_MONTH });
    expect(calendarDate(TICKS_PER_MONTH)).toEqual({ year: 1, month: 6, day: 1 });
    expect(calendarDate(TICKS_PER_MONTH * 6)).toEqual({ year: 1, month: 11, day: 1 });
    expect(calendarDate(TICKS_PER_MONTH * 7)).toEqual({ year: 2, month: 0, day: 1 });
    expect(calendarDate(TICKS_PER_MONTH * 12)).toEqual({ year: 2, month: 5, day: 1 });
    expect(isMonthBoundary(0)).toBe(false);
    expect(isMonthBoundary(TICKS_PER_MONTH)).toBe(true);
  });
});

describe('Simulation tick', () => {
  it('fires the month hook (budget and growth) at each Month boundary', () => {
    const run = vi.fn();
    const sim = new Simulation(generateWorld(1, 64));
    sim.onMonth({ name: 'test', run });
    const ended: number[] = [];
    for (let i = 0; i < TICKS_PER_MONTH * 3; i++) {
      const result = sim.tick();
      if (result.monthEnded) ended.push(result.tick);
    }
    expect(ended).toEqual([TICKS_PER_MONTH, TICKS_PER_MONTH * 2, TICKS_PER_MONTH * 3]);
    expect(run).toHaveBeenCalledTimes(3);
    expect(run.mock.calls[0]![0].date).toEqual({ year: 1, month: 6, day: 1 });
  });

  it('runs the built-in monthly systems in order', () => {
    const order: string[] = [];
    const sim = new Simulation(generateWorld(1, 64), [
      { name: 'budget', run: () => order.push('budget') },
      { name: 'growth', run: () => order.push('growth') },
    ]);
    for (let i = 0; i < TICKS_PER_MONTH; i++) sim.tick();
    expect(order).toEqual(['budget', 'growth']);
  });
});
