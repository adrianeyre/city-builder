import type { Page } from '@playwright/test';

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
