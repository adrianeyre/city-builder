import Base from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/**
 * axe-core's AxeBuilder, waiting for the page's CSS transitions and one-off animations to finish
 * before it analyses. Buttons fade their colours (`--motion-fast`) and dialogs fade in, and a
 * colour sampled part-way through a fade can fail the contrast check that the settled one passes.
 * Animations that repeat for ever (such as a flashing beacon) are left running.
 */
export class AxeBuilder extends Base {
  readonly #page: Page;

  constructor(params: ConstructorParameters<typeof Base>[0]) {
    super(params);
    this.#page = params.page;
  }

  override async analyze(): ReturnType<Base['analyze']> {
    await this.#page.waitForFunction(() =>
      document
        .getAnimations()
        .every(
          (a) => a.playState !== 'running' || a.effect?.getComputedTiming().iterations === Infinity,
        ),
    );
    return super.analyze();
  }
}
