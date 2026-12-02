<script lang="ts">
  import { getGame } from './context';
  import ModalDialog from './ModalDialog.svelte';
  import { BANKRUPTCY } from '../sim/balance';

  const game = getGame();
  const gameStore = game.store;
</script>

<ModalDialog
  open={$gameStore.dialog === 'bankrupt'}
  title="The city is bankrupt"
  closeLabel="Close"
  onclose={() => game.closeDialog()}
>
  <p>
    The city's funds stayed below zero for more than {BANKRUPTCY.graceMonths} months, so it can no longer
    pay its bills. Time has stopped and nothing more can be built.
  </p>
  <div class="row">
    <button
      type="button"
      class="primary"
      data-testid="bankrupt-load"
      onclick={() => game.openSaves()}
    >
      Load a save
    </button>
    <button type="button" data-testid="bankrupt-new" onclick={() => game.newCity()}>
      New city
    </button>
  </div>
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
</style>
