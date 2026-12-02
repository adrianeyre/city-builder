---
status: accepted
---

# Sprite atlases ship as KTX2 / Basis Universal GPU-compressed textures

High-resolution (2x) atlases for a 256x256 city would use too much GPU memory on a mid-range laptop if stored as PNG or WebP, because those formats are decompressed to full RGBA in GPU memory. Atlases therefore ship as KTX2 files with Basis Universal compression (UASTC for buildings, where quality matters most), which stay compressed on the GPU. WebP is the fallback where KTX2 transcoding is unavailable.

## Considered Options

- **PNG or WebP only.** Simplest pipeline and smallest tooling, but GPU memory grows about four times, risking stutter or context loss on big cities.
- **KTX2 / Basis with WebP fallback (chosen).** It needs a transcoder (WASM) in the bundle and an encode step in the atlas build.

## Consequences

- The atlas build step (`scripts/build-atlas.ts`) encodes each atlas page to both KTX2 and WebP, at 1x and 2x. KTX2 holds UASTC with Zstandard supercompression, encoded by the `ktx2-encoder` npm package (MIT; a WASM build of the Apache-2.0 Basis Universal encoder), so CI needs no system install. `ATLAS_KTX2=off` skips the encode.
- The WASM encoder takes at most 12 megapixels per image, so pages are at most 4096x3072 and the 2x atlas is split across several pages (Pixi multi-pack spritesheets). Pages are sized to their content in 4x4 blocks, not powers of two.
- Both images of a page share one spritesheet JSON that names the WebP; the runtime loads the `.ktx2` of the same name instead when the renderer can transcode Basis to a GPU-compressed format (BC7, ASTC, ETC2 or BC3), and falls back to WebP if KTX2 fails to load (`src/render/atlas.ts`).
- The KTX2 pages are encoded with premultiplied alpha and marked so at load time, because Pixi uploads compressed textures as they are and would otherwise treat them as straight alpha.
- The site serves Pixi's KTX2 transcoder (`libktx.js` and `libktx.wasm`, about 0.9 MB) itself, copied from `pixi.js` by the atlas build, never from a CDN. It counts towards the first-load budget where KTX2 is used ([performance budget](../performance-budget.md)).
- The WebP pages are near-lossless (quality 60), not lossless: with the final rendered art a lossless 1x page was 6 MB, over the first-load budget on its own, and near-lossless changes pixel values by a step or two at most.
- Compression artefacts must be checked as part of the art review. If UASTC is not good enough for a sprite set, that set can ship as WebP on its own.
