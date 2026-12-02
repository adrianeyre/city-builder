import type { Page } from '@playwright/test';

/**
 * How much longer tests and expectations get on CI: GitHub's runners draw the map in software
 * (SwiftShader) on four shared cores, several times slower than a desktop, and vary from run to
 * run. Timeouts in the specs are written for a desktop and multiplied by this.
 */
export const CI_SLOWDOWN = process.env['CI'] ? 3 : 1;

/**
 * Picks a tool from the tool menu: shows the group whose list holds the tool, then clicks it.
 */
export async function pickTool(page: Page, tool: string): Promise<void> {
  const button = page.getByTestId(`tool-${tool}`);
  const menu = page.locator('[data-testid^="tool-menu-"]').filter({ has: button });
  const id = (await menu.getAttribute('data-testid'))!.replace('tool-menu-', '');
  await page.getByTestId(`tool-group-${id}`).click();
  await button.click();
}
