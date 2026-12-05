// Screenshots in the running game (dev server on :5184) for checking the art in Explore.
//   node tools/attractions/shots.mjs <out.png> <kind> <x> <y> [action...]
// Loads the attractions test city (or KIND's own), enters Explore at tile (x, y) and runs actions:
//   beside:<kind>:<model>  stand beside a vehicle      look:<yaw>:<pitch>:<dist>  aim the camera
//   tp:<x>:<z>:<yaw>       teleport (world metres)     key:<Key>:<ms>             hold a key
//   press:<Key>            press a key                 wait:<ms>                  wait
//   keys:<K1>+<K2>:<ms>    hold keys together
//   shot:<file>            screenshot now
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const [out, cityFile, x, y, ...actions] = process.argv.slice(2);
const browser = await chromium.launch({
  args: ['--ignore-gpu-blocklist', '--enable-gpu', '--use-angle=metal'],
});
const page = await browser.newPage({
  viewport: { width: 1400, height: 900 },
  deviceScaleFactor: 1,
});
page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.error('CONSOLE', m.text());
});
await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
// The dev server may re-optimise its dependencies on the first visit: try again then.
for (let k = 0; ; k++) {
  await page.goto(process.env.URL ?? 'http://localhost:5184/?seed=11&size=64');
  const ok = await page
    .waitForFunction(() => window.__cityBuilder?.ready === true, undefined, { timeout: 45000 })
    .then(() => true)
    .catch(() => false);
  if (ok) break;
  if (k > 3) throw new Error('the game did not start');
}
await page.keyboard.press('Control+s');
await page.getByTestId('import-file').setInputFiles({
  name: 'city.citybuilder',
  mimeType: 'application/octet-stream',
  buffer: readFileSync(cityFile),
});
await page.getByTestId('import-confirm').click();
await page.waitForTimeout(3000);
await page.keyboard.press('Escape');
await page.evaluate(([tx, ty]) => window.__cityBuilder.exploreAt(tx, ty), [Number(x), Number(y)]);
await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
  timeout: 240000,
});
await page.waitForTimeout(4000);
for (const a of actions) {
  const [cmd, ...p] = a.split(':');
  if (cmd === 'beside')
    console.log(
      'beside',
      await page.evaluate(([k, m]) => window.__cityBuilder.exploreStandBeside(k, m), p),
    );
  else if (cmd === 'look')
    await page.evaluate((q) => window.__cityBuilder.exploreLook(+q[0], +q[1], +q[2]), p);
  else if (cmd === 'tp')
    await page.evaluate(
      (q) => window.__cityBuilder.exploreTeleport(+q[0] / 13 - 0.5, +q[1] / 13 - 0.5, +q[2], -0.2),
      p,
    );
  else if (cmd === 'key') {
    await page.keyboard.down(p[0]);
    await page.waitForTimeout(+p[1]);
    await page.keyboard.up(p[0]);
  } else if (cmd === 'keys') {
    // Several keys held together: keys:KeyW+KeyA:<ms>
    const ks = p[0].split('+');
    for (const k of ks) await page.keyboard.down(k);
    await page.waitForTimeout(+p[1]);
    for (const k of ks) await page.keyboard.up(k);
  } else if (cmd === 'press') await page.keyboard.press(p[0]);
  else if (cmd === 'wait') await page.waitForTimeout(+p[0]);
  else if (cmd === 'shot') await page.screenshot({ path: p[0] });
  else if (cmd === 'eval') console.log(await page.evaluate(p.join(':')));
}
await page.screenshot({ path: out });
await browser.close();
