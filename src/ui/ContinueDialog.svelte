<script lang="ts">
  import { getGame } from './context';
  import ModalDialog from './ModalDialog.svelte';
  import { savedAtText, slotSummary } from './saves';
  import { AUTOSAVE_ID } from '../save/storage';

  const game = getGame();
  const gameStore = game.store;
  const autosave = $derived($gameStore.slots.find((s) => s.id === AUTOSAVE_ID));
</script>

<ModalDialog
  open={$gameStore.dialog === 'continue' && autosave !== undefined}
  title="Welcome back"
  closeLabel="Start a new city"
  onclose={() => game.closeDialog()}
>
  {#if autosave}
    <p>Your last city was saved automatically.</p>
    <p class="summary">{slotSummary(autosave)}</p>
    <p class="meta">
      Saved {savedAtText(autosave)} · seed {autosave.seed}, {autosave.size}×{autosave.size}
    </p>
    {#if $gameStore.saveError}
      <p class="error" role="alert">{$gameStore.saveError}</p>
    {/if}
    <div class="row">
      <button
        type="button"
        class="primary"
        disabled={$gameStore.saving}
        data-testid="continue-city"
        onclick={() => game.loadSlot(AUTOSAVE_ID)}
      >
        Continue this city
      </button>
      <button type="button" data-testid="start-new-city" onclick={() => game.closeDialog()}>
        Start a new city
      </button>
    </div>
    <p class="meta">A new city keeps this autosave until it autosaves itself.</p>
  {/if}
</ModalDialog>

<style>
  .summary {
    font-weight: 600;
  }
  .meta {
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  button {
    min-block-size: 44px;
    padding: 0 16px;
  }
  .primary {
    font-weight: 600;
  }
  .error {
    color: var(--danger);
  }
</style>
