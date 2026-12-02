/**
 * Shelf packing for the texture atlas: tall sprites first, rows filled left to right, spilling onto
 * a new page when a page is full.
 */

export interface PackInput {
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

export interface Placement extends PackInput {
  readonly x: number;
  readonly y: number;
}

export interface PackResult {
  readonly width: number;
  readonly height: number;
  readonly placements: readonly Placement[];
}

export interface PageLimits {
  /** Widest a page may be, in pixels. */
  readonly maxWidth: number;
  /** Tallest a page may be, in pixels. */
  readonly maxHeight: number;
  /** Empty pixels around every sprite, so filtering never bleeds a neighbour in. */
  readonly padding: number;
}

/** Page sides are rounded up to whole 4x4 blocks, which every GPU-compressed format needs. */
const BLOCK = 4;

const roundToBlock = (n: number): number => Math.ceil(Math.max(1, n) / BLOCK) * BLOCK;

/**
 * Packs sprites onto as few pages as the limits allow. Each page is only as big as its content
 * (rounded up to 4 px), not a power of two: WebGL2 samples any size, and the unused rows would
 * otherwise cost GPU memory.
 */
export function packPages(items: readonly PackInput[], limits: PageLimits): PackResult[] {
  const { maxWidth, maxHeight, padding } = limits;
  const sorted = [...items].sort(
    (a, b) => b.height - a.height || b.width - a.width || a.name.localeCompare(b.name),
  );
  const pages: PackResult[] = [];
  let placements: Placement[] = [];
  let x = padding;
  let y = padding;
  let shelfHeight = 0;
  let usedWidth = 0;
  const closePage = (): void => {
    if (placements.length === 0) return;
    pages.push({
      width: roundToBlock(usedWidth),
      height: roundToBlock(y + shelfHeight + padding),
      placements: placements.sort((a, b) => a.name.localeCompare(b.name)),
    });
    placements = [];
    x = padding;
    y = padding;
    shelfHeight = 0;
    usedWidth = 0;
  };
  for (const item of sorted) {
    if (item.width + padding * 2 > maxWidth) {
      throw new Error(
        `Sprite ${item.name} (${item.width}px) is wider than the atlas (${maxWidth}px)`,
      );
    }
    if (item.height + padding * 2 > maxHeight) {
      throw new Error(
        `Sprite ${item.name} (${item.height}px) is taller than the atlas (${maxHeight}px)`,
      );
    }
    if (x + item.width + padding > maxWidth) {
      x = padding;
      y += shelfHeight + padding;
      shelfHeight = 0;
    }
    if (y + item.height + padding > maxHeight) closePage();
    placements.push({ ...item, x, y });
    x += item.width + padding;
    usedWidth = Math.max(usedWidth, x);
    shelfHeight = Math.max(shelfHeight, item.height);
  }
  closePage();
  return pages;
}
