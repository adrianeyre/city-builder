/**
 * The 3D tool icons: square renders of each tool's model (or a small scene for tools without one,
 * such as a road with a car on it, or a Bridge type spanning water), made in the private
 * `city-builder-art` repo with the same camera and light as the map's sprites and exported to
 * `assets/icons/<name>@1x.webp` (64 px) and `@2x.webp` (128 px). Vite fingerprints and serves
 * them; they are never packed into the map's atlas.
 *
 * Icon names are tool ids (`fireStation`), `bridge-<kebab id>` for Bridge types and `underground`
 * for the underground view.
 */
import { bridgeSpriteName } from '../render/frames';
import type { BridgeId } from '../data/transport';

const ONE_X = import.meta.glob<string>('../../assets/icons/*@1x.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});
const TWO_X = import.meta.glob<string>('../../assets/icons/*@2x.webp', {
  eager: true,
  query: '?url&no-inline',
  import: 'default',
});

export interface IconImage {
  readonly src: string;
  readonly srcset: string;
}

function byName(files: Record<string, string>, suffix: string): Map<string, string> {
  return new Map(
    Object.entries(files).map(([path, url]) => [
      path.slice(path.lastIndexOf('/') + 1, -suffix.length),
      url,
    ]),
  );
}

const SMALL = byName(ONE_X, '@1x.webp');
const LARGE = byName(TWO_X, '@2x.webp');

/** The rendered icon called `name`, or null when there is none (the caller shows its emoji). */
export function iconImage(name: string): IconImage | null {
  const src = SMALL.get(name);
  if (!src) return null;
  const large = LARGE.get(name);
  return { src, srcset: large ? `${src} 1x, ${large} 2x` : src };
}

/** The icon name of a Bridge type. */
export function bridgeIconName(id: BridgeId): string {
  return `bridge-${bridgeSpriteName(id)}`;
}

/** Every icon name there is a render for, for the tests. */
export function iconNames(): string[] {
  return [...SMALL.keys()].sort();
}
