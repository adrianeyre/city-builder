<script lang="ts" module>
  import type { IconName } from './lineIcons';

  /** One tab of a sheet. */
  export interface SheetSection<Id extends string = string> {
    readonly id: Id;
    /** The tab's short label. */
    readonly label: string;
    /** The heading and the dialog's accessible name while it is shown; the label by default. */
    readonly title?: string;
    /** The close button's accessible name while it is shown. */
    readonly closeLabel: string;
    readonly icon: IconName;
    /** A count shown on the tab (urgent advice, say); none when 0 or missing. */
    readonly badge?: number;
    /** What the badge counts, for screen readers ("urgent"). */
    readonly badgeLabel?: string;
  }
</script>

<script lang="ts" generics="Id extends string">
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';

  /**
   * A side sheet: a native modal <dialog> docked to the right edge, with its sections as tabs down
   * its side. It replaces a stack of separate centred modals, so the player moves between related
   * panels (the budget, then the advisors) without closing one and finding the button for the
   * next, and the map stays in view beside it. On a narrow screen it fills the screen and the tabs
   * run across the top.
   *
   * As a modal, the rest of the page is inert while it is open (so the map's keyboard shortcuts
   * wait), focus moves to the close button on opening and back to the control that opened it on
   * closing, and Esc, either close button or a click on the backdrop closes it. Its accessible
   * name is the shown section's heading, so "Budget" is announced as the Budget dialog.
   */
  interface Props {
    open: boolean;
    sections: readonly SheetSection<Id>[];
    active: Id;
    /** The tab list's accessible name ("City menu"). */
    navLabel: string;
    onselect: (id: Id) => void;
    onclose: () => void;
    /** The shown section's content. */
    children: Snippet;
    testid?: string;
    /**
     * Whether the content is made afresh for each tab (the default, so each starts at its top).
     * Off, it stays and only learns the new tab (the Explorer editor keeps its 3D preview).
     */
    rekey?: boolean;
  }

  let {
    open,
    sections,
    active,
    navLabel,
    onselect,
    onclose,
    children,
    testid,
    rekey = true,
  }: Props = $props();

  const uid = $props.id();
  const titleId = `${uid}-title`;
  const tabId = (id: string): string => `${uid}-tab-${id}`;
  const panelId = `${uid}-panel`;

  const current = $derived(sections.find((s) => s.id === active) ?? sections[0]!);

  let dialog: HTMLDialogElement | undefined = $state();
  let closeButton: HTMLButtonElement | undefined = $state();
  let tabs: HTMLButtonElement[] = $state([]);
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

  /** Arrow keys move along the tabs (either axis, as they run down or across), wrapping round. */
  function onTabKeydown(event: KeyboardEvent, index: number): void {
    const last = sections.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowRight':
        next = index === last ? 0 : index + 1;
        break;
      case 'ArrowUp':
      case 'ArrowLeft':
        next = index === 0 ? last : index - 1;
        break;
      case 'Home':
        next = 0;
        break;
      case 'End':
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    onselect(sections[next]!.id);
    tabs[next]?.focus();
  }
</script>

<!-- The backdrop click is a pointer shortcut; Esc and two buttons close it from the keyboard. -->
<dialog
  bind:this={dialog}
  class="sheet"
  aria-labelledby={titleId}
  data-testid={testid}
  oncancel={(event) => {
    event.preventDefault();
    onclose();
  }}
  onclick={(event) => {
    if (event.target === event.currentTarget) onclose();
  }}
