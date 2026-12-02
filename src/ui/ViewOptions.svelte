<script lang="ts">
  import { getGame } from './context';
  import { shortcutFor } from '../input/keymap';
  import { HEATMAP_IDS, HEATMAPS, isHeatmapId } from '../render/heatmap';
  import { compassAngle, compassTip } from './compass';
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { layout, updateLayout } from './layout';
  import { tooltip } from './tooltip';
  import ExplorerPin from './ExplorerPin.svelte';

  const game = getGame();
  const gameStore = game.store;

  /** One step per press: a single-pointer alternative to dragging the map (WCAG 2.5.7). */
  const pans: { label: string; glyph: string; dx: -1 | 0 | 1; dy: -1 | 0 | 1; area: string }[] = [
    { label: 'Pan up', glyph: '▲', dx: 0, dy: -1, area: 'up' },
    { label: 'Pan left', glyph: '◀', dx: -1, dy: 0, area: 'left' },
    { label: 'Pan right', glyph: '▶', dx: 1, dy: 0, area: 'right' },
    { label: 'Pan down', glyph: '▼', dx: 0, dy: 1, area: 'down' },
  ];

  /** Whether the player closed the panel; remembered between visits (see `layout.ts`). */
  const closed = $derived(!$layout.viewOptionsOpen);
  function setClosed(value: boolean): void {
    updateLayout({ viewOptionsOpen: !value });
  }
</script>

