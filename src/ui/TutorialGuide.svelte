<script lang="ts">
  import { getGame } from './context';
  import { shortcutFor } from '../input/keymap';
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { tooltip } from './tooltip';
  import { TUTORIAL_STEPS } from './tutorial';

  /**
   * The first-city guide: a window over the map that walks a new player through their first town
   * step by step. It is not modal (the player builds while it is open). It is dragged by its title
   * bar, or moved with the arrow keys on its grip, like every other panel (`draggable.ts`, which
   * remembers where it was left), and it can be closed at any time.
   */
  const game = getGame();
  const gameStore = game.store;
  const titleId = $props.id();

  /** The step the city is on. */
  const currentId = $derived($gameStore.tutorial);
  const currentIndex = $derived(TUTORIAL_STEPS.findIndex((s) => s.id === currentId));
  /** A step the player went back to read, or null to show the current one. */
  let viewing: number | null = $state(null);
  const index = $derived(viewing !== null && viewing < currentIndex ? viewing : currentIndex);
  const step = $derived(index >= 0 ? TUTORIAL_STEPS[index]! : null);
  const isCurrent = $derived(index === currentIndex);
  const isLast = $derived(index === TUTORIAL_STEPS.length - 1);

  // Going back is only a look: when the city moves on, show the step it is on.
  // (Tracks the step id only: the store itself changes every day while the game runs.)
  $effect(() => {
    void currentId;
    viewing = null;
  });

  function onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    }
  }

  function close(): void {
    game.finishTutorial();
  }

  function next(): void {
    if (!step) return;
    if (!isCurrent) viewing = index + 1 < currentIndex ? index + 1 : null;
    // Moving on from the current step: done for an information step, skipped for a task.
    else game.acknowledgeTutorialStep(step.id);
  }

  function back(): void {
    if (index > 0) viewing = index - 1;
  }
</script>

{#if step}
  <!-- Escape closes the guide while focus is inside it. -->
  <div
    class="panel guide"
    role="dialog"
    aria-modal="false"
    tabindex="-1"
    aria-labelledby={titleId}
    data-testid="tutorial"
    onkeydown={onKeyDown}
    use:draggable={{ id: 'tutorial', handle: '.titlebar' }}
    use:resizable={{ id: 'tutorial', dragId: 'tutorial' }}
  >
    <!-- The title bar is the drag handle; the grip is its keyboard equivalent. -->
    <div class="titlebar" data-testid="tutorial-handle">
      <DragGrip what="the guide" />
      <h2 id={titleId}>Getting started</h2>
      <button
        type="button"
        class="close"
        aria-label="Close the guide"
        use:tooltip={'Close the guide (Esc). You can open it again from Settings'}
        data-testid="tutorial-close"
        onclick={close}
      >
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path d="M18 6 6 18M6 6l12 12" stroke="currentColor" stroke-width="2.2" fill="none" />
        </svg>
      </button>
    </div>

    <div class="body">
      <div class="progress">
        <span data-testid="tutorial-count">Step {index + 1} of {TUTORIAL_STEPS.length}</span>
        <ol class="dots" aria-hidden="true">
          {#each TUTORIAL_STEPS as s, i (s.id)}
            <li class:done={i < currentIndex} class:here={i === index}></li>
          {/each}
        </ol>
      </div>
      <h3 aria-live="polite" data-testid="tutorial-step">{step.title}</h3>
      {#each step.text as paragraph, i (i)}
        <p>{paragraph}</p>
      {/each}
      {#if !isCurrent}
        <p class="done-note">Done. Press Next to return to where you are.</p>
      {/if}

      {#if isCurrent && !step.info}
        <div class="actions">
          {#if step.tool}
            {@const tool = step.tool}
            <button type="button" class="primary" onclick={() => game.setTool(tool)}>
              Pick the tool{#if step.action}&nbsp;({shortcutFor(step.action)}){/if}
            </button>
          {:else}
            <button type="button" class="primary" onclick={() => game.setSpeed('1x')}>
              Play{#if step.action}&nbsp;({shortcutFor(step.action) || 'Space'}){/if}
            </button>
          {/if}
        </div>
      {/if}
    </div>

    <div class="footer">
      <button type="button" onclick={back} disabled={index === 0} data-testid="tutorial-back">
        Back
      </button>
      {#if isCurrent && step.info}
        <button type="button" class="primary" onclick={next} data-testid="tutorial-next">
          {isLast ? 'Finish' : 'Next'}
        </button>
      {:else if isCurrent}
        <button
          type="button"
          onclick={next}
          data-testid="tutorial-next"
          use:tooltip={'Skip this step and go on to the next'}
        >
          Skip step
        </button>
      {:else}
        <button type="button" class="primary" onclick={next} data-testid="tutorial-next">
          Next
        </button>
      {/if}
    </div>
    <ResizeGrip what="the guide" />
  </div>
{/if}

<style>
  .guide {
    position: absolute;
    /* Centred under the top bar, clear of the palette and the notifications. */
    left: 50%;
    top: 84px;
    transform: translateX(-50%);
    width: min(25em, calc(100% - 24px));
    max-height: calc(100% - 24px);
    display: flex;
    flex-direction: column;
    font-size: 14px;
    z-index: 5;
  }
  .titlebar {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 4px 4px 4px 6px;
    border-bottom: 1px solid var(--panel-border);
    cursor: grab;
    touch-action: none;
    user-select: none;
  }
  h2 {
    flex: 1;
    margin: 0;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.02em;
    color: var(--text-muted);
  }
  .close {
    display: inline-grid;
    place-items: center;
    min-inline-size: 32px;
    min-block-size: 32px;
    padding: 0;
    background: transparent;
    border-color: transparent;
  }
  .body {
    padding: 10px 14px 4px;
    overflow: auto;
  }
  .progress {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12px;
    color: var(--text-muted);
  }
  .dots {
    display: flex;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .dots li {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid var(--panel-border-strong);
  }
  .dots li.done {
    background: var(--accent);
    border-color: var(--accent);
  }
  .dots li.here {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  h3 {
    margin: 6px 0 4px;
    font-size: 16px;
  }
  p {
    margin: 0 0 8px;
    line-height: 1.45;
  }
  .done-note {
    font-size: 13px;
    color: var(--text-muted);
  }
  .actions {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
    margin-bottom: 6px;
  }
  .footer {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 14px 12px;
  }
  .actions button,
  .footer button {
    min-block-size: 40px;
    padding: 0 14px;
  }
  .primary {
    font-weight: 600;
  }
  .footer button:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
