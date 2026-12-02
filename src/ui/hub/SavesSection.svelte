<script lang="ts">
  import { getGame } from '../context';
  import { isAutosave, orderSlots, savedAtText, slotSummary } from '../saves';
  import { SAVE_FILE_EXTENSION } from '../../save/file';
  import Icon from '../Icon.svelte';

  const game = getGame();
  const gameStore = game.store;
  const nameId = $props.id();

  let name = $state('');
  let fileInput: HTMLInputElement | undefined = $state();
  let confirmDelete: string | null = $state(null);
  /** Whether Share was pressed here, so its result (or the link, without a clipboard) shows. */
  let shared = $state(false);
  const slots = $derived(orderSlots($gameStore.slots));

  async function save(event: SubmitEvent): Promise<void> {
    event.preventDefault();
    if (await game.saveToSlot(name)) name = '';
  }

  async function importChosen(): Promise<void> {
    const file = fileInput?.files?.[0];
    if (file) await game.importFile(file);
    if (fileInput) fileInput.value = '';
  }
</script>

<div class="card start">
  <p class="note">
    Start afresh on a new map, or take on a Scenario. This city is seed {$gameStore.seed},
    {$gameStore.size}×{$gameStore.size}: save it first to come back to it.
  </p>
  <button type="button" data-testid="new-city" onclick={() => game.newCity()}>
    <Icon name="newCity" size={16} /> New city…
  </button>
</div>

<form class="new card" onsubmit={save}>
  <label for={nameId}>Save this city as</label>
  <div class="row">
    <input
      id={nameId}
      type="text"
      maxlength="60"
      placeholder="My city"
      bind:value={name}
      data-testid="save-name"
    />
    <button type="submit" class="primary" disabled={$gameStore.saving} data-testid="save-new">
      Save
    </button>
  </div>
</form>

{#if $gameStore.saveError}
  <p class="error" role="alert" data-testid="save-error">{$gameStore.saveError}</p>
{/if}

<h3 class="card-title">Saved cities</h3>
{#if slots.length === 0}
  <p class="empty">No saved cities in this browser yet.</p>
{:else}
  <ul class="slots" data-testid="save-slots">
    {#each slots as slot (slot.id)}
      <li data-testid="save-slot">
        <div class="info">
          <strong>{slot.name}</strong>
          {#if isAutosave(slot)}<span class="tag">Autosave</span>{/if}
          <span class="meta">{slotSummary(slot)}</span>
          <span class="meta">
            Saved {savedAtText(slot)} · seed {slot.seed}, {slot.size}×{slot.size}
          </span>
        </div>
        <div class="actions">
          <button
            type="button"
            disabled={$gameStore.saving}
            aria-label={`Load ${slot.name}`}
            data-testid="load-slot"
            onclick={() => game.loadSlot(slot.id)}
          >
            Load
          </button>
          {#if !isAutosave(slot)}
            <button
              type="button"
              disabled={$gameStore.saving}
              aria-label={`Overwrite ${slot.name} with this city`}
              onclick={() => game.saveToSlot(slot.name, slot.id)}
            >
              Overwrite
            </button>
            {#if confirmDelete === slot.id}
              <button
                type="button"
                class="danger"
                aria-label={`Really delete ${slot.name}`}
                onclick={() => {
                  confirmDelete = null;
                  void game.deleteSlot(slot.id);
                }}
              >
                Really delete
              </button>
            {:else}
              <button
                type="button"
                aria-label={`Delete ${slot.name}`}
                onclick={() => (confirmDelete = slot.id)}
              >
                Delete
              </button>
            {/if}
          {/if}
        </div>
      </li>
    {/each}
  </ul>
{/if}

<h3 class="card-title">Files</h3>
<p class="note">
  Browser storage can be cleared. Export a city to keep it safe or share it, and import it here
  later.
</p>
<div class="row">
  <button
    type="button"
    disabled={$gameStore.saving}
    data-testid="export"
    onclick={() => game.exportFile()}
  >
    Export to a file
  </button>
  <button
    type="button"
    disabled={$gameStore.saving}
    data-testid="import"
    onclick={() => fileInput?.click()}
  >
    Import a file…
  </button>
  <input
    bind:this={fileInput}
    class="file"
    type="file"
    accept={`${SAVE_FILE_EXTENSION},.json,.gz,application/gzip,application/json`}
    tabindex="-1"
    aria-hidden="true"
    data-testid="import-file"
    onchange={importChosen}
  />
</div>

<h3 class="card-title">Share this map</h3>
<div class="card share">
  <p class="note">
    Seed <strong data-testid="seed-info">{$gameStore.seed}</strong> · {$gameStore.size}×{$gameStore.size}.
    A link opens this city's starting map (seed, size and mode), not your buildings.
  </p>
  <button
    type="button"
    data-testid="share"
    onclick={async () => {
      await game.share();
      shared = true;
    }}
  >
    <Icon name="share" size={16} /> Copy a share link
  </button>
  <p class="share-status" role="status">
    {shared ? ($gameStore.saveStatus ?? '') : ''}
  </p>
</div>

<style>
  .new label {
    display: block;
    margin-bottom: 6px;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .new {
    margin-block-start: 12px;
  }
  .new label {
    font-weight: 600;
  }
  .row input[type='text'] {
    flex: 1;
    min-inline-size: 10em;
    min-block-size: 44px;
  }
  .start,
  .share {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
  }
  .start .note,
  .share .note {
    flex: 1 1 16rem;
    margin: 0;
  }
  .share-status {
    flex-basis: 100%;
    margin: 0;
    overflow-wrap: anywhere;
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .start button,
  .share button {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  button {
    min-block-size: 44px;
  }
  .slots {
    list-style: none;
    margin: 0;
    padding: 0;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius-md);
    background: var(--panel-bg);
  }
  .slots li {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    padding: 10px 14px;
  }
  .slots li + li {
    border-block-start: 1px solid var(--panel-border);
  }
  .info {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-inline-size: 14em;
  }
  .note {
    margin: 0 0 8px;
  }
  .empty {
    margin: 0;
    padding: 14px;
    border: 1px dashed var(--panel-border-strong);
    border-radius: var(--radius-md);
    text-align: center;
  }
  .meta,
  .note,
  .empty {
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .tag {
    align-self: flex-start;
    font-size: 0.75rem;
    padding: 0 6px;
    border-radius: 4px;
    background: var(--surface-raised);
  }
  .actions {
    display: flex;
    gap: 6px;
  }
  .danger,
  .error {
    color: var(--danger);
  }
  .file {
    display: none;
  }
</style>
