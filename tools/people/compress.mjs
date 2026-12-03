// node compress.mjs <in dir> <out dir>: every GLB in <in dir>, quantized and compressed with
// EXT_meshopt_compression (as `gltf-transform meshopt` does), into <out dir>. The runtime reads
// every vertex through its node's matrix, so quantized positions come out where they were made.
// Needs @gltf-transform/core, /extensions, /functions and meshoptimizer (see README.md).
import { readdirSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize, reorder } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

const [src, dst] = process.argv.slice(2);
mkdirSync(dst, { recursive: true });
await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
const files = readdirSync(src).filter((f) => f.endsWith('.glb'));
let n = 0;
for (const f of files) {
  const doc = await io.read(join(src, f));
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizeGeneric: 12 }),
  );
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(join(dst, f), doc);
  n++;
}
console.log(`compressed ${n} files`);
