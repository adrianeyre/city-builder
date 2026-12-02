import { readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Every atlas frame name in `assets/sprites/`: the path of each `<name>@1x.png` without the suffix.
 * (Each frame also has a `@2x.png`; `tests/scripts/atlas.test.ts` checks the pairs.)
 */
export function sprites(dir = join(process.cwd(), 'assets', 'sprites'), prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sprites(join(dir, e.name), `${prefix}${e.name}/`)
      : e.name.endsWith('@1x.png')
        ? [`${prefix}${e.name.slice(0, -'@1x.png'.length)}`]
        : [],
  );
}
