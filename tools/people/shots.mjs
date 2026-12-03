// Screenshots of people in the running game (dev server on :5184), for checking the art:
//   node tools/people/shots.mjs preview <figure> <out.png>   the Explorer panel's 3D preview
//   node tools/people/shots.mjs explore <out.png> [x y]      Explore from a tile, third person
// LOOK='{"figure":"sam","slots":{"top":{"style":"parka"}}}' sets the Explorer's saved look first;
// SEQ=n takes n preview shots as it turns.
import { chromium } from '@playwright/test';

const [mode, ...args] = process.argv.slice(2);
const browser = await chromium.launch({
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: 1400, height: 900 },
  deviceScaleFactor: 1,
});
page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warning') console.error('CONSOLE', m.text());
});
if (process.env.LOOK)
  await page.addInitScript(
    (look) => localStorage.setItem('city-builder:explorer', look),
    process.env.LOOK,
  );
await page.goto('http://localhost:5184/?seed=1665&size=64');
await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
  timeout: 60000,
});
if (mode === 'preview') {
  const [figure, out, extra] = args;
  await page.getByTestId('explorer-panel-open').click();
  const panel = page.getByTestId('explorer-panel');
  await panel.locator(`input[name="explorer-figure"][value="${figure}"]`).check();
  await page.waitForTimeout(4000);
  if (extra === 'face') {
    await page.getByTestId('sheet-tab-face').click();
    await page.waitForTimeout(3000);
  }
  const preview = page.getByTestId('explorer-preview');
  // SEQ=n: n shots a second and a half apart as the preview turns (out_0.png, out_1.png, ...).
  const seq = Number(process.env.SEQ ?? 0);
  if (seq > 0)
    for (let k = 0; k < seq; k++) {
      await preview.screenshot({ path: out.replace(/\.png$/, `_${k}.png`) });
      await page.waitForTimeout(1500);
    }
  else await preview.screenshot({ path: out });
} else if (mode === 'explore') {
  const [out, x, y] = args;
  await page.evaluate(
    ([tx, ty]) => window.__cityBuilder.enterExplore?.(tx, ty),
    [Number(x ?? 30), Number(y ?? 30)],
  );
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 120000,
  });
  await page.waitForTimeout(6000);
  await page.screenshot({ path: out });
}
await browser.close();
