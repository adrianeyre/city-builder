<script lang="ts">
  import { getGame } from './context';
  import Icon from './Icon.svelte';
  import { tooltip } from './tooltip';

  /**
   * The Explorer pin (#107): a small person the player drags onto the map to Explore from that
   * tile. While it is dragged the tile under it is highlighted; dropped off the map it cancels; a
   * click without dragging starts in the middle of the screen. From the keyboard: Enter picks the
   * pin up, the arrow keys move a tile cursor, Enter starts and Esc cancels. Beside it, a button
   * opens the Explorer panel (Figure and Outfit). On a touch screen the pin is dragged with a
   * finger in the same way (#117), and both buttons grow to a comfortable size to tap.
   */
  const game = getGame();
  const gameStore = game.store;

  let dragging = $state(false);
  let ghost = $state<{ x: number; y: number } | null>(null);
  let start: { x: number; y: number; id: number } | null = null;
  const DRAG_THRESHOLD = 5;

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0) return;
    start = { x: event.clientX, y: event.clientY, id: event.pointerId };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function onPointerMove(event: PointerEvent): void {
    if (!start || event.pointerId !== start.id) return;
    if (!dragging && Math.hypot(event.clientX - start.x, event.clientY - start.y) < DRAG_THRESHOLD)
      return;
    dragging = true;
    ghost = { x: event.clientX, y: event.clientY };
    // The tile under the pin's feet (the bottom of the drawn person).
    game.movePin({ tile: game.tileAtClient(event.clientX, event.clientY), keyboard: false });
  }

  function onPointerUp(event: PointerEvent): void {
    if (!start || event.pointerId !== start.id) return;
    const wasDragging = dragging;
    start = null;
    dragging = false;
    ghost = null;
    if (wasDragging) {
      const tile = game.tileAtClient(event.clientX, event.clientY);
      if (tile) void game.enterExplore(tile);
      else game.movePin(null);
    } else {
      void game.enterExplore(game.centreTile());
    }
  }

  function onPointerCancel(): void {
    start = null;
    dragging = false;
    ghost = null;
    game.movePin(null);
  }

  function onKeydown(event: KeyboardEvent): void {
    const pin = $gameStore.pin;
    const keyboardPin = pin?.keyboard === true;
    const steps: Record<string, [number, number]> = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    };
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      if (keyboardPin) void game.enterExplore(pin.tile);
      else game.stepPin(0, 0);
    } else if (keyboardPin && steps[event.key]) {
      event.preventDefault();
      event.stopPropagation();
      const [dx, dy] = steps[event.key]!;
      game.stepPin(dx, dy);
    } else if (keyboardPin && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      game.movePin(null);
    }
  }

  /** Moves an element to the end of the page, out of any transformed panel. */
  function toBody(node: HTMLElement): { destroy(): void } {
    document.body.appendChild(node);
    return { destroy: () => node.remove() };
  }

  const keyboardTile = $derived($gameStore.pin?.keyboard ? $gameStore.pin.tile : null);
</script>

<div class="explore" role="group" aria-label="Explore in 3D">
  <button
    type="button"
    class="pin"
    class:lifted={dragging || keyboardTile !== null}
    aria-label="Explorer pin: drag onto the map to explore it in 3D, or press Enter and move it with the arrow keys"
    aria-describedby="explorer-pin-status"
    use:tooltip={'Explore in 3D: drag the Explorer pin onto the map, or click to start in the middle of the screen'}
    data-testid="explorer-pin"
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onpointerup={onPointerUp}
    onpointercancel={onPointerCancel}
    onkeydown={onKeydown}
    onblur={() => {
      if ($gameStore.pin?.keyboard) game.movePin(null);
    }}
  >
    <svg viewBox="0 0 24 32" width="20" height="27" aria-hidden="true" focusable="false">
      <ellipse class="shadow" cx="12" cy="30" rx="6" ry="1.8" />
      <circle class="body" cx="12" cy="6" r="4.3" />
      <path
        class="body"
        d="M6.2 14.2c0-2.6 2.1-4.2 5.8-4.2s5.8 1.6 5.8 4.2v6.4c0 1-.7 1.7-1.6 1.8l-.7 5.6a1.5 1.5 0 0 1-1.5 1.3h-4a1.5 1.5 0 0 1-1.5-1.3l-.7-5.6c-.9-.1-1.6-.8-1.6-1.8z"
      />
    </svg>
  </button>
  <button
    type="button"
    class="dress"
    aria-label="Explorer: choose the Figure and Outfit"
    use:tooltip={'Explorer: choose the Figure and Outfit'}
    data-testid="explorer-panel-open"
    onclick={() => game.openExplorerPanel()}
  >
    <Icon name="top" size={18} />
  </button>
  <span id="explorer-pin-status" class="visually-hidden" aria-live="polite">
    {#if keyboardTile}
      Explore from tile {keyboardTile.x}, {keyboardTile.y}. Arrow keys move, Enter starts, Escape
      cancels.
    {/if}
  </span>
</div>

{#if ghost}
  <div
    class="ghost"
    use:toBody
    style:left={`${ghost.x}px`}
    style:top={`${ghost.y}px`}
    aria-hidden="true"
  >
    <svg viewBox="0 0 24 32" width="30" height="40">
      <ellipse class="shadow" cx="12" cy="30" rx="6" ry="1.8" />
      <circle class="body" cx="12" cy="6" r="4.3" />
      <path
        class="body"
        d="M6.2 14.2c0-2.6 2.1-4.2 5.8-4.2s5.8 1.6 5.8 4.2v6.4c0 1-.7 1.7-1.6 1.8l-.7 5.6a1.5 1.5 0 0 1-1.5 1.3h-4a1.5 1.5 0 0 1-1.5-1.3l-.7-5.6c-.9-.1-1.6-.8-1.6-1.8z"
      />
    </svg>
  </div>
{/if}

<style>
  .explore {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .pin,
  .dress {
    display: grid;
    place-items: center;
    min-width: 36px;
    min-height: 36px;
    padding: 0 6px;
  }
  .pin {
    cursor: grab;
    touch-action: none;
    -webkit-touch-callout: none;
    user-select: none;
  }
  /* Big enough to tap and drag with a finger. */
  @media (pointer: coarse) {
    .pin,
    .dress {
      min-width: 44px;
      min-height: 44px;
    }
  }
  .pin:active {
    cursor: grabbing;
  }
  .pin svg,
  .ghost svg {
    overflow: visible;
  }
  .body {
    fill: var(--accent);
    stroke: var(--surface);
    stroke-width: 1.2;
  }
  .shadow {
    fill: currentColor;
    opacity: 0.25;
  }
  .lifted svg {
    transform: translateY(-3px);
    filter: drop-shadow(0 3px 2px rgb(0 0 0 / 0.3));
  }
  @media (prefers-reduced-motion: no-preference) {
    .pin svg {
      transition: transform var(--motion-fast, 120ms) ease-out;
    }
  }
  .ghost {
    position: fixed;
    z-index: 30;
    /* The feet are on the cursor: that is the tile the Explorer starts on. */
    transform: translate(-50%, -100%);
    pointer-events: none;
    color: #000;
    filter: drop-shadow(0 6px 5px rgb(0 0 0 / 0.35));
  }
  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
