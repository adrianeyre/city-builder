# Deployment

City Builder is a static site hosted on GitHub Pages at
**https://city-builder.adrianeyre.co.uk**. There is no server: the game, the simulation and the
saves all run in the player's browser.

[← Back to the README](../README.md)

## Continuous integration

Every pull request runs, in parallel jobs in [`.github/workflows/ci.yml`](../.github/workflows/ci.yml):

- lint and typecheck;
- the unit tests, in three shards;
- one production build (with the sprite atlas cached between runs), then the load budgets
  (`pnpm budgets`); the build is shared with the browser tests;
- the Playwright tests in Chromium against that build, in 16 shards;
- the 30-minute soak test;
- the benchmarks, compared with the base branch.

The browser tests that walk, drive or fly through the 3D city (the `explore` Playwright project:
`e2e/explore*.spec.ts` and tests tagged `@explore`) are drawn in software in CI at about a frame a
second, so each takes minutes. They run one per job on pushes to `main`, before the deploy, and on
demand, not on pull requests.

Run the same checks locally with `pnpm check` (plus `pnpm budgets`, `pnpm soak` and `pnpm e2e`).

## Pull request previews

Every pull request also gets a preview at
`https://city-builder.adrianeyre.co.uk/pr-preview/pr-N/`
([`.github/workflows/preview.yml`](../.github/workflows/preview.yml)), built with
`vite build --base /pr-preview/pr-N/`. It is removed when the pull request closes.

## Production

Merging to `main` builds the site and deploys it to the `gh-pages` branch. `public/CNAME` keeps the
custom domain, and production deploys leave the `pr-preview/` folders alone.

**One-time repository setup:** in _Settings → Pages_, serve from the `gh-pages` branch (root),
set the custom domain to `city-builder.adrianeyre.co.uk` and enforce HTTPS. Point a DNS `CNAME`
record for that host at `adrianeyre.github.io`.

## Releases

Follow the [release checklist](RELEASE.md), and record changes in the
[changelog](../CHANGELOG.md).
