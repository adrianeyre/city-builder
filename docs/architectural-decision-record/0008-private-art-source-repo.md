---
status: accepted
---

# Source art lives in a private repo; the public repo holds only exported sprites

`.blend` files, 4x master renders and bought model packs live in a separate private repository (`city-builder-art`, using Git LFS). The public `city-builder` repository contains only the exported 1x/2x sprites and the atlas-packing build step. We do this because some commercial model licences forbid sharing source models (which an open-source repo would do), and because large binary sources would slow clones and use up LFS bandwidth on every CI run.

## Considered Options

- **Everything in the public repo with Git LFS.** It breaks restrictive model licences and uses up LFS quota in CI.
- **Private art repo (chosen).** The art repo also holds the Blender template scene and render script, so a full re-render is reproducible.

## Consequences

- Contributors to the public repo can change sprites only by exporting from the art repo (or by contributing CC0 replacements).
- `docs/ASSETS.md` in the public repo still lists the source and licence of every shipped sprite.
