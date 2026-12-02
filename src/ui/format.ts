import { TICKS_PER_MONTH } from '../sim/balance';
import { formatPounds } from '../sim/format';
import { calendarDate, type Season } from '../sim/tick';

const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

/** In-game date for the top bar, for example "3 Feb, Year 1". */
export function formatDate(tick: number): string {
  const { day, month, year } = calendarDate(tick);
  return `${day} ${MONTH_NAMES[month]}, Year ${year}`;
}

/** The month a number of whole months since the city was founded falls in: "Feb, Year 1". */
export function formatMonth(months: number): string {
  const { month, year } = calendarDate(months * TICKS_PER_MONTH);
  return `${MONTH_NAMES[month]}, Year ${year}`;
}

/** Season names for the top bar. */
export const SEASON_NAMES: Readonly<Record<Season, string>> = {
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
};

/** Whole numbers with thousands separators, for the top bar counters. */
export function formatCount(value: number): string {
  return value.toLocaleString('en-GB');
}

/** "used / supply" for a utility network. */
export function formatNetwork(network: {
  readonly supply: number;
  readonly demand: number;
}): string {
  return `${formatCount(network.demand)} / ${formatCount(network.supply)}`;
}

/** Money in whole pounds, for example "£12,500" or "-£300". */
export function formatMoney(value: number): string {
  return formatPounds(value);
}
