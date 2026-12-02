<script lang="ts">
  /**
   * The information panel: useful messages about what just happened, chiefly why a click or drag
   * built nothing (for example why a water pump cannot go where it was tried) and how to fix it.
   * It opens by itself when something cannot be built (unless the player turns that off), keeps
   * the last few messages until they are dismissed, and can be dragged anywhere and closed. Where
   * it is and whether it is open are remembered between visits (see `layout.ts`).
   */
  import { getGame } from './context';
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { formatDate } from './format';
  import { layout, updateLayout } from './layout';

  const game = getGame();
  const gameStore = game.store;
  const latest = $derived($gameStore.problems[0] ?? null);
  const autoId = $props.id();
</script>

<!-- Always in the page, so the newest message is read out even while the panel is closed. -->
<p class="visually-hidden" role="alert" data-testid="build-problem-announcer">
  {#if latest}{latest.title}. {latest.problem}.{/if}
</p>

{#if $layout.infoOpen}
  <section
    class="panel info"
    aria-labelledby={`${autoId}-title`}
    data-testid="build-problems"
    use:draggable={{ id: 'info' }}
    use:resizable={{ id: 'info', dragId: 'info' }}
  >
    <header>
      <DragGrip what="the information panel" />
      <h2 id={`${autoId}-title`}><span aria-hidden="true">ℹ</span> Information</h2>
      <button
        type="button"
        class="close"
        aria-label="Close the information panel"
        title="Close"
        data-testid="info-close"
        onclick={() => updateLayout({ infoOpen: false })}
      >
        <span aria-hidden="true">×</span>
      </button>
    </header>

    {#if $gameStore.problems.length === 0}
      <p class="empty" data-testid="info-empty">
        Nothing to report. When a click or drag cannot build, this panel says why and how to fix it.
      </p>
    {:else}
      <ol class="list">
        {#each $gameStore.problems as p (p.id)}
          <li>
            <article class="entry" class:newest={p === latest} data-testid="build-problem">
              <span class="icon" aria-hidden="true">⛔</span>
              <div class="text">
                <h3>{p.title}</h3>
                <p class="problem">{p.problem}.</p>
                {#if p.tip}
                  <p class="tip"><span aria-hidden="true">💡</span> {p.tip}</p>
                {/if}
                <small>{formatDate(p.tick)}</small>
              </div>
              <button
                type="button"
                class="dismiss"
                aria-label={`Dismiss: ${p.title}`}
                title="Dismiss"
                onclick={() => game.dismissProblem(p.id)}
              >
                <span aria-hidden="true">✕</span>
              </button>
            </article>
          </li>
        {/each}
      </ol>
    {/if}

    <footer>
      <label>
        <input
          type="checkbox"
          checked={$layout.infoAutoOpen}
          data-testid="info-auto-open"
          onchange={(event) => updateLayout({ infoAutoOpen: event.currentTarget.checked })}
        />
        Open when something can't be built
      </label>
      {#if $gameStore.problems.length > 0}
        <button type="button" class="clear" onclick={() => game.clearProblems()}>Clear all</button>
      {/if}
    </footer>
    <ResizeGrip what="the information panel" />
  </section>
{:else if $gameStore.problems.length > 0}
  <button
    type="button"
    class="panel reopen"
    aria-label={`Show the information panel (${$gameStore.problems.length} ${$gameStore.problems.length === 1 ? 'message' : 'messages'})`}
    title="Show the information panel"
    data-testid="info-open"
    use:draggable={{ id: 'info' }}
    onclick={() => updateLayout({ infoOpen: true })}
  >
    <span aria-hidden="true">ℹ</span> Info
    <span class="count" aria-hidden="true">{$gameStore.problems.length}</span>
  </button>
{/if}

<style>
  .info,
  .reopen {
    position: absolute;
    /* Above the view options in the corner, clear of the middle of the map being built on. */
    right: 12px;
    bottom: 84px;
  }
  .info {
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: min(26em, calc(100% - 24px));
    max-height: min(24em, calc(100% - 220px));
    padding: 8px 10px;
    font-size: 13px;
  }
  header,
  footer {
    display: flex;
    gap: 6px;
    align-items: center;
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 14px;
  }
  .close {
    display: grid;
    place-items: center;
    min-width: 28px;
    min-height: 28px;
    padding: 0;
    font-size: 18px;
    line-height: 1;
  }
  .empty {
    margin: 0;
    color: var(--text-muted);
  }
  .list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
    margin: 0;
    padding: 0;
    overflow-y: auto;
    list-style: none;
  }
  .entry {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 6px 8px;
    border: 1px solid var(--panel-border);
    border-radius: 6px;
    background: var(--surface-raised);
  }
  .entry.newest {
    border-color: var(--danger);
  }
  .icon {
    font-size: 16px;
  }
  .text {
    flex: 1;
  }
  h3 {
    margin: 0 0 2px;
    font-size: 13px;
  }
  p {
    margin: 0;
  }
  .problem {
    color: var(--danger);
  }
  .tip {
    margin-top: 4px;
  }
  small {
    display: block;
    margin-top: 2px;
    color: var(--text-muted);
  }
  .dismiss {
    min-width: 28px;
    min-height: 28px;
    padding: 0;
  }
  footer {
    justify-content: space-between;
    flex-wrap: wrap;
    border-top: 1px solid var(--panel-border);
    padding-top: 6px;
    font-size: 12px;
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
    cursor: pointer;
  }
  .reopen {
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
  .count {
    min-width: 1.5em;
    padding: 0 5px;
    border-radius: 9px;
    background: var(--danger);
    color: var(--on-danger);
    font-size: 12px;
    font-weight: 700;
    text-align: center;
  }
</style>
