/** The bankruptcy warning stage (#70, PRD §5.7). */
import { describe, expect, it } from 'vitest';
import { BANKRUPTCY, TICKS_PER_MONTH } from '../../src/sim/balance';
import { applyCommand, isBankrupt } from '../../src/sim/commands';
import { Simulation } from '../../src/sim/simulation';
import { updateDebt } from '../../src/sim/systems/monthly';
import { SimHost } from '../../src/worker/host';
import { flatWorld, runMonths } from './helpers';

const at = (x: number, y: number) => ({ x, y });

/** A city that loses money every Month: a road and nothing paying tax. */
function losingCity(funds: number): Simulation {
  const world = flatWorld(16);
  applyCommand(world, { type: 'placeRoad', from: at(0, 4), to: at(15, 4) });
  world.funds = funds;
  return new Simulation(world);
}

describe('the bankruptcy warning stage (#70)', () => {
  it('counts Months in debt and resets when the city recovers', () => {
    const world = flatWorld(4);
    world.funds = -1;
    updateDebt(world);
    updateDebt(world);
    expect(world.monthsInDebt).toBe(2);
    world.funds = 0;
    updateDebt(world);
    expect(world.monthsInDebt).toBe(0);
  });

  it('warns every Month with the Months left, then fails the city', () => {
    const sim = losingCity(5);
    const debtNotes: string[] = [];
    let wentBankrupt = 0;
    for (let t = 0; t < TICKS_PER_MONTH * (BANKRUPTCY.graceMonths + 2); t++) {
      const result = sim.tick();
      if (result.wentBankrupt) wentBankrupt += 1;
      for (const n of result.notifications)
        if (n.key.startsWith('debt:')) debtNotes.push(n.message);
    }
    expect(debtNotes).toHaveLength(BANKRUPTCY.graceMonths);
    expect(debtNotes[0]).toMatch(new RegExp(`${BANKRUPTCY.graceMonths} months left`));
    expect(debtNotes.at(-1)).toMatch(/1 month left/);
    expect(wentBankrupt).toBe(1);
    expect(sim.bankrupt).toBe(true);
    expect(isBankrupt(sim.world)).toBe(true);
  });

  it('refuses building while in debt, but lets the player cut costs', () => {
    const sim = losingCity(5);
    runMonths(sim, 1);
    expect(sim.world.funds).toBeLessThan(0);
    expect(sim.execute({ type: 'placeRoad', from: at(0, 8), to: at(5, 8) }).indices).toHaveLength(
      0,
    );
    expect(sim.execute({ type: 'setTaxRate', rate: 15 }).scalars).toBeDefined();
    expect(sim.execute({ type: 'bulldoze', from: at(0, 4), to: at(15, 4) }).indices.length).toBe(
      16,
    );
  });

  it('accepts no Commands once bankrupt', () => {
    const sim = losingCity(0);
    sim.world.monthsInDebt = BANKRUPTCY.graceMonths + 1;
    expect(sim.execute({ type: 'setTaxRate', rate: 15 }).scalars).toBeUndefined();
    expect(sim.execute({ type: 'bulldoze', from: at(0, 4), to: at(15, 4) }).indices).toHaveLength(
      0,
    );
  });

  it('stops time in the worker and says so', () => {
    const host = new SimHost();
    host.handle({ type: 'init', seed: 3, size: 64 });
    const sim = host.simulation!;
    sim.world.funds = -1;
    sim.world.monthsInDebt = BANKRUPTCY.graceMonths;
    host.handle({ type: 'setSpeed', speed: '4x' });
    let bankrupt = false;
    for (let i = 0; i < 200 && !bankrupt; i++)
      for (const { message } of host.advance(100))
        if (message.type === 'diff' && message.events.some((e) => e.type === 'bankrupt')) {
          bankrupt = true;
          expect(message.stats.bankrupt).toBe(true);
          expect(message.stats.speed).toBe('paused');
        }
    expect(bankrupt).toBe(true);
    expect(host.running).toBe(false);
    const [reply] = host.handle({ type: 'setSpeed', speed: '1x' });
    expect(reply!.message.type === 'diff' && reply!.message.stats.speed).toBe('paused');
  });
});
