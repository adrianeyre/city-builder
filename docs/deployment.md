# Deployment

City Builder is a static site hosted on GitHub Pages at
**https://city-builder.adrianeyre.co.uk**. There is no server: the game, the simulation and the
saves all run in the player's browser.

[← Back to the README](../README.md)

## Continuous integration

Every pull request runs, in parallel jobs in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml):

- lint and typecheck;
- the unit tests, in three shards, each sending its coverage to
  [Codecov](https://codecov.io/gh/adrianeyre/city-builder) (with the `CODECOV_TOKEN` secret; a
  failed upload never fails the run);
- one production build (with the sprite atlas cached between runs), then the load budgets
  (`pnpm budgets`); the build is shared with the browser tests;
- the Playwright tests in Chromium against that build, in 16 shards;
- the 30-minute soak test;
- the benchmarks, compared with the base branch.

The browser tests that walk, drive or fly through the 3D city (the `explore` Playwright project:
`e2e/explore*.spec.ts` and tests tagged `@explore`) are drawn in software in CI at about a frame a
second, so each takes minutes. They run one per job on pushes to `main`, before the deploy, and on
demand, not on pull requests. In automated browsers Explore's game time keeps up with the clock
however slowly frames are drawn (`keepTime`), so the tests' real-time waits hold on those runners.

Run the same checks locally with `pnpm check` (plus `pnpm budgets`, `pnpm soak` and `pnpm e2e`).

## Pull request previews

Every pull request also gets a preview at
`https://city-builder.adrianeyre.co.uk/pr-preview/pr-N/`
([`.github/workflows/preview.yml`](../.github/workflows/preview.yml)), built with
`vite build --base /pr-preview/pr-N/`. It is removed when the pull request closes.

## Production

Merging to `main` builds the site and deploys it to the `gh-pages` branch. `public/CNAME` keeps the
custom domain, and production deploys leave the `pr-preview/` folders alone. The PR previews write
to the same branch. Those pushes use the workflow token, which starts no other workflow, so the
Pages workflow ([`.github/workflows/pages.yml`](../.github/workflows/pages.yml)) runs when CI on
`main` or a PR preview finishes, and publishes the `gh-pages` branch to GitHub Pages.

**One-time repository setup:** in _Settings → Pages_, set the source to **GitHub Actions**, set
the custom domain to `city-builder.adrianeyre.co.uk` and enforce HTTPS. Point a DNS `CNAME` record
for that host at `adrianeyre.github.io`. For coverage, add the repository on Codecov and its upload
token as the `CODECOV_TOKEN` Actions secret.

## Releases

Every merge to `main` is released by the Release workflow
([`.github/workflows/release.yml`](../.github/workflows/release.yml)): semantic-release reads the
[Conventional Commits](https://www.conventionalcommits.org) since the last tag (`feat` for a minor
version, `fix` for a patch, `!` or `BREAKING CHANGE` for a major) and, if any call for one, the
workflow sets the version in `package.json`, puts the notes under `## [Unreleased]` in the
[changelog](../CHANGELOG.md), commits both with `[skip ci]`, tags `vX.Y.Z` and creates the GitHub
release. Planning runs the dependencies in a job with no write token; only
`scripts/release/publish.ts`, which imports nothing but Node's own modules, holds one. For a
milestone release, follow the [release checklist](RELEASE.md) first.
