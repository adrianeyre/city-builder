/**
 * Worker thread for `scripts/build-atlas.ts`: encodes one composed atlas page (straight-alpha RGBA)
 * as near-lossless WebP and, unless turned off, KTX2, and writes both next to each other. Encoding
 * is nearly all of the atlas build's time and each page is independent, so the build runs one of
 * these per CPU core.
 */
import { writeFileSync } from 'node:fs';
import { parentPort } from 'node:worker_threads';
import { encodeToKTX2 } from 'ktx2-encoder';
import sharp from 'sharp';
import { premultiply } from './atlas.ts';

export interface EncodeJob {
  readonly id: number;
  /** Output path without the extension. */
  readonly path: string;
  readonly rgba: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly ktx2: boolean;
}

export interface EncodeResult {
  readonly id: number;
  readonly webpBytes: number;
  readonly ktx2Bytes: number | null;
  readonly error?: string;
}

async function encodeKtx2(rgba: Uint8Array, width: number, height: number): Promise<Uint8Array> {
  const premultiplied = premultiply(rgba);
  return encodeToKTX2(premultiplied, {
    isUASTC: true,
    needSupercompression: true,
    uastcLDRQualityLevel: 1,
    isPerceptual: true,
    // Sampled as plain RGBA, like the WebP pages, so the sRGB transfer flag stays off.
    isSetKTX2SRGBTransferFunc: false,
    generateMipmap: false,
    isKTX2File: true,
    imageDecoder: () => Promise.resolve({ width, height, data: premultiplied }),
  });
}

async function encode(job: EncodeJob): Promise<EncodeResult> {
  const raw = { raw: { width: job.width, height: job.height, channels: 4 as const } };
  // Near-lossless WebP: rendered art does not compress losslessly the way flat placeholder shapes
  // did (the 1x page was 6 MB, over the first-load budget); quality 60 near-lossless only nudges
  // pixel values by a step or two, which is invisible, and halves the size.
  const webp = await sharp(job.rgba, raw)
    .webp({ nearLossless: true, quality: 60, effort: 6 })
    .toBuffer();
  writeFileSync(`${job.path}.webp`, webp);
  let ktx2Bytes: number | null = null;
  if (job.ktx2) {
    // Premultiplies in place, so it runs after the WebP has been encoded from the straight alpha.
    const ktx2 = await encodeKtx2(job.rgba, job.width, job.height);
    writeFileSync(`${job.path}.ktx2`, ktx2);
    ktx2Bytes = ktx2.length;
  }
  return { id: job.id, webpBytes: webp.length, ktx2Bytes };
}

parentPort?.on('message', (job: EncodeJob) => {
  encode(job).then(
    (result) => parentPort!.postMessage(result),
    (error: unknown) =>
      parentPort!.postMessage({
        id: job.id,
        webpBytes: 0,
        ktx2Bytes: null,
        error: error instanceof Error ? (error.stack ?? error.message) : String(error),
      } satisfies EncodeResult),
  );
});
