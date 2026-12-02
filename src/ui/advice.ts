/**
 * Which of the advisors' advice the player sees. The player can dismiss a piece of advice with
 * its cross; it then stays hidden while the problem stays the same or eases, and comes back as
 * soon as it gets worse (moves up a level) or once it has gone away and returns. Advice is
 * recomputed every Month, so dismissals are kept by topic, not by object.
 */
import type { Advice, AdviceTopic } from '../sim/systems/advisors';

/** How pressing advice is: 0 worth a look, 1 important, 2 urgent. */
export type AdviceLevel = 0 | 1 | 2;

/** The words for each level, as the Advisors dialog shows them. */
export const ADVICE_LEVEL_NAMES: Readonly<Record<AdviceLevel, string>> = {
  0: 'Worth a look',
  1: 'Important',
  2: 'Urgent',
};

/** The level of a severity (0 to 100). */
export function adviceLevel(severity: number): AdviceLevel {
  return severity >= 80 ? 2 : severity >= 50 ? 1 : 0;
}

/** Topics the player dismissed, each with the level it had when they did. */
export type DismissedAdvice = ReadonlyMap<AdviceTopic, AdviceLevel>;

/**
 * The advice to show, and the dismissals still in force: a dismissal ends when its topic is no
 * longer advised (so a problem that returns later is shown again) or has got worse.
 */
export function visibleAdvice(
  advice: readonly Advice[],
  dismissed: DismissedAdvice,
): { shown: readonly Advice[]; dismissed: DismissedAdvice } {
  const kept = new Map<AdviceTopic, AdviceLevel>();
  const shown: Advice[] = [];
  for (const a of advice) {
    const at = dismissed.get(a.topic);
    if (at !== undefined && adviceLevel(a.severity) <= at) kept.set(a.topic, at);
    else shown.push(a);
  }
  return { shown, dismissed: kept };
}
