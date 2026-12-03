// Screenshots of the people in the running game for the docs (dev server on :5184):
//   node tools/people/doc-shots.mjs <kind> <out.png> [x y yaw]
// kinds: street (the Explorer walking, third person), panel (the Explorer panel on its In hand
// tab), face (the panel's Face tab, narrow window), people (pedestrians round the Explorer).
// LOOK='<json>' sets the Explorer's saved look first. The city is the reference town.
import { chromium } from '@playwright/test';

const [kind, out, x, y, yaw] = process.argv.slice(2);
const sizes = {
  street: [1600, 847],
  panel: [1280, 747],
  face: [690, 800],
  people: [1600, 615],
};
const [width, height] = sizes[kind];
const browser = await chromium.launch({
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal'],
});
// The site's footer sits under the game: the window is taller and the shot clipped above it.
const FOOTER = 55;
const page = await browser.newPage({
  viewport: { width, height: height + FOOTER },
  deviceScaleFactor: 1,
});
const clip = { x: 0, y: 0, width, height };
page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
if (process.env.LOOK)
  await page.addInitScript(
    (look) => localStorage.setItem('city-builder:explorer', look),
    process.env.LOOK,
  );
// The reference town (`src/render/debug/referenceCity.ts`): streets, shops and people.
await page.goto('http://localhost:5184/?scene=reference');
await page.getByTestId('reference-ready').waitFor({ state: 'attached', timeout: 180000 });
// In summer (the season button goes round the four).
for (let k = 0; k < 4 && (await page.getByTestId('season').count()) > 0; k++) {
  const label = await page.getByTestId('season').getAttribute('aria-label');
  if (label?.startsWith(`Season: ${process.env.SEASON ?? 'Summer'}`)) break;
  await page.getByTestId('season').click();
  await page.waitForTimeout(300);
}
if (process.env.SCAN) {
  // Road tiles with the most buildings round them, for picking a street.
  const best = await page.evaluate(() => {
    const cb = window.__cityBuilder;
    const { width, height } = cb.mapSize;
    const out = [];
    for (let ty = 3; ty < height - 3; ty++)
      for (let tx = 3; tx < width - 3; tx++) {
        if (!cb.layerAt('road', tx, ty)) continue;
        let n = 0;
        for (let dy = -3; dy <= 3; dy++)
          for (let dx = -3; dx <= 3; dx++) if (cb.buildingAt(tx + dx, ty + dy)) n++;
        const alongX = cb.layerAt('road', tx - 1, ty) && cb.layerAt('road', tx + 1, ty);
        const alongY = cb.layerAt('road', tx, ty - 1) && cb.layerAt('road', tx, ty + 1);
        out.push([n, tx, ty, alongX ? 'x' : '', alongY ? 'y' : '']);
      }
    return out.sort((a, b) => b[0] - a[0]).slice(0, 25);
  });
  console.log(JSON.stringify(best));
  await browser.close();
  process.exit(0);
}
await page.evaluate(([tx, ty]) => window.__cityBuilder.exploreAt(tx, ty), [Number(x), Number(y)]);
await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
  timeout: 120000,
});
if (yaw !== undefined) {
  await page.evaluate(
    ([tx, ty, a]) => window.__cityBuilder.exploreTeleport(tx, ty, a, 0),
    [Number(x), Number(y), Number(yaw)],
  );
}
await page.waitForTimeout(5000);
if (kind === 'street' || kind === 'people') {
  // Walk forwards, so the Explorer is mid-stride (the pedestrians' picture without the buttons).
  if (kind === 'people')
    await page.addStyleTag({
      content: '[data-testid="explore-hud"] { display: none !important; }',
    });
  await page.mouse.move(width / 2, height / 2);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(Number(process.env.WALK ?? 1400));
  await page.screenshot({ path: out, clip });
  await page.keyboard.up('KeyW');
} else {
  await page.getByTestId('explore-dress').click();
  await page.waitForTimeout(1500);
  await page.getByTestId(kind === 'face' ? 'sheet-tab-face' : 'sheet-tab-held').click();
  await page.waitForTimeout(Number(process.env.WAIT ?? 4000));
  await page.screenshot({ path: out, clip });
}
await browser.close();
