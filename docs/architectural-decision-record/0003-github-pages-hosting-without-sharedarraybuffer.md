---
status: accepted
---

# Host on GitHub Pages and do not use SharedArrayBuffer

The game is a static site hosted on GitHub Pages. GitHub Pages cannot send the cross-origin isolation headers (COOP/COEP) that `SharedArrayBuffer` needs, so the simulation worker and the main thread talk only by message passing: commands go into the worker, and compact diffs (transferable `ArrayBuffer`s) come back. There is a single code path and no SharedArrayBuffer fast path.

## Considered Options

- **S3 + CloudFront with isolation headers.** This would allow `SharedArrayBuffer` for zero-copy state sharing, but it adds infrastructure and cost, and we would still need a fallback path for when isolation is unavailable.
- **GitHub Pages, keeping `SharedArrayBuffer` as an optional path.** This means two code paths, and the fast one would never run in production.
- **GitHub Pages, message passing only (chosen).**

## Consequences

- The site is served from the custom domain `https://city-builder.adrianeyre.co.uk` (DNS `CNAME` record pointing to `adrianeyre.github.io`, with HTTPS enforced). Production is therefore served from `/`, not `/<repo>/`, and renaming the repository does not change the URL.
- A `CNAME` file lives in `public/` so that every deploy to `gh-pages` keeps the custom domain.
- PR preview builds are deployed to subfolders (`/pr-preview/pr-N/`) of the `gh-pages` branch and removed when the PR closes. Pages therefore deploys from the `gh-pages` branch, and Vite's `base` is `/` for production and `/pr-preview/pr-N/` for previews.
- If performance targets cannot be met with diff messaging, revisit this decision (for example with a service-worker shim for isolation headers, or a different host).
