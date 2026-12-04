import { AxeBuilder } from './axe';
import { expect, test, type Page } from '@playwright/test';
import { CI_SLOWDOWN, pickTool } from './tools';

/**
 * Explore (ADR-0014, #104): the Explorer pin, entering and leaving without changing the city, no
 * GPU leak across visits, a screenshot of a seeded city in 3D, walking a set route, getting into a
 * parked car, and the Explorer panel.
 */

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('city-builder:tutorial-done', '1'));
});

async function open(page: Page, url = './?seed=1665&size=64'): Promise<void> {
  await page.goto(url);
  await page.waitForFunction(() => window.__cityBuilder?.ready === true, undefined, {
    timeout: 30_000 * CI_SLOWDOWN,
  });
}

async function waitForExplore(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__cityBuilder?.explore()?.ready === true, undefined, {
    timeout: 90_000 * CI_SLOWDOWN,
  });
}

const debug = (page: Page) => page.evaluate(() => window.__cityBuilder!.explore());

test('the Explorer pin is dragged onto the map with a tile highlight, and back out cancels', async ({
  page,
}) => {
  await open(page);
  await page.getByTestId('edge-scroll').uncheck();
  const pin = page.getByTestId('explorer-pin');
  await expect(pin).toBeVisible();
  const box = (await pin.boundingBox())!;
  await page.evaluate(() => window.__cityBuilder!.centreOn(30, 30));
  const target = await page.evaluate(() => window.__cityBuilder!.tileToViewport(30, 30));
  const canvas = (await page.getByTestId('world-canvas').boundingBox())!;

  // Drag the pin over the map: the tile under it is highlighted.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.px, target.py, { steps: 8 });
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.state.pin?.tile ?? null))
    .toEqual({ x: 30, y: 30 });
  // The tile under it is highlighted, as the map highlights the tile under the cursor.
  expect(await page.evaluate(() => window.__cityBuilder!.state.hovered)).toEqual({ x: 30, y: 30 });
  // Off the map (beyond its top corner) and let go: nothing happens.
  await page.evaluate(() => window.__cityBuilder!.centreOn(0, 0));
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + 90, { steps: 6 });
  await expect
    .poll(() =>
      page.evaluate(() => {
        const pin = window.__cityBuilder!.state.pin;
        return pin ? pin.tile : 'no pin';
      }),
    )
    .toBeNull();
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.explore)).toBeNull();
  expect(await page.evaluate(() => window.__cityBuilder!.state.pin)).toBeNull();
});

test('entering pauses the sim and leaving restores its Speed; no Command is issued and the save is unchanged', async ({
  page,
}) => {
  await open(page);
  await page.getByTestId('edge-scroll').uncheck();
  await page.keyboard.press('1');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.speed)).toBe('1x');
  const pin = page.getByTestId('explorer-pin');
  const box = (await pin.boundingBox())!;
  await page.evaluate(() => window.__cityBuilder!.centreOn(34, 27));
  const target = await page.evaluate(() => window.__cityBuilder!.tileToViewport(34, 27));
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(target.px, target.py, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.speed)).toBe('paused');
  const before = await page.evaluate(() => ({
    tick: window.__cityBuilder!.state.tick,
    canUndo: window.__cityBuilder!.state.canUndo,
  }));
  const hashBefore = await page.evaluate(() => window.__cityBuilder!.saveHash());
  await waitForExplore(page);
  await expect(page.getByTestId('explore-hud')).toHaveAttribute('data-phase', 'running');
  // Walk about a little, then leave.
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1200);
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Escape');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.explore)).toBeNull();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.speed)).toBe('1x');
  // While exploring the city did not move on, and nothing was built or undone.
  await page.keyboard.press('0');
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.speed)).toBe('paused');
  const after = await page.evaluate(() => ({
    tick: window.__cityBuilder!.state.tick,
    canUndo: window.__cityBuilder!.state.canUndo,
  }));
  expect(after.canUndo).toBe(before.canUndo);
  // Ticks only passed after leaving, while back at 1x: compare the city itself, not the clock.
  expect(after.tick).toBeGreaterThanOrEqual(before.tick);
  if (after.tick === before.tick)
    expect(await page.evaluate(() => window.__cityBuilder!.saveHash())).toBe(hashBefore);
});

