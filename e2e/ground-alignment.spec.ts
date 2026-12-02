import { expect, test } from '@playwright/test';
import sharp from 'sharp';
import { CI_SLOWDOWN } from './tools';

// These tests play as a returning player: the first-city guide was already finished.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

/**
 * The ground must be drawn where picking, the hover highlight and the objects layer think it is.
 * Pooled ground sprites once lost their atlas anchor, which drew every ground tile half a tile
 * right and a tile down: clicks landed on a different tile than the one under the cursor.
 */
test('ground tiles are drawn under their own centre', async ({ page }) => {
  await page.goto('./?seed=12345&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  // Moving the pointer out of the way must not edge-scroll the map while the pixel is sampled.
  await page.getByTestId('edge-scroll').uncheck();

  // A shoreline water tile whose back-left neighbours are land (where the misaligned sprite used
  // to come from) and with no trees in front that could cover its centre.
  const target = await page.evaluate(() => {
    const hooks = window.__cityBuilder!;
    const { width, height } = hooks.mapSize;
    const WATER = 1;
    const TREES = 2;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const land = (x: number, y: number): boolean => hooks.terrainAt(x, y) !== WATER;
    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        if (hooks.terrainAt(x, y) !== WATER) continue;
        if (!(land(x - 1, y) && land(x - 2, y) && land(x - 1, y - 1) && land(x - 2, y - 1)))
          continue;
        if (
          [
            hooks.terrainAt(x + 1, y),
            hooks.terrainAt(x, y + 1),
            hooks.terrainAt(x + 1, y + 1),
          ].includes(TREES)
        )
          continue;
        const p = hooks.tileToViewport(x, y);
        // The map itself must be on top there, not a HUD panel.
        const onMap = document.elementFromPoint(p.px, p.py)?.tagName === 'CANVAS';
        if (onMap && p.px > 220 && p.px < vw - 60 && p.py > 120 && p.py < vh - 120) return p;
      }
    }
    throw new Error('No visible shoreline water tile found');
  });

  // Keep the pointer (and its hover highlight) away from the sampled pixel.
  await page.mouse.move(5, 5);
  await page.waitForTimeout(300);
  const png = await page.screenshot({
    clip: { x: Math.round(target.px) - 1, y: Math.round(target.py) - 1, width: 3, height: 3 },
  });
  const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
  const centre = (info.width + 1) * info.channels; // middle pixel of the 3x3 clip
  const [r, g, b] = [data[centre]!, data[centre + 1]!, data[centre + 2]!];
  // Water is blue; misplaced grass would be green.
  expect(b, `pixel rgb(${r}, ${g}, ${b})`).toBeGreaterThan(g);
  expect(b, `pixel rgb(${r}, ${g}, ${b})`).toBeGreaterThan(r);
});
