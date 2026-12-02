import { describe, expect, it } from 'vitest';
import type { Advice, AdviceTopic } from '../../src/sim/systems/advisors';
import { adviceLevel, visibleAdvice, type DismissedAdvice } from '../../src/ui/advice';

const advice = (topic: AdviceTopic, severity: number): Advice => ({
  topic,
  severity,
  title: topic,
  message: `About ${topic}`,
  tile: -1,
});

describe('dismissing advice', () => {
  it('ranks severity into the dialog levels', () => {
    expect(adviceLevel(10)).toBe(0);
    expect(adviceLevel(50)).toBe(1);
    expect(adviceLevel(79)).toBe(1);
    expect(adviceLevel(80)).toBe(2);
  });

  it('hides dismissed advice while it stays the same or eases', () => {
    const dismissed: DismissedAdvice = new Map([['crime', 1]]);
    const now = [advice('pollution', 60), advice('crime', 55)];
    expect(visibleAdvice(now, dismissed).shown.map((a) => a.topic)).toEqual(['pollution']);
    const eased = visibleAdvice([advice('crime', 20)], dismissed);
    expect(eased.shown).toEqual([]);
    expect(eased.dismissed.get('crime')).toBe(1);
  });

  it('shows dismissed advice again once it gets worse', () => {
    const dismissed: DismissedAdvice = new Map([['crime', 1]]);
    const worse = visibleAdvice([advice('crime', 85)], dismissed);
    expect(worse.shown.map((a) => a.topic)).toEqual(['crime']);
    expect(worse.dismissed.has('crime')).toBe(false);
  });

  it('forgets a dismissal once the problem goes away, so it is shown if it returns', () => {
    const dismissed: DismissedAdvice = new Map([['crime', 1]]);
    const gone = visibleAdvice([advice('pollution', 60)], dismissed);
    expect(gone.dismissed.size).toBe(0);
    const back = visibleAdvice([advice('crime', 55)], gone.dismissed);
    expect(back.shown.map((a) => a.topic)).toEqual(['crime']);
  });
});
