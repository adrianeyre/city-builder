<script lang="ts">
  /**
   * The tool menu: a full-height panel docked to the left edge, laid out like the side sheets
   * (the City menu, Settings). Down its left runs a rail of groups as tabs; beside it, also full
   * height, the chosen group's tools are always shown, with what each one does and where it can
   * go. Picking a group switches the list; it never closes. At the foot of the list, a card shows
   * the tool in hand: its options, what the drag would cost, and why it cannot build where the
   * cursor is, with how to fix that.
   *
   * The rest of the HUD makes room for the panel (see `dock`), so it never covers the top bar or
   * the view options. Its × hides it (the tool keys still work) and a Tools button brings it back;
   * that is remembered between visits. The list can be made wider by its right edge. On a narrow
   * screen only the rail takes room; the list lies over the map beside it.
   */
  import { getGame } from './context';
  import { shortcutFor } from '../input/keymap';
  import { lockedReason } from '../sim/commands';
  import { isPlaceableName } from '../sim/placeables';
  import BridgePicker from './BridgePicker.svelte';
  import ToolIcon from './ToolIcon.svelte';
  import { TUTORIAL_STEPS } from './tutorial';
  import { formatMoney } from './format';
  import { tipFor } from './guidance';
  import { groupOf, TOOL_BUTTONS, TOOL_GROUPS, type ToolGroupId } from './tools';
  import { isNetworkTool, isZoneTool, type Tool } from './store';
  import { Density, type GameMode } from '../sim/world';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { dock, layout, updateLayout } from './layout';

  const game = getGame();
  const gameStore = game.store;
  const uid = $props.id();
  /** The tool the first-city guide is pointing at, if it is running. */
  const guided = $derived(
    TUTORIAL_STEPS.find((step) => step.id === $gameStore.tutorial)?.tool ?? null,
  );
  const guidedGroup = $derived(guided ? groupOf(guided)?.id : undefined);
  const currentGroup = $derived(groupOf($gameStore.tool)?.id);
  const current = $derived(TOOL_BUTTONS.get($gameStore.tool));
  const tip = $derived($gameStore.toolHint ? tipFor($gameStore.tool, $gameStore.toolHint) : null);

  /** The group whose tools are shown: always one. */
  let shown: ToolGroupId = $state(TOOL_GROUPS[0]!.id);
  // It follows the tool in hand (picked by a key, say) and the tool the guide points at.
  $effect(() => {
    if (currentGroup) shown = currentGroup;
  });
  $effect(() => {
    if (guidedGroup) shown = guidedGroup;
  });

  let tabs: HTMLButtonElement[] = $state([]);
  let railWidth = $state(0);
  let panelWidth = $state(0);

  /** Narrow screens: the list lies over the map, so only the rail takes room. */
  const NARROW = '(max-width: 40rem)';
  let narrow = $state(typeof matchMedia === 'function' && matchMedia(NARROW).matches);
  $effect(() => {
    if (typeof matchMedia !== 'function') return;
    const query = matchMedia(NARROW);
    const update = (): void => {
      narrow = query.matches;
    };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  });

  // Open, the panel takes the left edge of the HUD; the rest of the HUD makes room.
  $effect(() => {
    const width = $layout.toolsOpen ? (narrow ? railWidth : panelWidth) : 0;
    dock.set({ left: width, right: 0 });
  });
  $effect(() => () => dock.set({ left: 0, right: 0 }));

  function setToolsOpen(value: boolean): void {
    updateLayout({ toolsOpen: value });
  }

  /** Why a tool is locked (Leisure venues before their population milestone), or null. */
  function locked(tool: Tool, population: number, mode: GameMode): string | null {
    return isPlaceableName(tool) ? lockedReason(tool, population, mode) : null;
  }

  /** The arrow keys move along the group tabs, wrapping round; Home and End go to the ends. */
  function onTabKeydown(event: KeyboardEvent, index: number): void {
    const last = TOOL_GROUPS.length - 1;
    let next: number;
    switch (event.key) {
      case 'ArrowDown':
        next = index === last ? 0 : index + 1;
        break;
      case 'ArrowUp':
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
    shown = TOOL_GROUPS[next]!.id;
    tabs[next]?.focus();
  }
</script>

{#if !$layout.toolsOpen}
  <button
    type="button"
    class="panel reopen"
    aria-label="Show the tools"
    title="Show the tool menu"
    data-testid="tools-open"
    onclick={() => setToolsOpen(true)}
  >
    <span aria-hidden="true">🧰</span> Tools
  </button>
{:else}
  <div class="palette" bind:offsetWidth={panelWidth} data-testid="tool-palette">
    <nav class="rail" aria-label="Tools" bind:offsetWidth={railWidth} data-testid="tool-groups">
      <div class="rail-head">
        <button
          type="button"
          class="head-button close"
          aria-label="Hide the tools"
          title="Hide the tool menu (tool keys still work)"
          data-testid="tools-close"
          onclick={() => setToolsOpen(false)}
        >
          <span aria-hidden="true">×</span>
        </button>
      </div>
      <div class="tabs" role="tablist" aria-label="Tool groups" aria-orientation="vertical">
        {#each TOOL_GROUPS as g, k (g.id)}
          {@const holding = currentGroup === g.id}
          <button
            bind:this={tabs[k]}
            type="button"
            role="tab"
            id={`${uid}-tab-${g.id}`}
            class="group"
            class:holding
            class:guided={guidedGroup === g.id}
            aria-selected={shown === g.id}
            aria-controls={`tool-menu-${g.id}`}
            tabindex={shown === g.id ? 0 : -1}
            title={`${g.name}: ${g.blurb}`}
            data-testid={`tool-group-${g.id}`}
            onclick={() => (shown = g.id)}
            onkeydown={(event) => onTabKeydown(event, k)}
          >
            <span class="icon">
              {#if holding && current}
                <ToolIcon name={current.tool} emoji={current.icon} size={38} />
              {:else}
                <ToolIcon name={g.iconTool} emoji={g.icon} size={38} />
              {/if}
            </span>
            <span class="short">{g.short}</span>
          </button>
        {/each}
      </div>
      <button
        type="button"
        class="group underground"
        class:holding={$gameStore.underground}
        aria-pressed={$gameStore.underground}
        title={`Underground view (${shortcutFor('toggleUnderground')}): see and lay water pipes, power cables and road and rail tunnels. The bulldozer then clears only those`}
        data-testid="underground-toggle"
        onclick={() => game.toggleUnderground()}
      >
        <span class="icon"><ToolIcon name="underground" emoji="🕳" size={38} /></span>
        <span class="short">Under&shy;ground</span>
      </button>
    </nav>

    <div
      class="drawer"
      data-testid="tool-drawer"
      use:resizable={{ id: 'tools-drawer', axis: 'width' }}
    >
      <!-- Every group's list is here, hidden but the shown one's, so each tab controls its own. -->
      {#each TOOL_GROUPS as g (g.id)}
        <div
          class="menu"
          id={`tool-menu-${g.id}`}
          role="tabpanel"
          aria-labelledby={`${uid}-tab-${g.id}`}
          tabindex="0"
          hidden={shown !== g.id}
          data-testid={`tool-menu-${g.id}`}
        >
          <div class="menu-head">
            <span class="mark" aria-hidden="true">
              <ToolIcon name={g.iconTool} emoji={g.icon} size={30} />
            </span>
            <div>
              <h2>{g.name}</h2>
              <p class="blurb">{g.blurb}</p>
            </div>
          </div>
          {#each g.tools as t (t.tool)}
            {@const lock = locked(t.tool, $gameStore.population, $gameStore.mode)}
            <button
              type="button"
              class="tool"
              class:active={$gameStore.tool === t.tool}
              class:guided={guided === t.tool}
              class:locked={lock !== null}
              aria-pressed={$gameStore.tool === t.tool}
              aria-describedby={`desc-${t.tool}`}
              data-testid={`tool-${t.tool}`}
              onclick={() => game.setTool(t.tool)}
            >
              <span class="icon" class:dim={lock !== null}>
                <ToolIcon name={t.tool} emoji={t.icon} size={56} lazy />
                {#if lock}
                  <span class="padlock" aria-hidden="true">🔒</span>
                {/if}
              </span>
              <span class="text">
                <span class="label">
                  {t.label}
                  {#if shortcutFor(t.action)}
                    <kbd>{shortcutFor(t.action)}</kbd>
                  {/if}
                </span>
                <span class="desc" id={`desc-${t.tool}`}>
                  {#if lock}
                    <span class="lock" data-testid={`lock-${t.tool}`}>{lock}</span>.&nbsp;
                  {/if}
                  {t.hint}
                </span>
              </span>
            </button>
          {/each}
        </div>
      {/each}

      <section class="status" aria-label="Current tool" data-testid="tool-status">
        {#if current}
          <p class="current">
            <span class="icon">
              <ToolIcon name={current.tool} emoji={current.icon} size={40} />
            </span>
            <strong>{current.label}</strong>
            {#if $gameStore.underground}
              <span class="badge">underground</span>
            {/if}
          </p>
        {/if}
        {#if isNetworkTool($gameStore.tool)}
          <BridgePicker network={$gameStore.tool} />
        {/if}
        {#if isZoneTool($gameStore.tool)}
          <label
            class="density"
            title="Paint high-density zones: more people and jobs, but more crime, fire risk and pollution. They grow only where land value is high enough"
          >
            <input
              type="checkbox"
              checked={$gameStore.density === Density.High}
              data-testid="high-density"
              onchange={(event) =>
                game.setDensity(event.currentTarget.checked ? Density.High : Density.Low)}
            />
            High density
          </label>
        {/if}
        {#if $gameStore.toolCost !== null}
          <p class="cost" data-testid="tool-cost">
            Cost {formatMoney($gameStore.toolCost)}
            {#if $gameStore.toolCost > $gameStore.funds && $gameStore.tool !== 'bulldoze'}
              <span class="free">(more than the city's funds)</span>
            {/if}
          </p>
        {/if}
        {#if $gameStore.toolHint}
          <p class="hint" role="status" data-testid="tool-hint">{$gameStore.toolHint}</p>
          {#if tip}
            <p class="tip" data-testid="tool-tip"><span aria-hidden="true">💡</span> {tip}</p>
          {/if}
        {/if}
      </section>
      <ResizeGrip what="the tool list" />
    </div>
  </div>
{/if}

<style>
  /*
   * Docked to the left edge, full height, just outside the HUD (which makes room for it: see
   * `dock`). It has the side sheets' surface, border and tab style.
   */
  .palette {
    position: absolute;
    top: 0;
    bottom: 0;
    right: 100%;
    display: flex;
    pointer-events: auto;
    background: var(--surface);
    color: var(--text);
    border-inline-end: 1px solid var(--panel-border-strong);
    box-shadow: var(--elevation-mid);
  }
  /* While the menu is hidden, its Tools button waits in the bottom-left corner of the map. */
  .reopen {
    position: absolute;
    left: 12px;
    bottom: 12px;
    z-index: 1;
    display: flex;
    gap: 6px;
    align-items: center;
    min-height: 36px;
    padding: 6px 12px;
    font: inherit;
    font-size: 14px;
    color: inherit;
    cursor: pointer;
  }

  /* The rail of groups, like the sheets' tab column. */
  .rail {
    display: flex;
    flex-direction: column;
    gap: 2px;
    /*
     * Wide enough for the longest group name ("Landmarks", in the shown tab's heavier weight) on one
     * line, with room for a scrollbar when the groups overflow a short window; "Under-ground" breaks
     * at its soft hyphen.
     */
    width: 7.2em;
    padding: 8px 6px;
    overflow-y: auto;
    scrollbar-width: thin;
    min-height: 0;
    border-inline-end: 1px solid var(--panel-border);
    background: var(--panel-bg);
  }
  .rail-head {
    display: flex;
    justify-content: flex-end;
  }
  .head-button {
    display: grid;
    place-items: center;
    min-width: 28px;
    min-height: 28px;
    padding: 0;
    border-color: transparent;
    background: transparent;
    font-size: 20px;
    line-height: 1;
  }
  .tabs {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .group {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1px;
    padding: 4px 4px 5px;
    border-color: transparent;
    background: transparent;
    color: var(--text-muted);
    font-size: 12px;
    font-weight: 500;
    line-height: 1.15;
  }
  .group:hover:not(:disabled) {
    color: var(--text);
  }
  .group .icon {
    display: flex;
    justify-content: center;
    min-height: 38px;
  }
  /* The shown group: an accent bar as well as the colour change, so it is not colour alone. */
  .group[aria-selected='true'] {
    background: var(--control-bg);
    border-color: var(--panel-border);
    color: var(--text);
    font-weight: 650;
  }
  .group[aria-selected='true']::before {
    content: '';
    position: absolute;
    inset-block: 10px;
    inset-inline-start: -6px;
    inline-size: 3px;
    border-radius: 0 3px 3px 0;
    background: var(--accent);
  }
  /* The group of the tool in hand, while another is shown. */
  .group.holding:not([aria-selected='true']) {
    border-color: var(--accent);
  }
  .underground {
    margin-top: auto;
    border-color: var(--panel-border);
  }
  .underground.holding {
    background: var(--tint-info);
    border-color: var(--accent);
    color: var(--text);
  }
  /* Names break only between words or at a soft hyphen, never inside a word ("Landm-arks"). */
  .short {
    max-width: 100%;
    text-align: center;
    hyphens: manual;
    overflow-wrap: normal;
  }

  /* The shown group's tools, full height, with the card for the tool in hand at its foot. */
  .drawer {
    display: flex;
    flex-direction: column;
    width: 22em;
    min-height: 0;
  }
  .menu {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .menu[hidden] {
    display: none;
  }
  .menu:focus-visible {
    outline-offset: -3px;
  }
  .menu-head {
    display: flex;
    gap: 10px;
    align-items: center;
    padding-bottom: 8px;
    margin-bottom: 2px;
    border-bottom: 1px solid var(--panel-border);
  }
  .mark {
    display: inline-grid;
    place-items: center;
    flex: none;
    inline-size: 40px;
    block-size: 40px;
    border-radius: var(--radius-md);
    background: var(--tint-info);
  }
  h2 {
    margin: 0;
    font-size: 1.15rem;
    line-height: 1.3;
  }
  .blurb {
    margin: 0;
    font-size: 12px;
    color: var(--text-muted);
  }
  .tool {
    display: flex;
    gap: 8px;
    align-items: center;
    justify-content: flex-start;
    text-align: left;
    padding: 6px 8px;
  }
  .tool .icon {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 56px;
    height: 56px;
    flex: none;
    border-radius: 6px;
    background: var(--control-bg);
  }
  .tool .icon.dim :global(.tool-icon) {
    filter: grayscale(0.85) opacity(0.6);
  }
  .padlock {
    position: absolute;
    right: -2px;
    bottom: -2px;
    font-size: 15px;
  }
  /*
   * The tool in hand: a tinted card with an accent bar, keeping the normal text colours. A solid
   * accent fill left the muted description and the shortcut unreadable, and hover swapped the fill
   * for a translucent one under dark text. Text, muted text and danger are all 4.5:1 on the tint
   * (tests/ui/contrast.test.ts).
   */
  .tool.active,
  .tool.active:hover:not(:disabled) {
    background: var(--tint-info);
    color: var(--text);
    border-color: var(--accent);
    box-shadow: inset 4px 0 0 var(--accent);
  }
  .tool.active .label {
    color: var(--text);
  }
  .tool.active kbd {
    border-color: var(--accent);
  }
  .text {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .label {
    font-weight: 600;
  }
  .desc {
    font-size: 12px;
    color: var(--text-muted);
  }
  .lock {
    color: var(--danger);
  }
  .locked {
    opacity: 0.85;
  }
  .guided {
    outline: 3px solid var(--guide);
    outline-offset: 1px;
  }
  kbd {
    font-family: inherit;
    font-size: 11px;
    font-weight: 400;
    border: 1px solid var(--panel-border-strong);
    border-radius: 4px;
    padding: 0 4px;
    margin-left: 4px;
  }
  .status {
    flex: none;
    max-height: 45%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--panel-border);
    background: var(--panel-bg);
    font-size: 13px;
  }
  .status:empty {
    display: none;
  }
  .current {
    display: flex;
    gap: 6px;
    align-items: center;
    margin: 0;
  }
  .badge {
    font-size: 11px;
    padding: 0 6px;
    border-radius: 8px;
    background: var(--tint-info);
  }
  .hint {
    margin: 0;
    font-size: 12px;
    color: var(--danger);
  }
  .tip {
    margin: 0;
    font-size: 12px;
  }
  .cost {
    margin: 0;
    font-size: 12px;
  }
  .density {
    display: flex;
    gap: 6px;
    align-items: center;
    font-size: 13px;
    cursor: pointer;
  }
  .free {
    color: var(--text-muted);
  }

  /* Narrow screens: only the rail takes room; the list lies over the map beside it. */
  @media (max-width: 40rem) {
    /* Above the other panels, so the list is never covered by the view options. */
    .palette {
      z-index: 4;
    }
    .drawer {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 100%;
      width: min(18em, calc(100vw - 7.2em - 24px));
      background: var(--surface);
      border-inline-end: 1px solid var(--panel-border-strong);
      box-shadow: var(--elevation-mid);
    }
  }
</style>
