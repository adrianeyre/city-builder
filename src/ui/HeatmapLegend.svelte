<script lang="ts">
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { getGame } from './context';
  import { HEATMAPS, legendGradient } from '../render/heatmap';

  const game = getGame();
  const gameStore = game.store;
  const gradient = legendGradient();
</script>

{#if $gameStore.heatmap}
  {@const info = HEATMAPS[$gameStore.heatmap]}
  <section
    class="panel legend"
    aria-label={`${info.name} legend`}
    data-testid="heatmap-legend"
    use:draggable={{ id: 'legend' }}
    use:resizable={{ id: 'legend', dragId: 'legend' }}
  >
    <div class="title">
      <DragGrip what="the heatmap legend" />
      <h2>{info.name}</h2>
    </div>
    <div class="scale">
      <span>Low</span>
      <div class="bar" style:background={gradient} aria-hidden="true"></div>
      <span>High</span>
    </div>
    <p>
      <strong>Raised by</strong>
      {info.raisedBy}. <strong>Lowered by</strong>
      {info.loweredBy}. {info.highIsGood ? 'Higher is better.' : 'Lower is better.'} Query a tile (<kbd>
        I
      </kbd>) to see why it has its value.
    </p>
    <ResizeGrip what="the heatmap legend" />
  </section>
{/if}

<style>
  .title {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .legend {
    position: absolute;
    left: 50%;
    bottom: 12px;
    transform: translateX(-50%);
    width: min(26em, calc(100% - 24px));
    padding: 8px 12px;
    font-size: 13px;
  }
  h2 {
    margin: 0 0 6px;
    font-size: 14px;
  }
  .scale {
    display: flex;
    gap: 8px;
    align-items: center;
  }
  .bar {
    flex: 1;
    height: 12px;
    border-radius: 3px;
    border: 1px solid var(--panel-border-strong);
  }
  p {
    margin: 6px 0 0;
    color: var(--text-muted);
  }
  strong {
    color: var(--panel-fg);
    font-weight: 600;
  }
  kbd {
    font-family: inherit;
    border: 1px solid var(--panel-border);
    border-radius: 4px;
    padding: 0 4px;
  }
</style>
