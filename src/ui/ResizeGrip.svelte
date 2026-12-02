<script lang="ts">
  /**
   * The corner a panel is resized by (see `resizable.ts`): dragged with the pointer it resizes
   * the panel, and focused, the arrow keys change its size (Shift for bigger steps) and Home, like
   * a double click, gives it back its natural size. It sits in the panel's bottom-right corner,
   * or bottom-left for a panel docked to the right edge (`edge="left"`).
   */
  import { tooltip } from './tooltip';

  interface Props {
    /** What is resized, for example "the tools". */
    what: string;
    /** The corner it sits in; `left` must match the panel's `resizable` edge. */
    edge?: 'left' | 'right';
  }

  let { what, edge = 'right' }: Props = $props();
</script>

<button
  type="button"
  class="resize-grip"
  class:left={edge === 'left'}
  data-resize-grip
  aria-label={`Resize ${what}`}
  use:tooltip={`Resize ${what}: drag this corner, or focus here and use the arrow keys (Home or a double click puts it back)`}
>
  <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
    <path d="M11 3 3 11M11 7l-4 4M11 10.5l-.5.5" />
  </svg>
</button>

<style>
  .resize-grip {
    position: absolute;
    right: 0;
    bottom: 0;
    z-index: 3;
    display: grid;
    place-items: center;
    /* WCAG 2.2 target size: at least 24 by 24 CSS pixels. */
    width: 24px;
    height: 24px;
    min-width: 0;
    min-height: 0;
    padding: 0;
    border: 0;
    border-radius: 0 0 8px 0;
    background: transparent;
    color: var(--text-muted);
    cursor: nwse-resize;
    touch-action: none;
    pointer-events: auto;
  }
  .resize-grip.left {
    right: auto;
    left: 0;
    border-radius: 0 0 0 8px;
    cursor: nesw-resize;
  }
  .resize-grip.left svg {
    transform: scaleX(-1);
  }
  .resize-grip:hover,
  .resize-grip:focus-visible {
    color: var(--text);
    background: var(--surface-raised, transparent);
  }
  svg {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.5;
    stroke-linecap: round;
  }
</style>
