<script lang="ts">
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { getGame } from './context';
  import { formatDate } from './format';

  const game = getGame();
  const gameStore = game.store;

  const ICONS = { info: 'ℹ', warning: '⚠', danger: '⛔' } as const;
  const SHOWN = 4;
  let expanded = $state(false);
  const shown = $derived(
    expanded ? $gameStore.notifications : $gameStore.notifications.slice(0, SHOWN),
  );
</script>

<!-- Announced politely: new problems are read out without interrupting the player. -->
<!-- Kept in the page while empty (only hidden visually), so the live region exists before the
     first notification arrives and screen readers announce it. -->
<section
  class="panel feed"
  class:empty={$gameStore.notifications.length === 0}
  aria-label="Notifications"
  data-testid="notifications"
  use:draggable={{ id: 'notifications' }}
  use:resizable={{ id: 'notifications', dragId: 'notifications' }}
>
  <div class="title">
    <DragGrip what="the notifications" />
    <h2>Notifications</h2>
  </div>
  <div class="live" role="log" aria-live="polite" aria-relevant="additions">
    {#each shown as n (n.id)}
      <article
        class={`note ${n.severity}`}
        class:spotlit={$gameStore.spotlit === n.id}
        data-testid="notification"
      >
        <span class="icon" aria-hidden="true">{ICONS[n.severity]}</span>
        <div class="text">
          <p>{n.message}</p>
          <small>{formatDate(n.tick)}</small>
        </div>
        <div class="actions">
          {#if n.tile}
            {@const tile = n.tile}
            <button
              type="button"
              data-testid="show-me"
              onclick={() => game.showMe(tile, n)}
              aria-label={`Show me: ${n.message}`}
            >
              Show me
            </button>
          {/if}
          <button
            type="button"
            class="dismiss"
            aria-label={`Dismiss: ${n.message}`}
            title="Dismiss"
            data-testid="dismiss-notification"
            onclick={() => game.dismissNotification(n.id)}
          >
            <span aria-hidden="true">✕</span>
          </button>
        </div>
      </article>
    {/each}
  </div>
  {#if $gameStore.notifications.length > SHOWN}
    <button type="button" class="more" onclick={() => (expanded = !expanded)}>
      {expanded ? 'Show fewer' : `Show all ${$gameStore.notifications.length}`}
    </button>
  {/if}
  {#if $gameStore.notifications.length > 0}
    <button type="button" class="more" onclick={() => game.clearNotifications()}>Clear all</button>
  {/if}
  <ResizeGrip what="the notifications" />
</section>

<style>
  .title {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .title h2 {
    margin: 0;
    font-size: 13px;
    color: var(--text-muted);
  }
  .feed {
    position: absolute;
    top: 84px;
    right: 12px;
    width: min(22em, calc(100% - 24px));
    max-height: 40%;
    overflow-y: auto;
    padding: 6px;
    font-size: 13px;
  }
  .feed.empty {
    width: 1px;
    height: 1px;
    padding: 0;
    border: 0;
    overflow: hidden;
    clip-path: inset(50%);
    pointer-events: none;
  }
  .note {
    display: flex;
    gap: 8px;
    align-items: flex-start;
    padding: 6px;
    border-radius: 8px;
  }
  .note + .note {
    margin-top: 4px;
  }
  .note.warning {
    background: var(--tint-warning);
  }
  .note.danger {
    background: var(--tint-danger);
  }
  .note.info {
    background: var(--tint-info);
  }
  /* The notification the map's spotlight belongs to. */
  .note.spotlit {
    outline: 2px solid var(--guide);
    outline-offset: -2px;
  }
  .icon {
    width: 1.2em;
    text-align: center;
  }
  .text {
    flex: 1;
  }
  .text p {
    margin: 0;
  }
  small {
    color: var(--text-muted);
  }
  .actions {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .actions button {
    font-size: 12px;
    padding: 2px 8px;
    min-height: 28px;
  }
  .dismiss {
    min-width: 28px;
  }
  .more {
    margin: 6px 4px 0 0;
    font-size: 12px;
  }
</style>
