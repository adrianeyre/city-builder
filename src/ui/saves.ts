/**
 * Text for the save/load dialog (PRD §4.1 UI). Pure, so it is unit-tested.
 */
import { AUTOSAVE_ID, type SlotMeta } from '../save/storage';
import { formatCount, formatDate, formatMoney } from './format';

/** One line about a slot: in-game date, population and funds. */
export function slotSummary(slot: SlotMeta): string {
  return `${formatDate(slot.tick)} · ${formatCount(slot.population)} residents · ${formatMoney(slot.funds)}`;
}

/** When a slot was saved, in the player's local time. */
export function savedAtText(slot: SlotMeta): string {
  return new Date(slot.savedAt).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** The autosave first, then manual saves newest first. */
export function orderSlots(slots: readonly SlotMeta[]): SlotMeta[] {
  return [...slots].sort((a, b) =>
    a.id === AUTOSAVE_ID ? -1 : b.id === AUTOSAVE_ID ? 1 : b.savedAt - a.savedAt,
  );
}

export function isAutosave(slot: SlotMeta): boolean {
  return slot.id === AUTOSAVE_ID;
}
