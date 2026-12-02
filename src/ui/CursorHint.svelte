<script lang="ts">
  /**
   * Why the tool in hand cannot build where the cursor is, and how to fix it, shown right beside
   * the cursor so the player does not have to look away from the map. The tool card says the same
   * for screen readers, so this one is hidden from them.
   */
  import { getGame } from './context';
  import { tipFor } from './guidance';

  const game = getGame();
  const gameStore = game.store;
  const cursor = game.cursor;
  const tip = $derived($gameStore.toolHint ? tipFor($gameStore.tool, $gameStore.toolHint) : null);
  /** Kept on screen: flips to the cursor's left near the right edge, and above it near the bottom. */
  const flipX = $derived(($cursor.point?.px ?? 0) > window.innerWidth - 340);
  const flipY = $derived(($cursor.point?.py ?? 0) > window.innerHeight - 220);
</script>

{#if $gameStore.toolHint && $cursor.point && $gameStore.dialog === null}
  <div
    class="cursor-hint"
    class:flip-x={flipX}
    class:flip-y={flipY}
    style:left={`calc(${$cursor.point.px}px / var(--ui-scale, 1) + 18px)`}
    style:top={`calc(${$cursor.point.py}px / var(--ui-scale, 1) + 18px)`}
    aria-hidden="true"
    data-testid="cursor-hint"
  >
    <p class="problem"><span>⛔</span> {$gameStore.toolHint}</p>
    {#if tip}
      <p class="tip"><span>💡</span> {tip}</p>
    {/if}
  </div>
{/if}

<style>
  .cursor-hint {
    position: absolute;
    /* Placed beside the cursor (inline): the HUD is scaled by the interface size. */
    max-width: 19em;
    padding: 6px 9px;
    border-radius: 8px;
    background: var(--surface);
    border: 1px solid var(--danger);
    box-shadow: 0 4px 16px var(--shadow);
    font-size: 12px;
    pointer-events: none;
    z-index: 5;
  }
  .flip-x {
    transform: translateX(calc(-100% - 36px));
  }
  .flip-y {
    transform: translateY(calc(-100% - 36px));
  }
  .flip-x.flip-y {
    transform: translate(calc(-100% - 36px), calc(-100% - 36px));
  }
  p {
    margin: 0;
  }
  .problem {
    font-weight: 600;
    color: var(--danger);
  }
  .tip {
    margin-top: 4px;
    color: var(--text);
  }
</style>