test('the save is byte for byte the same after a visit to Explore', async ({ page }) => {
  await open(page);
  await page.keyboard.press('0');
  const before = await page.evaluate(() => window.__cityBuilder!.saveHash());
  await page.evaluate(() => window.__cityBuilder!.exploreAt(34, 27));
  await waitForExplore(page);
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(800);
  await page.keyboard.up('KeyW');
  await page.getByTestId('explore-exit').click();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.explore)).toBeNull();
  expect(await page.evaluate(() => window.__cityBuilder!.state.speed)).toBe('paused');
  expect(await page.evaluate(() => window.__cityBuilder!.saveHash())).toBe(before);
});

test('keyboard: focus the pin, Enter, arrow keys move a tile cursor, Enter starts and Esc cancels', async ({
  page,
}) => {
  await open(page);
  const pin = page.getByTestId('explorer-pin');
  await pin.focus();
  await page.keyboard.press('Enter');
  const first = await page.evaluate(() => window.__cityBuilder!.state.pin);
  expect(first?.keyboard).toBe(true);
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  const moved = await page.evaluate(() => window.__cityBuilder!.state.pin!.tile!);
  expect(moved).toEqual({ x: first!.tile!.x + 2, y: first!.tile!.y + 1 });
  await expect(page.locator('#explorer-pin-status')).toContainText(`tile ${moved.x}, ${moved.y}`);
  // Esc cancels.
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__cityBuilder!.state.pin)).toBeNull();
  // Enter, Enter starts.
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect
    .poll(() => page.evaluate(() => window.__cityBuilder!.state.explore?.phase ?? null))
    .not.toBeNull();
  await waitForExplore(page);
  await page.getByTestId('explore-exit').click();
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.explore)).toBeNull();
});

test('the pin has an accessible name and passes axe checks', async ({ page }) => {
  await open(page);
  await expect(page.getByRole('button', { name: /Explorer pin/ })).toBeVisible();
  const results = await new AxeBuilder({ page })
    .include('[aria-label="Explore in 3D"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
});

test.describe('on a touch-only device', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 900, height: 700 } });
  test('the pin is shown, big enough to drag with a finger (#117)', async ({ page }) => {
    await open(page);
    const pin = page.getByTestId('explorer-pin');
    await expect(pin).toBeVisible();
    const box = (await pin.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
  });
});

test('leaving Explore frees every GPU resource, visit after visit', async ({ page }) => {
  test.setTimeout(240_000 * CI_SLOWDOWN);
  await open(page);
  for (let visit = 1; visit <= 3; visit++) {
    await page.evaluate(() => window.__cityBuilder!.exploreAt(30, 30));
    await waitForExplore(page);
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.explore)).toBeNull();
    const exits = await page.evaluate(() => window.__cityBuilder!.exploreExits());
    expect(exits.visits).toBe(visit);
    expect(exits.memory, JSON.stringify(exits)).toEqual({ geometries: 0, textures: 0, buffers: 0 });
  }
  // No 3D canvases are left behind.
  await expect(page.getByTestId('explore-canvas')).toHaveCount(0);
});

test('a seeded city in Explore', async ({ page }) => {
  test.setTimeout(180_000 * CI_SLOWDOWN);
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, './?scene=reference');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="reference-ready"]'),
    undefined,
    {
      timeout: 60_000 * CI_SLOWDOWN,
    },
  );
  await page.evaluate(() => window.__cityBuilder!.exploreAt(20, 20));
  await waitForExplore(page);
  // Let shadows, the sky and every model settle.
  await page.waitForTimeout(1500);
  const shot = await page
    .getByTestId('explore-canvas')
    .screenshot({ path: 'test-results/explore-city.png' });
  expect(shot.length).toBeGreaterThan(50_000);
  const d = await debug(page);
  expect(d!.missing).toEqual([]);
  expect(d!.instances.near).toBeGreaterThan(20);
});

