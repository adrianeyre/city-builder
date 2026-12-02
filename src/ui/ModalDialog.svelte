<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  /**
   * A small centred modal <dialog> for a decision that needs an answer now (continue the last
   * city, bankruptcy, importing a file); the HUD's panels live in the City menu's side sheet
   * instead (see Sheet.svelte). The rest of the page is inert while it is open, focus moves to its
   * close button on opening and back to the control that opened it on closing, and Esc, the close
   * button, the Close button or a click on the backdrop closes it.
   */
  interface Props {
    open: boolean;
    title: string;
    closeLabel: string;
    onclose: () => void;
    children: Snippet;
  }

  let { open, title, closeLabel, onclose, children }: Props = $props();

  const titleId = $props.id();
  let dialog: HTMLDialogElement | undefined = $state();
  let closeButton: HTMLButtonElement | undefined = $state();
  let opener: HTMLElement | null = null;

  $effect(() => {
    if (!dialog) return;
    if (open && !dialog.open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
      closeButton?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
      opener?.focus();
      opener = null;
    }
  });
</script>

<!-- The backdrop click is a pointer shortcut; Esc and two buttons close it from the keyboard. -->
<dialog
  bind:this={dialog}
  class="modal"
  aria-labelledby={titleId}
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
  onclick={(event) => {
    if (event.target === event.currentTarget) onclose();
  }}
>
  {#if open}
    <div class="modal__header">
      <h2 id={titleId}>{title}</h2>
      <button
        bind:this={closeButton}
        type="button"
        class="icon-button"
        aria-label={closeLabel}
        onclick={onclose}
      >
        <Icon name="close" size={22} />
      </button>
    </div>
    <!-- Focusable, so the text can be scrolled with the keyboard (WCAG 2.1.1). -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
    <div class="modal__body" role="region" aria-labelledby={titleId} tabindex="0">
      {@render children()}
    </div>
    <div class="modal__footer">
      <button type="button" class="button" onclick={onclose}>Close</button>
    </div>
  {/if}
</dialog>

<style>
  .modal {
    /* The HUD around the map ignores the pointer; a dialog opened from it must not. */
    pointer-events: auto;
    inline-size: min(32rem, calc(100vw - 32px));
    max-inline-size: none;
    max-block-size: min(88dvh, 56rem);
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--elevation-high);
    zoom: var(--ui-scale, 1);
  }

  .modal[open] {
    display: flex;
    flex-direction: column;
  }

  .modal::backdrop {
    background: var(--backdrop);
  }

  @media (prefers-reduced-motion: no-preference) {
    .modal[open] {
      animation: modal-in var(--motion-enter) var(--ease-out);
    }
    .modal[open]::backdrop {
      animation: backdrop-in var(--motion-enter) ease-out;
    }
  }

  @keyframes modal-in {
    from {
      opacity: 0;
      transform: translateY(8px) scale(0.98);
    }
  }

  @keyframes backdrop-in {
    from {
      opacity: 0;
    }
  }

  .modal__header,
  .modal__footer {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px 12px 24px;
  }

  .modal__header {
    justify-content: space-between;
    border-block-end: 1px solid var(--panel-border);
  }

  .modal__header h2 {
    flex: 1;
    margin: 0;
    font-size: 1.25rem;
    line-height: 1.3;
  }

  .modal__body {
    flex: 1;
    min-block-size: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: 8px 24px 20px;
  }

  .modal__body:focus-visible {
    outline-offset: -3px;
  }

  .modal__footer {
    justify-content: flex-end;
    border-block-start: 1px solid var(--panel-border);
  }

  .icon-button {
    display: inline-grid;
    place-items: center;
    inline-size: 44px;
    block-size: 44px;
    padding: 0;
    border-color: transparent;
    background: transparent;
  }

  .button {
    min-block-size: 44px;
    padding: 0 20px;
    font-weight: 600;
  }
</style>