>
  {#if open}
    <div class="sheet__header">
      <span class="sheet__mark" aria-hidden="true"><Icon name={current.icon} size={20} /></span>
      <h2 id={titleId}>{current.title ?? current.label}</h2>
      <button
        bind:this={closeButton}
        type="button"
        class="sheet__x"
        aria-label={current.closeLabel}
        onclick={onclose}
      >
        <Icon name="close" size={22} />
      </button>
    </div>
    <div class="sheet__main">
      <div class="sheet__tabs" role="tablist" aria-label={navLabel} aria-orientation="vertical">
        {#each sections as section, k (section.id)}
          <button
            bind:this={tabs[k]}
            type="button"
            role="tab"
            id={tabId(section.id)}
            class="sheet__tab"
            aria-selected={section.id === current.id}
            aria-controls={panelId}
            tabindex={section.id === current.id ? 0 : -1}
            data-testid={`sheet-tab-${section.id}`}
            onclick={() => onselect(section.id)}
            onkeydown={(event) => onTabKeydown(event, k)}
          >
            <Icon name={section.icon} />
            <span class="sheet__label">{section.label}</span>
            {#if section.badge}
              <span class="sheet__badge">
                {section.badge}<span class="visually-hidden"> {section.badgeLabel ?? ''}</span>
              </span>
            {/if}
          </button>
        {/each}
      </div>
      <!-- Focusable, so long content can be scrolled with the keyboard (WCAG 2.1.1). -->
      <div
        class="sheet__body"
        role="tabpanel"
        id={panelId}
        aria-labelledby={tabId(current.id)}
        tabindex="0"
      >
        {#if rekey}
          {#key current.id}
            <div class="sheet__content">{@render children()}</div>
          {/key}
        {:else}
          <div class="sheet__content">{@render children()}</div>
        {/if}
      </div>
    </div>
    <div class="sheet__footer">
      <button type="button" class="sheet__close" onclick={onclose}>Close</button>
    </div>
  {/if}
</dialog>

<style>
  .sheet {
    /* The HUD around the map ignores the pointer; a dialog opened from it must not. */
    pointer-events: auto;
    position: fixed;
    inset: 0 0 0 auto;
    inline-size: min(var(--sheet-width, 46rem), 100vw);
    max-inline-size: 100vw;
    block-size: 100dvh;
    max-block-size: 100dvh;
    margin: 0;
    padding: 0;
    /* Clip, not hidden: a hidden box can still be scrolled by script (scrollIntoView, say), which
       would slide the header off the top and lift the footer and its Close button up the screen. */
    overflow: clip;
    border: 0;
    border-inline-start: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-lg) 0 0 var(--radius-lg);
    background: var(--surface);
    color: var(--text);
    box-shadow: var(--elevation-high);
    zoom: var(--ui-scale, 1);
  }

  .sheet[open] {
    display: flex;
    flex-direction: column;
  }

  /* Lighter than a centred modal's: the map beside the sheet stays readable. */
  .sheet::backdrop {
    background: color-mix(in srgb, var(--backdrop) 55%, transparent);
  }

  @media (prefers-reduced-motion: no-preference) {
    .sheet[open] {
      animation: sheet-in var(--motion-enter) var(--ease-out);
    }
    .sheet[open]::backdrop {
      animation: fade-in var(--motion-enter) ease-out;
    }
    .sheet__content {
      animation: fade-in var(--motion-fast) ease-out;
    }
  }

  @keyframes sheet-in {
    from {
      transform: translateX(24px);
      opacity: 0;
    }
  }

  @keyframes fade-in {
    from {
      opacity: 0;
    }
  }

  .sheet__header {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 12px 12px 20px;
    border-block-end: 1px solid var(--panel-border);
  }

  .sheet__mark {
    display: inline-grid;
    place-items: center;
    inline-size: 36px;
    block-size: 36px;
    border-radius: var(--radius-md);
    background: var(--tint-info);
    color: var(--accent);
  }

  .sheet__header h2 {
    flex: 1;
    margin: 0;
    font-size: 1.3rem;
    line-height: 1.3;
    letter-spacing: -0.01em;
  }

  .sheet__x {
    display: inline-grid;
    place-items: center;
    inline-size: 44px;
    block-size: 44px;
    padding: 0;
    border-color: transparent;
    background: transparent;
  }

  .sheet__main {
    flex: 1;
    min-block-size: 0;
    display: grid;
    grid-template-columns: 11.5rem 1fr;
  }

  .sheet__tabs {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px 8px;
    border-inline-end: 1px solid var(--panel-border);
    background: var(--panel-bg);
    overflow-y: auto;
  }

  .sheet__tab {
    position: relative;
    display: flex;
    align-items: center;
    gap: 10px;
    min-block-size: 44px;
    padding: 0 12px;
    border-color: transparent;
    background: transparent;
    color: var(--text-muted);
    text-align: start;
    font-weight: 500;
  }

  .sheet__tab:hover:not(:disabled) {
    color: var(--text);
  }

  /* The shown tab: an accent bar as well as the colour change, so it is not colour alone. */
  .sheet__tab[aria-selected='true'] {
    background: var(--control-bg);
    border-color: var(--panel-border);
    color: var(--text);
    font-weight: 650;
  }

  .sheet__tab[aria-selected='true']::before {
    content: '';
    position: absolute;
    inset-block: 10px;
    inset-inline-start: -8px;
    inline-size: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--accent);
  }

  .sheet__tab[aria-selected='true'] :global(.icon) {
    color: var(--accent);
  }

  .sheet__label {
    flex: 1;
  }

  .sheet__badge {
    min-inline-size: 1.5em;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--danger);
    color: var(--on-danger);
    font-size: 12px;
    font-weight: 700;
    line-height: 1.5;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .sheet__body {
    /* The space above the content; a sticky bar inside can pull itself up over it to sit flush. */
    --sheet-body-inset: 4px;
    min-block-size: 0;
    overflow: auto;
    overscroll-behavior: contain;
    padding: var(--sheet-body-inset) 24px 24px;
  }

  .sheet__body:focus-visible {
    outline-offset: -3px;
  }

  .sheet__footer {
    display: flex;
    justify-content: flex-end;
    padding: 10px 16px;
    border-block-start: 1px solid var(--panel-border);
  }

  .sheet__close {
    min-block-size: 44px;
    padding: 0 22px;
    font-weight: 600;
  }

  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  /* Narrow screens: the sheet fills the screen and the tabs wrap across its top. */
  @media (max-width: 40rem) {
    .sheet {
      inline-size: 100vw;
      border-radius: 0;
      border: 0;
    }
    .sheet__main {
      grid-template-columns: 1fr;
      grid-template-rows: auto 1fr;
    }
    .sheet__tabs {
      flex-direction: row;
      flex-wrap: wrap;
      padding: 8px;
      border-inline-end: 0;
      border-block-end: 1px solid var(--panel-border);
    }
    .sheet__tab {
      flex: 1 1 auto;
      justify-content: center;
      padding: 0 10px;
    }
    .sheet__label {
      flex: none;
    }
    .sheet__tab[aria-selected='true']::before {
      inset-block: auto -9px;
      inset-inline: 10px;
      inline-size: auto;
      block-size: 3px;
      border-radius: 3px 3px 0 0;
    }
    .sheet__body {
      padding: var(--sheet-body-inset) 16px 20px;
    }
  }
</style>
