// Stamps the release this commit is about to become into the working tree, for CI's production
// build on main: release.yml publishes each merge to main as a `chore(release): x.y.z [skip ci]`
// commit, which sets package.json's version (the version the footer shows) and adds the notes to
// CHANGELOG.md (the footer's changelog), but `[skip ci]` means that commit is never built. CI
// builds and deploys the merge commit before it instead, so without this the site shows the
// previous release. Here the same plan release.yml makes (scripts/release/plan.ts, in dry-run, with
// no token) is written into package.json and CHANGELOG.md, as publish.ts writes them, so the
// deployed site is the release commit's. Nothing is committed; with nothing to release, nothing
// changes.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { planRelease } from './plan.ts';
import { withNotes, withVersion } from './publish.ts';

/**
 * Writes the release planned for the repository at `cwd` into its package.json and CHANGELOG.md,
 * and returns its version, or `undefined` (changing nothing) when there is nothing to release.
 */
export async function stampRelease({
  cwd,
  env,
}: {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}): Promise<string | undefined> {
  const plan = await planRelease({ cwd, env });
  if (plan === undefined) return undefined;
  const packagePath = join(cwd, 'package.json');
  writeFileSync(packagePath, withVersion(readFileSync(packagePath, 'utf8'), plan.version));
  const changelogPath = join(cwd, 'CHANGELOG.md');
  writeFileSync(changelogPath, withNotes(readFileSync(changelogPath, 'utf8'), plan.notes));
  return plan.version;
}

if (import.meta.main) {
  const version = await stampRelease({ cwd: process.cwd(), env: process.env });
  console.log(
    version === undefined
      ? 'Nothing to release: building the version in package.json.'
      : `Building as release ${version}.`,
  );
}
