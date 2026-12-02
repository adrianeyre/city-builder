<script lang="ts">
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { getGame } from './context';

  import { explanationText } from './explain';
  import { formatMoney } from './format';

  const game = getGame();
  const gameStore = game.store;
</script>

{#if $gameStore.query}
  {@const q = $gameStore.query}
  <section
    class="panel query"
    aria-label="Tile details"
    data-testid="query-panel"
    use:draggable={{ id: 'query' }}
    use:resizable={{ id: 'query', dragId: 'query' }}
  >
    <header>
      <DragGrip what="the tile details" />
      <h2>{q.title}</h2>
      <span class="where">Tile {q.x}, {q.y}</span>
      <button
        type="button"
        aria-label="Close tile details"
        title="Close"
        data-testid="query-close"
        onclick={() => game.closeQuery()}
      >
        <span aria-hidden="true">✕</span>
      </button>
    </header>
    {#if q.capacity}
      <div
        class="meter"
        role="meter"
        aria-label="Capacity use"
        aria-valuemin={0}
        aria-valuemax={q.capacity.capacity}
        aria-valuenow={q.capacity.served}
        aria-valuetext={`${q.capacity.percent}% of capacity`}
        data-testid="capacity-meter"
      >
        <div
          class="fill"
          class:over={q.capacity.percent > 100}
          style:width={`${Math.min(100, q.capacity.percent)}%`}
        ></div>
      </div>
    {/if}
    {#if q.repair}
      {@const r = q.repair}
      <button
        type="button"
        class="repair"
        data-testid="repair-plant"
        disabled={$gameStore.mode === 0 && $gameStore.funds < r.cost}
        onclick={() => game.repairPlant({ x: r.x, y: r.y })}
      >
        Repair now for {formatMoney(r.cost)}
      </button>
    {/if}
    <dl>
      {#each q.rows as row (row.label)}
        <dt>{row.label}</dt>
        <dd
          class:warn={row.warn}
          data-testid={`query-${row.label.toLowerCase().replaceAll(' ', '-')}`}
        >
          {row.value}
        </dd>
      {/each}
    </dl>
    {#if q.explanations.length > 0}
      <h3>Why</h3>
      <ul class="why" data-testid="query-why">
        {#each q.explanations as e (e.layer)}
          <li data-testid={`why-${e.layer}`}>{explanationText(e)}</li>
        {/each}
      </ul>
    {/if}
    <ResizeGrip what="the tile details" />
  </section>
{/if}

<style>
  .repair {
    inline-size: 100%;
    min-block-size: 40px;
    margin-block: 6px;
    font-weight: 600;
  }
  .query {
    position: absolute;
    right: 12px;
    top: 50%;
    transform: translateY(-50%);
    width: min(20em, calc(100% - 24px));
    max-height: calc(100% - 150px);
    overflow-y: auto;
    padding: 10px 12px;
    font-size: 13px;
  }
  header {
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  h2 {
    margin: 0;
    font-size: 16px;
  }
  .where {
    color: var(--text-muted);
    font-size: 12px;
  }
  header button {
    margin-left: auto;
  }
  .meter {
    margin: 8px 0 4px;
    height: 8px;
    border-radius: 4px;
    background: var(--track);
    overflow: hidden;
  }
  .fill {
    height: 100%;
    background: var(--accent);
  }
  .fill.over {
    background: var(--danger);
  }
  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 3px 10px;
    margin: 8px 0 0;
  }
  dt {
    color: var(--text-muted);
  }
  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }
  dd.warn {
    color: var(--danger);
  }
  h3 {
    margin: 10px 0 4px;
    font-size: 13px;
  }
  .why {
    margin: 0;
    padding-left: 1.1em;
    color: var(--text-muted);
  }
  .why li:first-child {
    color: var(--panel-fg);
  }
  .why li + li {
    margin-top: 3px;
  }
</style>
