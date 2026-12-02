# Release checklist

The steps for a public release of City Builder, such as v1.0 (PRD §8 M6). Every merge to `main`
with a `feat` or `fix` commit is released automatically by the Release workflow
([`.github/workflows/release.yml`](../.github/workflows/release.yml), section 5), so for a
milestone release work through these in order on a release branch, and tick every box before it
merges. A release is only "done" when it is live at https://city-builder.adrianeyre.co.uk and the
checks below pass there.

## 1. Blocking gate: final art review

**No release ships with placeholder art.** This gate comes first because it blocks everything
after it (PRD §8 M6 and M7, decision 34).

- [ ] Every open "Art: ..." issue is closed with final art: #39, #42, #55, #56, #57 and #58
      (check `gh issue list --search "Art: in:title" --state open` for any added since).
- [ ] Every sprite in the atlas is final art rendered through the Blender template. No CC0
      placeholder from `pnpm art:placeholders` and no SVG stand-in remains in `assets/sprites/`.
- [ ] Each sprite passes the review checklist in [`ART-BIBLE.md`](ART-BIBLE.md#review-checklist-m6-gate):
      camera and anchor, light and palette, 1x legibility and 2x crispness, no KTX2 artefacts,
      licence recorded in [`ASSETS.md`](ASSETS.md).
- [ ] The reference city scene (fixed seed and command list) screenshot test passes in CI, and
      its baseline was updated deliberately for the final art.
- [ ] The landing page screenshots in `about/images/` are re-captured from the release build with
      the final art (Playwright, headless, `--mute-audio`, 1280x800, WebP under 150 KB each), and
      their alt text still describes what they show.

## 2. Content and docs

- [ ] The landing page (`about/index.html`) describes only what has shipped, and its note that the
      art is still placeholder is removed once the final art is in.
- [ ] `README.md` controls table matches `src/input/keymap.ts`, and so does the landing page's.
- [ ] `public/sitemap.xml`: every page listed, `lastmod` set to the release date.
- [ ] `src/brand/site.ts`, `index.html` and `about/index.html` agree on the name, description and
      URLs (`pnpm test` covers `index.html`).

## 3. Version and changelog

- [ ] Leave `version` in `package.json` and the `## [Unreleased]` heading in `CHANGELOG.md` alone:
      the Release workflow sets the version (Semantic Versioning, from the Conventional Commits
      since the last tag) and puts the release's heading and notes under `[Unreleased]`, so the
      entries written there become the release's. The footer shows this version.
- [ ] Read every `[Unreleased]` entry in `CHANGELOG.md` as a player would: plain words, no internal
      names.
- [ ] Open a pull request titled `release: vX.Y.Z` and let CI pass: lint, typecheck, unit and
      golden-seed tests, build, Playwright e2e, the 30-minute soak test and the benchmarks.
- [ ] Check the PR preview (`/pr-preview/pr-N/` and `/pr-preview/pr-N/about/`): the game loads,
      the landing page's links, images and footer "About" link all work under the preview path.

## 4. Quality checks

Run against the PR preview, then again against production after the deploy (section 6).

### Accessibility (WCAG 2.2 AA)

- [ ] `pnpm e2e` passes, including the axe-core checks in `e2e/footer.spec.ts` and
      `e2e/about.spec.ts` (light and dark colour schemes).
- [ ] Manual pass: keyboard only (every control reachable, visible focus, no traps), a screen
      reader on the game and the landing page, 200% and 400% zoom, `prefers-reduced-motion`,
      and the landing page at 320 px wide with no horizontal scroll.

### Lighthouse

Run Lighthouse (Chrome DevTools or `npx lighthouse <url> --view`) in a clean profile, mobile and
desktop, on `/` and `/about/`:

- [ ] Accessibility 100 on both pages.
- [ ] Best practices and SEO at least 95 on both pages.
- [ ] Performance at least 90 on `/about/` (mobile). For the game, the PRD's load budget below
      matters more than the score.

### Performance budgets (PRD §6.4)

- [ ] First playable screen in under 3 s on broadband, with under 5 MB transferred (1x sprites).
      Measure with DevTools, cache disabled, "Fast 4G" throttling as a sanity check.
- [ ] Total asset budget about 50 MB, with 2x sprites streaming in after first play.
- [ ] 60 FPS on a mid-range laptop at 128x128; 256x256 playable at 30+ FPS.
- [ ] Sim tick under 8 ms average for 128x128 at 1x; staggered heavy layers under 16 ms worst
      case (`pnpm bench`, compared with the previous release).
- [ ] A large city's compressed save is under 2 MB.
- [ ] The soak test runs clean: no crash, drift or broken invariant (PRD §12).
- [ ] Landing page: each screenshot under 150 KB, no JavaScript, no layout shift (images carry
      `width` and `height`).

## 5. Tag and GitHub release

- [ ] Merge the release pull request into `main`. The Release workflow plans the release with
      semantic-release (in a job with no write token), then commits the version and changelog to
      `main` as `chore(release): X.Y.Z [skip ci]`, tags it `vX.Y.Z` and creates the GitHub release
      with the generated notes.
- [ ] Check the Release run succeeded and the release is on the
      [releases page](https://github.com/adrianeyre/city-builder/releases); add links to the live
      game and the landing page to its notes.

## 6. Deploy check

The `Deploy to GitHub Pages` job in CI publishes `main` to the `gh-pages` branch, and the Pages
workflow then publishes that branch to GitHub Pages.

- [ ] The deploy job for the merge commit, and the Pages run after it, succeeded.
- [ ] https://city-builder.adrianeyre.co.uk/ loads the new version (the footer shows it) with no
      console errors, and a new city can be built, saved, reloaded and run at 4x.
- [ ] https://city-builder.adrianeyre.co.uk/about/ loads, its "Play now" link opens the game,
      and its screenshots load.
- [ ] `robots.txt` and `sitemap.xml` are served; the canonical URLs, Open Graph and Twitter cards
      preview correctly (paste the URLs into a link-preview checker) and the JSON-LD validates in
      the Schema.org validator.
- [ ] Existing saves from the previous release still load (the save format migrations ran).
- [ ] Re-run the Lighthouse and axe checks of section 4 against production.

## 7. Afterwards

- [ ] Submit the sitemap in Google Search Console if pages were added.
- [ ] Close the release milestone and move anything unfinished to the next one.