test('walks a set route and ends on the expected tile', async ({ page }) => {
  test.setTimeout(180_000 * CI_SLOWDOWN);
  await open(page);
  // Seed 1665 has flat, open land round (34, 27).
  await page.evaluate(() => window.__cityBuilder!.exploreAt(34, 27));
  await waitForExplore(page);
  // Facing +x (east): W walks east, D steps to the right of that (south, +y).
  await page.evaluate(() => window.__cityBuilder!.exploreTeleport(34, 27, Math.PI / 2));
  const start = (await debug(page))!.tile;
  expect(start).toEqual({ x: 34, y: 27 });
  // Walk east until the next tile, then step right (south) until the tile below it. The test
  // machine draws in software at a few frames a second, so the route is followed by position.
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await debug(page))!.tile.x, { timeout: 60_000 * CI_SLOWDOWN })
    .toBe(35);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await expect
    .poll(async () => (await debug(page))!.tile.y, { timeout: 60_000 * CI_SLOWDOWN })
    .toBe(28);
  await page.keyboard.up('KeyD');
  const end = (await debug(page))!;
  expect(end.tile, JSON.stringify(end.position)).toEqual({ x: 35, y: 28 });
  await page.keyboard.press('KeyV');
  await expect(page.getByTestId('explore-camera')).toContainText('First person');
  await page.keyboard.press('Escape');
  // The map comes back centred where the Explorer ended up.
  await expect.poll(() => page.evaluate(() => window.__cityBuilder!.state.explore)).toBeNull();
});

test('the Explorer panel: choose a Figure and Outfit, kept after a reload, and accessible', async ({
  page,
}) => {
  // Every choice redraws the live 3D preview, which takes 5 to 10 seconds on CI's runners (they
  // draw in software); the twenty or so choices, the axe scan and the reload need more than the
  // default 90 seconds.
  test.setTimeout(120_000 * CI_SLOWDOWN);
  await open(page);
  await page.getByTestId('explorer-panel-open').click();
  const panel = page.getByTestId('explorer-panel');
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('explorer-preview')).toBeVisible({ timeout: 30_000 * CI_SLOWDOWN });
  const figures = panel.locator('input[name="explorer-figure"]');
  await expect(figures.first()).toBeVisible();
  const second = figures.nth(1);
  const chosen = await second.getAttribute('value');
  await second.check();
  // Skin and hair: a suggested skin colour, and any hair colour from the picker.
  const skins = panel.locator('input[name="explorer-skin"]');
  await skins.last().check();
  const skin = await skins.last().getAttribute('value');
  // Hair: a style (when the art has hair styles of their own) and any colour from the picker.
  await page.getByTestId('sheet-tab-hair').click();
  const hairStyles = panel.locator('input[name="explorer-hair-style"]');
  const hasHairStyles = (await hairStyles.count()) > 1;
  let hairStyle: string | null = null;
  if (hasHairStyles) {
    await hairStyles.nth(1).check();
    hairStyle = await hairStyles.nth(1).getAttribute('value');
  }
  await page.getByTestId('explorer-hair-custom').fill('#3366cc');
  // The face: glasses, a beard and an eye colour.
  await page.getByTestId('sheet-tab-face').click();
  await panel.getByTestId('explorer-face-glasses-sunglasses').check();
  await panel.getByTestId('explorer-face-beard-full').check();
  await panel.locator('input[name="explorer-eye-colour"]').first().check();
  // Something to hold.
  await page.getByTestId('sheet-tab-held').click();
  expect(await panel.locator('input[name="explorer-held"]').count()).toBeGreaterThanOrEqual(21);
  await panel.getByTestId('explorer-held-umbrella').check();
  await expect(panel).toContainText('Holding: Umbrella.');
  // Accessories, when the art has them: a bag.
  await page.getByTestId('sheet-tab-accessories').click();
  const bags = panel.locator('input[name="explorer-bag"]');
  const hasBags = (await bags.count()) > 1;
  let bag: string | null = null;
  if (hasBags) {
    await bags.nth(1).check();
    bag = await bags.nth(1).getAttribute('value');
  }
  await page.getByTestId('sheet-tab-top').click();
  const styles = panel.locator('input[name="explorer-top"]');
  await styles.last().check();
  const style = await styles.last().getAttribute('value');
  const results = await new AxeBuilder({ page })
    .include('[data-testid="explorer-panel"]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(results.violations).toEqual([]);
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await page.reload();
  await page.waitForFunction(() => window.__cityBuilder?.ready === true);
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('city-builder:explorer')!),
  );
  expect(saved.figure).toBe(chosen);
  expect(saved.slots.top.style).toBe(style);
  expect(saved.skin).toBe(skin);
  expect(saved.hair).toBe('#3366cc');
  expect(saved.face).toMatchObject({ glasses: 'sunglasses', beard: 'full' });
  expect(saved.held).toBe('umbrella');
  if (hasHairStyles) expect(saved.hairStyle).toBe(hairStyle);
  if (hasBags) expect(saved.slots.bag.style).toBe(bag);
});

