import { expect, test, type Page } from '@playwright/test';
import {
  CAMERA,
  LIGHTS,
  ROUNDABOUT,
  ROW,
  T_ROUNDABOUT,
  trafficCity,
  VAN,
} from './fixtures/trafficCity';
import { CI_SLOWDOWN } from './tools';

/**
 * Traffic lights, roundabouts, speed cameras and camera vans (ADR-0017): they load from a save,
 * show on the map, and in Explore the lights' lamps and the cameras' flashes are found in their
 * models. Screenshots go to the test output for review.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function openCity(page: Page, traffic?: number): Promise<void> {
  await page.goto('./?seed=11&size=64');
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('Control+s');
  await page.getByTestId('import-file').setInputFiles({
    name: 'traffic.citybuilder',
    mimeType: 'application/octet-stream',
    buffer: await trafficCity(traffic),
  });
  await page.getByTestId('import-confirm').click();
  await expect
    .poll(() =>
      page.evaluate(
        ([x, y]) => window.__cityBuilder!.layerAt('trafficControl', x!, y!),
        [LIGHTS.x, LIGHTS.y],
      ),
    )
    .toBe(1);
}

test('every control loads and shows on the map', async ({ page }, info) => {
  await openCity(page);
  const at = (p: { x: number; y: number }) =>
    page.evaluate(([x, y]) => window.__cityBuilder!.layerAt('trafficControl', x!, y!), [p.x, p.y]);
  expect(await at(T_ROUNDABOUT)).toBe(2);
  expect(await at(ROUNDABOUT)).toBe(2);
  expect(await at(CAMERA)).toBe(3);
  expect(await at(VAN)).toBe(4);
  const shoot = async (name: string, x: number, y: number) => {
    await page.evaluate(
      ([cx, cy]) => {
        window.__cityBuilder!.zoomTo(2);
        window.__cityBuilder!.centreOn(cx!, cy!);
      },
      [x, y],
    );
    await page.waitForTimeout(1200);
    await page.screenshot({ path: info.outputPath(`${name}.png`) });
  };
  await page.keyboard.press('Escape');
  // The first move only settles the view after the import.
  await shoot('map-start', LIGHTS.x, LIGHTS.y);
  await shoot('map-lights', LIGHTS.x, LIGHTS.y);
  // The lights change on their own clock: a few seconds on, another phase shows.
  await page.waitForTimeout(5000);
  await shoot('map-lights-later', LIGHTS.x, LIGHTS.y);
  await shoot('map-roundabout', ROUNDABOUT.x, ROUNDABOUT.y);
  await shoot('map-t-roundabout', T_ROUNDABOUT.x, T_ROUNDABOUT.y);
  await shoot('map-camera', CAMERA.x, ROW);
  await shoot('map-van', VAN.x, ROW);
});

test(
  'Explore finds the lamps and the cameras, and shows them',
  { tag: '@explore' },
  async ({ page }, info) => {
    test.setTimeout(180_000 * CI_SLOWDOWN);
    // Light traffic, so the controls are not hidden behind parked cars.
    await openCity(page, 30);
    await page.evaluate(([x, y]) => window.__cityBuilder!.exploreAt(x!, y!), [CAMERA.x - 3, ROW]);
    await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
      timeout: 120_000 * CI_SLOWDOWN,
    });
    const controls = await page.evaluate(() => window.__cityBuilder!.explore()!.controls);
    // Four approaches with three lamps each at the lights; a camera tile and a van tile.
    expect(controls.lamps).toBe(12);
    expect(controls.cameras).toBe(2);
    // Seen through the Explorer's eyes. The Explorer stands at (x + 0.5, y + 0.5) tiles for (x, y);
    // yaw 0 faces +y and pi / 2 faces +x; pitch < 0 looks down.
    await page.keyboard.press('v');
    // Just the scene in the pictures: no buttons, hints or footer over it.
    await page.addStyleTag({
      content: '[data-testid="explore-hud"], footer { visibility: hidden !important; }',
    });
    const corner = (t: { x: number; y: number }) => [t.x - 0.65, t.y + 0.65] as const;
    const shots: [string, number, number, number, number][] = [
      // name, tile x, tile y, yaw, pitch
      ['explore-camera', CAMERA.x - 2.5, ROW - 0.5 + 2.4 / 13, Math.PI / 2 + 0.06, -0.06],
      ['explore-van', VAN.x - 1.55, ROW - 0.5 + 2.3 / 13, Math.PI / 2 + 0.1, -0.08],
      ['explore-lights', ...corner(LIGHTS), (3 * Math.PI) / 4, -0.16],
      ['explore-roundabout', ...corner(ROUNDABOUT), (3 * Math.PI) / 4, -0.32],
      [
        'explore-t-roundabout',
        T_ROUNDABOUT.x - 0.75,
        ROW - 0.5 + 2.4 / 13,
        Math.PI / 2 + 0.12,
        -0.2,
      ],
    ];
    for (const [name, x, y, yaw, pitch] of shots) {
      await page.evaluate(
        ([tx, ty, a, p]) => window.__cityBuilder!.exploreTeleport(tx!, ty!, a!, p!),
        [x, y, yaw, pitch],
      );
      await page.waitForTimeout(2500);
      await page.screenshot({ path: info.outputPath(`${name}.png`) });
    }
  },
);
