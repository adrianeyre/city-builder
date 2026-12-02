<script lang="ts">
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { getGame } from './context';
  import { scenarioById } from '../data/scenarios';
  import { goalCurrent, goalText } from './goals';

  const game = getGame();
  const gameStore = game.store;
  const scenario = $derived($gameStore.scenario ? scenarioById($gameStore.scenario.id) : null);
</script>

{#if $gameStore.scenario && scenario}
  {@const s = $gameStore.scenario}
  <section
    class="panel goals"
    aria-label="Scenario goals"
    data-testid="goals-panel"
    use:draggable={{ id: 'goals' }}
    use:resizable={{ id: 'goals', dragId: 'goals' }}
  >
    <div class="title">
      <DragGrip what="the scenario goals" />
      <h2>{scenario.name}</h2>
    </div>
    <p class="status" role="status" data-testid="goals-status">
      {#if s.status === 'won'}
        Every goal met. Well done!
      {:else if s.status === 'lost'}
        Time is up: not every goal was met.
      {:else}
        {s.monthsLeft} {s.monthsLeft === 1 ? 'month' : 'months'} left to meet every goal at once
      {/if}
    </p>
    <ul>
      {#each s.goals as g (g.kind)}
        <li class:met={g.met}>
          <span aria-hidden="true">{g.met ? '✔' : '○'}</span>
          <span>
            {goalText(g.kind, g.target)}:
            <strong>{goalCurrent(g.kind, g.current)}</strong>
            <span class="visually-hidden">{g.met ? '(met)' : '(not met yet)'}</span>
          </span>
        </li>
      {/each}
    </ul>
    <ResizeGrip what="the scenario goals" />
  </section>
{/if}

<style>
  .title {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .goals {
    position: absolute;
    right: 12px;
    top: 84px;
    width: min(17em, calc(100% - 24px));
    padding: 8px 12px;
    font-size: 13px;
  }
  h2 {
    margin: 0;
    font-size: 15px;
  }
  .status {
    margin: 4px 0 6px;
    color: var(--text-muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  li {
    display: flex;
    gap: 6px;
  }
  .met {
    color: var(--success);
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