{#if closed}
  <button
    type="button"
    class="panel reopen"
    aria-label="Show view options"
    use:tooltip={'Show view options: pan, zoom, rotate, heatmap'}
    data-testid="view-options-open"
    use:draggable={{ id: 'viewOptions' }}
    onclick={() => setClosed(false)}
  >
    <span aria-hidden="true">▴</span> View
  </button>
{:else}
  <aside
    class="panel options"
    aria-label="View options"
    data-testid="view-options"
    use:draggable={{ id: 'viewOptions' }}
    use:resizable={{ id: 'viewOptions', dragId: 'viewOptions' }}
  >
    <DragGrip what="the view options" />
    <ExplorerPin />
    <div class="pan" role="group" aria-label="Pan">
      {#each pans as p (p.area)}
        <button
          type="button"
          class="pan-button"
          style:grid-area={p.area}
          aria-label={p.label}
          use:tooltip={p.label}
          data-testid={`pan-${p.area}`}
          onclick={() => game.panStep(p.dx, p.dy)}
        >
          <span aria-hidden="true">{p.glyph}</span>
        </button>
      {/each}
    </div>
    <div class="zoom" role="group" aria-label="Zoom">
      <button
        type="button"
        aria-label="Zoom out"
        use:tooltip={`Zoom out (${shortcutFor('zoomOut')})`}
        onclick={() => game.zoomOut()}
      >
        <span aria-hidden="true">−</span>
      </button>
      <button
        type="button"
        aria-label="Zoom in"
        use:tooltip={`Zoom in (${shortcutFor('zoomIn')})`}
        onclick={() => game.zoomIn()}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
    <div class="rotate" role="group" aria-label="Rotate the map">
      <button
        type="button"
        aria-label="Rotate anticlockwise"
        use:tooltip={`Rotate the map anticlockwise (${shortcutFor('rotateAnticlockwise')})`}
        data-testid="rotate-anticlockwise"
        onclick={() => game.rotate(-1)}
      >
        <span aria-hidden="true">⟲</span>
      </button>
      <span
        class="compass"
        role="img"
        aria-label={`North is ${['top right', 'bottom right', 'bottom left', 'top left'][$gameStore.rotation]}`}
        use:tooltip={'Compass: which way north is'}
        data-testid="compass"
        data-rotation={$gameStore.rotation}
      >
        <svg viewBox="-16 -16 32 32" width="32" height="32" aria-hidden="true">
          <circle r="15" fill="none" class="compass-ring" stroke-width="1" />
          <g transform={`rotate(${compassAngle($gameStore.rotation)})`}>
            <path d="M0 -8 L3 0 L-3 0 Z" class="compass-north" />
            <path d="M0 8 L3 0 L-3 0 Z" class="compass-south" />
          </g>
          <text
            x={compassTip($gameStore.rotation, 11.5).x}
            y={compassTip($gameStore.rotation, 11.5).y + 3}
            text-anchor="middle"
            font-size="8"
            font-weight="700"
            class="compass-label"
          >
            N
          </text>
        </svg>
      </span>
      <button
        type="button"
        aria-label="Rotate clockwise"
        use:tooltip={`Rotate the map clockwise (${shortcutFor('rotateClockwise')})`}
        data-testid="rotate-clockwise"
        onclick={() => game.rotate(1)}
      >
        <span aria-hidden="true">⟳</span>
      </button>
    </div>
    <label
      use:tooltip={`Heatmap: show a city layer as colours (${shortcutFor('cycleHeatmap')} cycles)`}
    >
      Heatmap
      <select
        value={$gameStore.heatmap ?? ''}
        data-testid="heatmap"
        onchange={(event) => {
          const value = event.currentTarget.value;
          game.setHeatmap(isHeatmapId(value) ? value : null);
        }}
      >
        <option value="">None</option>
        {#each HEATMAP_IDS as id (id)}
          <option value={id}>{HEATMAPS[id].name}</option>
        {/each}
      </select>
    </label>
    <label
      use:tooltip={`Edge-scroll: move the map when the cursor is at the edge of the screen (${shortcutFor('toggleEdgeScroll')})`}
    >
      <input
        type="checkbox"
        checked={$gameStore.edgeScroll}
        data-testid="edge-scroll"
        onchange={() => game.toggleEdgeScroll()}
      />
      Edge-scroll
    </label>
    <label
      use:tooltip={`See-through: fade buildings in front of the cursor (${shortcutFor('toggleSeeThrough')})`}
    >
      <input
        type="checkbox"
        checked={$gameStore.seeThrough}
        data-testid="see-through"
        onchange={() => game.toggleSeeThrough()}
      />
      See-through
    </label>
    {#if $gameStore.hovered}
      <span class="hovered" data-testid="hovered" use:tooltip={'Tile under the cursor'}>
        Tile {$gameStore.hovered.x}, {$gameStore.hovered.y}
      </span>
    {/if}
    <button
      type="button"
      class="close"
      aria-label="Hide view options"
      use:tooltip={'Hide view options'}
      data-testid="view-options-close"
      onclick={() => setClosed(true)}
    >
      <span aria-hidden="true">×</span>
    </button>
    <ResizeGrip what="the view options" />
  </aside>
{/if}

<style>
  .options {
    position: absolute;
    right: 12px;
    bottom: 12px;
    display: flex;
    /* Tight enough to stay on one line beside the docked tool menu in a 1280-pixel window. */
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: calc(100% - 24px);
    padding: 8px 12px;
    font-size: 14px;
  }
  .reopen {
    position: absolute;
    right: 12px;
    bottom: 12px;
    display: flex;
    gap: 6px;
    align-items: center;
    min-height: 36px;
    padding: 6px 12px;
    font: inherit;
    font-size: 14px;
    color: inherit;
    cursor: pointer;
    /* Dragged by its whole body (see draggable.ts), so a touch moves it rather than the page. */
    touch-action: none;
  }
  .close {
    display: grid;
    place-items: center;
    /* Clear of the resize grip in the corner when the bar wraps onto two lines. */
    margin-inline-end: 12px;
    min-width: 32px;
    min-height: 32px;
    padding: 0;
    font-size: 20px;
    line-height: 1;
  }
  .pan {
    display: grid;
    grid-template-areas: '. up .' 'left . right' '. down .';
    grid-template-columns: repeat(3, 26px);
    grid-template-rows: repeat(3, 26px);
    gap: 1px;
  }
  .pan-button {
    display: grid;
    place-items: center;
    min-width: 26px;
    min-height: 26px;
    padding: 0;
    font-size: 11px;
    line-height: 1;
  }
  .zoom {
    display: flex;
    gap: 4px;
  }
  .zoom button,
  .rotate button {
    min-width: 32px;
    min-height: 32px;
  }
  .rotate button {
    font-size: 18px;
    line-height: 1;
  }
  .rotate {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .compass-ring {
    stroke: var(--panel-border-strong);
  }
  .compass-north {
    fill: var(--compass-north);
  }
  .compass-south {
    fill: var(--compass-south);
  }
  .compass-label {
    fill: var(--text);
  }
  .compass {
    display: grid;
    place-items: center;
  }
  select {
    min-height: 32px;
    font: inherit;
    color: inherit;
    background: var(--surface-raised);
    border: 1px solid var(--panel-border-strong);
    border-radius: 6px;
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
    cursor: pointer;
  }
  .hovered {
    font-variant-numeric: tabular-nums;
    color: var(--text);
    min-width: 6.5em;
  }
</style>
