/**
 * Export and import a city as a file (PRD §4.2; §10: export/import guards against cleared browser
 * storage). An exported file is the compressed save (`compress.ts`) with a `.citybuilder` name.
 */
import { calendarDate } from '../sim/tick';

export const SAVE_FILE_EXTENSION = '.citybuilder';
export const SAVE_FILE_TYPE = 'application/gzip';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/**
 * A file name for a city: its name (or seed) and in-game date, for example
 * `riverside-year-3-mar.citybuilder` or `city-1234-year-3-mar.citybuilder`.
 */
export function saveFileName(seed: number, tick: number, name = ''): string {
  const { year, month } = calendarDate(tick);
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return `${slug || `city-${seed}`}-year-${year}-${MONTHS[month]}${SAVE_FILE_EXTENSION}`;
}
