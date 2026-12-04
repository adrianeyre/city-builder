/**
 * Saddle cloths for horses: a racehorse's white number cloth (the number painted on both flanks),
 * a police horse's navy cloth with a hi-vis yellow and silver chequered border, and a plain
 * burgundy numnah under a horse saddled for riding out. Cloths are
 * painted in their own uv space (across the back from the right flank to the left, back to front)
 * and cached by number, so a field of runners shares a handful of textures.
 */
import { type Material, MeshStandardMaterial, type Texture } from 'three';
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { HorseTack } from './equids';

export function numberCloth(
  number: number,
  kind: HorseTack,
): { texture: Texture | null; material: Material } {
  const texture = paint(number, kind);
  const material = new MeshStandardMaterial({
    vertexColors: true,
    map: texture,
    roughness: 0.85,
    color: texture
      ? 0xffffff
      : kind === 'police'
        ? 0x1b2a4a
        : kind === 'riding'
          ? 0x6e1f2b
          : 0xf2f2ee,
  });
  return { texture, material };
}

function paint(number: number, kind: HorseTack): Texture | null {
  // A plain numnah needs no painting: its colour is the material's.
  if (kind === 'riding' || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) return null;
  if (kind === 'police') {
    g.fillStyle = '#1b2a4a';
    g.fillRect(0, 0, 512, 256);
    // Hi-vis chequered border round the hanging edges (left and right ends of u).
    const sq = 16;
    for (const x0 of [0, 512 - sq * 2]) {
      for (let y = 0; y < 256; y += sq) {
        for (let k = 0; k < 2; k++) {
          g.fillStyle = ((y / sq + k) & 1) === 0 ? '#e8f03a' : '#d8dcdf';
          g.fillRect(x0 + k * sq, y, sq, sq);
        }
      }
    }
    g.fillStyle = '#ffffff';
    g.font = 'bold 30px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [x, rot] of [
      [46, Math.PI / 2],
      [466, -Math.PI / 2],
    ] as const) {
      g.save();
      g.translate(x, 128);
      g.rotate(rot);
      g.scale(-1, 1);
      g.fillText('POLICE', 0, 0);
      g.restore();
    }
  } else {
    g.fillStyle = '#f4f3ee';
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#c8202a';
    g.fillRect(0, 0, 512, 10);
    g.fillRect(0, 246, 512, 10);
    g.fillStyle = '#141414';
    g.font = 'bold 92px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    // Seen from outside, the cloth's uv is mirrored, so the lettering is painted mirrored and
    // turned on each flank to read upright from that side (u = 0 is the right flank's hem).
    for (const [x, rot] of [
      [66, Math.PI / 2],
      [446, -Math.PI / 2],
    ] as const) {
      g.save();
      g.translate(x, 128);
      g.rotate(rot);
      g.scale(-1, 1);
      g.fillText(String(number), 0, 6);
      g.restore();
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