test("sounds a car's horn, and switches an emergency vehicle's blue lights and siren", async ({
  page,
}) => {
  test.setTimeout(240_000 * CI_SLOWDOWN);
  await open(page, './?scene=reference');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="reference-ready"]'),
    undefined,
    { timeout: 60_000 * CI_SLOWDOWN },
  );
  await page.evaluate(() => window.__cityBuilder!.exploreAt(49, 26));
  await waitForExplore(page);
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('emergency'))).toBe(
    true,
  );
  await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page))!.mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('driving');

  // The horn sounds while H is held.
  await expect(page.getByTestId('explore-horn')).toBeVisible();
  await page.keyboard.down('KeyH');
  await expect.poll(async () => (await debug(page))!.beacons.horn).toBe(true);
  await page.keyboard.up('KeyH');
  await expect.poll(async () => (await debug(page))!.beacons.horn).toBe(false);

  // L switches the blue lights on; N steps the siren through the British tones, then off; the
  // HUD's buttons show both (the Siren button names the tone) and switch them too.
  const lights = page.getByTestId('explore-lights');
  const siren = page.getByTestId('explore-siren');
  const tone = async () => (await debug(page))!.beacons.sirenTone;
  await expect(lights).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('KeyL');
  await expect.poll(async () => (await debug(page))!.beacons.lights).toBe(true);
  await expect(lights).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('KeyN');
  await expect.poll(tone).toBe('wail');
  await expect(siren).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('explore-siren-tone')).toHaveText('Siren: Wail');
  await siren.click();
  await expect.poll(tone).toBe('yelp');
  for (const next of ['two-tone', 'phaser', 'rumbler']) {
    await page.keyboard.press('KeyN');
    await expect.poll(tone).toBe(next);
  }
  await page.keyboard.press('KeyN');
  await expect.poll(async () => (await debug(page))!.beacons.siren).toBe(false);
  await expect(siren).toHaveAttribute('aria-pressed', 'false');
  await expect(lights).toHaveAttribute('aria-pressed', 'true');
  await lights.click();
  await expect.poll(async () => (await debug(page))!.beacons.lights).toBe(false);
  // The siren brings the lights on with it.
  await siren.click();
  await expect
    .poll(async () => (await debug(page))!.beacons)
    .toEqual({
      horn: false,
      lights: true,
      siren: true,
      sirenTone: 'wail',
    });
  // Out of the car, the siren stops; the HUD's switches go.
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page))!.mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
  expect((await debug(page))!.beacons.siren).toBe(false);
  await expect(lights).toBeHidden();
});

test('gets into a parked car, drives and gets out; boards and leaves a train', async ({ page }) => {
  test.setTimeout(240_000 * CI_SLOWDOWN);
  await open(page, './?scene=reference');
  await page.waitForFunction(
    () => document.querySelector('[data-testid="reference-ready"]'),
    undefined,
    {
      timeout: 60_000 * CI_SLOWDOWN,
    },
  );
  await page.evaluate(() => window.__cityBuilder!.exploreAt(49, 26));
  await waitForExplore(page);
  // A car: the prompt shows beside it, E gets in, W drives, E gets out.
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('parked'))).toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText('get in', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page))!.mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('driving');
  await expect(page.getByTestId('explore-speed')).toBeVisible();
  const before = (await debug(page))!.position;
  await page.keyboard.down('KeyS');
  await expect
    .poll(
      async () =>
        Math.hypot(
          (await debug(page))!.position.x - before.x,
          (await debug(page))!.position.z - before.z,
        ),
      {
        timeout: 60_000 * CI_SLOWDOWN,
      },
    )
    .toBeGreaterThan(1);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('Space');
  await page.waitForTimeout(1500);
  await page.keyboard.up('Space');
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page))!.mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
  // A train at the Station.
  expect(await page.evaluate(() => window.__cityBuilder!.exploreStandBeside('train'))).toBe(true);
  await expect(page.getByTestId('explore-prompt')).toContainText('drive the train', {
    timeout: 20_000 * CI_SLOWDOWN,
  });
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page))!.mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('train');
  await expect(page.getByTestId('explore-branch')).toContainText('Straight on');
  await page.keyboard.press('KeyE');
  await expect
    .poll(async () => (await debug(page))!.mode, { timeout: 20_000 * CI_SLOWDOWN })
    .toBe('walking');
});

