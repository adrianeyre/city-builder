<script lang="ts">
  import { getGame } from './context';
  import ModalDialog from './ModalDialog.svelte';
  import { formatDate, formatMoney } from './format';

  const game = getGame();
  const gameStore = game.store;
</script>

<ModalDialog
  open={$gameStore.dialog === 'import' && $gameStore.pendingImport !== null}
  title="Import this city?"
  closeLabel="Cancel the import"
  onclose={() => game.cancelImport()}
>
  {#if $gameStore.pendingImport}
    {@const p = $gameStore.pendingImport}
    <p>
      <strong>{p.fileName}</strong> holds a {p.size}×{p.size}
      {p.sandbox ? 'Sandbox' : 'Standard'} city from seed {p.seed}, on {formatDate(p.tick)}, with
      {p.sandbox ? 'unlimited funds' : `funds of ${formatMoney(p.funds)}`}.
    </p>
    <p>It replaces the city you are playing. Save that one first if you want to keep it.</p>
    {#if $gameStore.saveError}
      <p class="error" role="alert">{$gameStore.saveError}</p>
    {/if}
    <div class="row">
      <button
        type="button"
        class="primary"
        disabled={$gameStore.saving}
        data-testid="import-confirm"
        onclick={() => void game.confirmImport()}
      >
        Replace with this city
      </button>
      <button type="button" onclick={() => game.cancelImport()}>Keep the current city</button>
    </div>
  {/if}
</ModalDialog>

<style>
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
