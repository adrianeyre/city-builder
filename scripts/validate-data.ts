/**
 * Build-time check of the typed data files in `src/data/` (Service building types, Leisure
 * venues and transport). Runs as part of `pnpm dev` and `pnpm build`, and fails the build on any bad value.
 */
import { validateAllData } from '../src/data/validate.ts';

const errors = validateAllData();
if (errors.length > 0) {
  console.error(`Data check failed:\n${errors.map((e) => `  - ${e}`).join('\n')}`);
  process.exit(1);
}
console.log(
  'Data check passed: services, leisure venues, transport, parks, power plants, water pumps, disasters and scenarios are valid',
);