test('walks through a road Tunnel from one entrance to the other', async ({ page }) => {
  test.setTimeout(120_000 * CI_SLOWDOWN);
  await open(page);
  await page.getByTestId('edge-scroll').uncheck();
  const WALL_X = 34;
  const ROAD_Y = 27;
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [WALL_X, ROAD_Y]);
  const drag = async (a: [number, number], b: [number, number]): Promise<void> => {
    const from = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), a);
    const to = await page.evaluate(([x, y]) => window.__cityBuilder!.tileToViewport(x!, y!), b);
    await page.mouse.move(from.px, from.py);
    await page.mouse.down();
    await page.mouse.move(to.px, to.py, { steps: 6 });
    await page.mouse.up();
  };
  const layer = (name: string, x: number, y: number) =>
    page.evaluate(
      ([l, tx, ty]) => window.__cityBuilder!.layerAt(l as 'road', tx as number, ty as number),
      [name, x, y] as const,
    );
  await pickTool(page, 'rockFace');
  for (let k = 0; k < 3; k++) {
    await drag([WALL_X, ROAD_Y - 2], [WALL_X, ROAD_Y + 2]);
    await expect.poll(() => layer('elevation', WALL_X, ROAD_Y)).toBe(k + 1);
  }
  await pickTool(page, 'road');
  await drag([WALL_X - 6, ROAD_Y], [WALL_X + 6, ROAD_Y]);
  await expect.poll(() => layer('road', WALL_X + 1, ROAD_Y)).toBe(1);
  await pickTool(page, 'tunnelEntrance');
  await drag([WALL_X + 1, ROAD_Y], [WALL_X + 1, ROAD_Y]);
  await expect.poll(() => layer('tunnelPortal', WALL_X + 1, ROAD_Y)).toBe(4);
  await page.evaluate(() => window.__cityBuilder!.rotate(2));
  await expect(page.getByTestId('compass')).toHaveAttribute('data-rotation', '2');
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [WALL_X, ROAD_Y]);
  await drag([WALL_X - 1, ROAD_Y], [WALL_X - 1, ROAD_Y]);
  await expect.poll(() => layer('tunnelPortal', WALL_X - 1, ROAD_Y)).toBe(2);
  await page.evaluate(() => window.__cityBuilder!.rotate(-2));
  await expect(page.getByTestId('compass')).toHaveAttribute('data-rotation', '0');
  await page.evaluate(([x, y]) => window.__cityBuilder!.centreOn(x!, y!), [WALL_X, ROAD_Y]);
  await pickTool(page, 'roadTunnel');
  await drag([WALL_X, ROAD_Y], [WALL_X, ROAD_Y]);
  await expect.poll(() => layer('roadTunnel', WALL_X, ROAD_Y)).toBe(1);

  // In Explore: from the west entrance, walk east through the rock.
  await page.evaluate(([x, y]) => window.__cityBuilder!.exploreAt(x!, y!), [WALL_X - 2, ROAD_Y]);
  await waitForExplore(page);
  await page.evaluate(
    ([x, y]) => window.__cityBuilder!.exploreTeleport(x!, y!, Math.PI / 2),
    [WALL_X - 2, ROAD_Y],
  );
  // At a walk: the tunnel's one tile takes about nine seconds, longer than a read of the debug
  // state can take on a slow runner (a run crosses it in under three, between two reads).
  await page.keyboard.down('KeyW');
  await expect
    .poll(async () => (await debug(page))!.surface, { timeout: 60_000 * CI_SLOWDOWN })
    .toBe('tunnel');
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'test-results/explore-tunnel.png' });
  // Out of the far entrance: anywhere east of the rock, since a slow runner's screenshot can take
  // long enough to walk a tile or more beyond it.
  await expect
    .poll(async () => (await debug(page))!.tile.x, { timeout: 60_000 * CI_SLOWDOWN })
    .toBeGreaterThanOrEqual(WALL_X + 1);
  await page.keyboard.up('KeyW');
  const out = (await debug(page))!;
  expect(out.tile.y).toBe(ROAD_Y);
  expect(out.surface).toBe('ground');
});
