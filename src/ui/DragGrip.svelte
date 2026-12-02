<script lang="ts">
  /**
   * The handle a panel is dragged by (see `draggable.ts`): dragged with the pointer it moves the
   * panel, and focused, the arrow keys nudge the panel (Shift for further) and Home puts it back.
   */
  import { tooltip } from './tooltip';

  interface Props {
    /** What is moved, for example "the tools". */
    what: string;
  }

  let { what }: Props = $props();
</script>

<button
  type="button"
  class="drag-grip"
  data-drag-grip
  aria-label={`Move ${what}`}
  use:tooltip={`Move ${what}: drag, or focus here and use the arrow keys (Home puts it back)`}
>
  <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" focusable="false">
    <circle cx="2.5" cy="3" r="1.4" />
    <circle cx="7.5" cy="3" r="1.4" />
    <circle cx="2.5" cy="8" r="1.4" />
    <circle cx="7.5" cy="8" r="1.4" />
    <circle cx="2.5" cy="13" r="1.4" />
    <circle cx="7.5" cy="13" r="1.4" />
  </svg>
</button>

<style>
  .drag-grip {
    display: inline-grid;
    place-items: center;
    flex: none;
    min-width: 24px;
    min-height: 24px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--text-muted);
    cursor: grab;
    touch-action: none;
  }
  .drag-grip:hover {
    color: var(--text);
  }
  svg {
    fill: currentColor;
  }
</style>
