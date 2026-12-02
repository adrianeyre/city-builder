<script lang="ts">
  import { getGame } from '../context';
  import { ADVICE_LEVEL_NAMES, adviceLevel } from '../advice';
  import Icon from '../Icon.svelte';

  const game = getGame();
  const gameStore = game.store;

  function level(severity: number): string {
    return ADVICE_LEVEL_NAMES[adviceLevel(severity)];
  }

  const hidden = $derived($gameStore.adviceHidden);
  const hiddenNote = $derived(
    `${hidden} dismissed ${hidden === 1 ? 'notice is' : 'notices are'} hidden until ${hidden === 1 ? 'it gets' : 'they get'} worse.`,
  );
</script>

{#if $gameStore.advice.length === 0 && hidden === 0}
  <p class="section-lead" data-testid="advice-none">
    The advisors have nothing to worry about. The city is in good shape: keep it growing.
  </p>
{:else if $gameStore.advice.length === 0}
  <p class="section-lead" data-testid="advice-none">Nothing new from the advisors. {hiddenNote}</p>
{:else}
  <p class="section-lead">
    The city's biggest problems, most urgent first, updated every month.
    {#if hidden > 0}{hiddenNote}{/if}
  </p>
  <ol class="advice" data-testid="advice-list">
    {#each $gameStore.advice as a (a.topic)}
      <li class:urgent={a.severity >= 80} data-testid="advice">
        <button
          type="button"
          class="dismiss"
          data-testid="dismiss-advice"
          aria-label={`Dismiss: ${a.title}`}
          title="Dismiss until it gets worse"
          onclick={() => game.dismissAdvice(a.topic)}
        >
          <Icon name="close" size={16} />
        </button>
        <h3>{a.title} <span class="level">{level(a.severity)}</span></h3>
        <p>{a.message}</p>
        {#if a.tile >= 0}
          <button
            type="button"
            onclick={() => {
              const width = $gameStore.size;
              game.showMe({ x: a.tile % width, y: Math.floor(a.tile / width) });
              game.closeDialog();
            }}
          >
            Show me<span class="visually-hidden">: {a.title}</span>
          </button>
        {/if}
      </li>
    {/each}
  </ol>
{/if}

<style>
  .advice {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  li {
    position: relative;
    border: 1px solid var(--panel-border);
    border-inline-start: 4px solid var(--accent);
    border-radius: var(--radius-md);
    padding: 12px 14px;
    background: var(--panel-bg);
  }
  li.urgent {
    border-inline-start-color: var(--danger);
  }
  h3 {
    margin: 0 0 4px;
    /* Clear of the dismiss cross in the top-right corner. */
    padding-inline-end: 32px;
    font-size: 1rem;
    display: flex;
    gap: 8px;
    align-items: baseline;
  }
  .level {
    font-size: 0.8rem;
    font-weight: normal;
    color: var(--text-muted);
  }
  p {
    margin: 0 0 6px;
  }
  button {
    min-block-size: 36px;
  }
  .dismiss {
    position: absolute;
    inset-block-start: 6px;
    inset-inline-end: 6px;
    display: inline-grid;
    place-items: center;
    min-block-size: 32px;
    min-inline-size: 32px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    color: var(--text-muted);
  }
  .dismiss:hover:not(:disabled) {
    color: var(--text);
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
