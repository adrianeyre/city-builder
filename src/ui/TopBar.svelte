<script lang="ts">
  import { draggable } from './draggable';
  import DragGrip from './DragGrip.svelte';
  import ResizeGrip from './ResizeGrip.svelte';
  import { resizable } from './resizable';
  import { getGame } from './context';
  import { shortcutFor, type Action } from '../input/keymap';
  import { seasonAt, shiftSeason, type Speed } from '../sim/tick';
  import DemandBars from './DemandBars.svelte';
  import { formatCount, formatDate, formatMoney, formatNetwork, SEASON_NAMES } from './format';
  import { redoAvailable, undoAvailable } from './store';
  import { formatNet } from './budget';
  import { BANKRUPTCY } from '../sim/balance';
  import { budgetExpenses, budgetIncome, GameMode } from '../sim/world';
  import { DISASTER_TYPES } from '../data/disasters';
  import { tooltip } from './tooltip';
  import Icon from './Icon.svelte';
  import type { IconName } from './lineIcons';
  import type { HubSection } from './hub/sections';

  const game = getGame();
  const gameStore = game.store;

  const speeds: { speed: Speed; label: string; action: Action; title: string }[] = [
    { speed: 'paused', label: '', action: 'speedPaused', title: 'Pause' },
    { speed: '1x', label: '1x', action: 'speed1x', title: 'Normal speed' },
    { speed: '2x', label: '2x', action: 'speed2x', title: 'Double speed' },
    { speed: '4x', label: '4x', action: 'speed4x', title: 'Quadruple speed' },
  ];

  const net = $derived(
    budgetIncome($gameStore.projectedBudget) - budgetExpenses($gameStore.projectedBudget),
  );
  const monthsLeft = $derived(BANKRUPTCY.graceMonths - $gameStore.monthsInDebt + 1);

  const sandbox = $derived($gameStore.mode === GameMode.Sandbox);
  const urgent = $derived($gameStore.advice.filter((a) => a.severity >= 80).length);
  const striking = $derived($gameStore.disasters.find((d) => d.phase !== 'recovery') ?? null);

  const calendarSeason = $derived(seasonAt($gameStore.tick));
  const season = $derived(shiftSeason(calendarSeason, $gameStore.seasonShift));
  const nextSeasonName = $derived(SEASON_NAMES[shiftSeason(season, 1)]);

  /** The City menu's buttons; on a narrow screen they fold into one Menu button. */
  const menu: {
    section: HubSection;
    label: string;
    icon: IconName;
    testid: string;
    tip: string;
  }[] = [
    {
      section: 'overview',
      label: 'Overview',
      icon: 'overview',
      testid: 'open-overview',
      tip: 'Overview: the city at a glance, from its people and land to the zones it needs',
    },
    {
      section: 'advisors',
      label: 'Advisors',
      icon: 'advisors',
      testid: 'open-advisors',
      tip: `Advisors: the city's biggest problems and what to do (${shortcutFor('openAdvisors')})`,
    },
    {
      section: 'disasters',
      label: 'Disasters',
      icon: 'disasters',
      testid: 'open-disasters',
      tip: `Disasters: switch random ones on or off, or start one (${shortcutFor('openDisasters')})`,
    },
    {
      section: 'saves',
      label: 'Save / load',
      icon: 'saves',
      testid: 'open-saves',
      tip: `Save / load: save, load, export, import or share a city, or start a new one (${shortcutFor('openSaves')})`,
    },
    {
      section: 'settings',
      label: 'Settings',
      icon: 'settings',
      testid: 'open-settings',
      tip: `Settings: interface size, reduced motion, sound and keys (${shortcutFor('openSettings')})`,
    },
  ];

  function openSection(section: HubSection): void {
    if (section === 'saves') game.openSaves();
    else game.openDialog(section);
  }

  const undoHint = $derived(
    $gameStore.speed !== 'paused' ? 'pause first: each day commits your changes' : '',
  );
</script>

<header
  class="panel topbar"
  use:draggable={{ id: 'topbar' }}
  use:resizable={{ id: 'topbar', dragId: 'topbar' }}
>
  <DragGrip what="the top bar" />
  <div class="when">
    <div class="date" data-testid="date" aria-live="polite" use:tooltip={'Date in the city'}>
      {formatDate($gameStore.tick)}
    </div>
    <button
      type="button"
      class="season"
      class:shifted={$gameStore.seasonShift !== 0}
      data-testid="season"
      data-season={season}
      aria-label={`Season: ${SEASON_NAMES[season]}${$gameStore.seasonShift !== 0 ? ` (it is ${SEASON_NAMES[calendarSeason]} in the city)` : ''}. Show ${nextSeasonName}`}
      use:tooltip={$gameStore.seasonShift === 0
        ? `Season: the grass and trees change as the year turns. Click to see the city in ${nextSeasonName}`
        : `Showing ${SEASON_NAMES[season]}; it is ${SEASON_NAMES[calendarSeason]} in the city. Click for ${nextSeasonName}`}
      onclick={() => game.nextSeason()}
    >
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        {#if season === 'spring'}
          <g fill="currentColor">
            <circle cx="8" cy="4" r="2.6" /><circle cx="12" cy="7.5" r="2.6" />
            <circle cx="10.5" cy="12" r="2.6" /><circle cx="5.5" cy="12" r="2.6" />
            <circle cx="4" cy="7.5" r="2.6" />
          </g>
          <circle cx="8" cy="8.6" r="2" fill="var(--panel-bg)" />
        {:else if season === 'summer'}
          <circle cx="8" cy="8" r="3.4" fill="currentColor" />
          <g stroke="currentColor" stroke-width="1.6" stroke-linecap="round">
            <path
              d="M8 1v2M8 13v2M1 8h2M13 8h2M3 3l1.4 1.4M11.6 11.6 13 13M3 13l1.4-1.4M11.6 4.4 13 3"
            />
          </g>
        {:else if season === 'autumn'}
          <path
            fill="currentColor"
            d="M13.5 2.5C7 2.5 2.5 5.5 2.5 10.5c0 1 .2 1.8.6 2.5L1.5 14.6l.9.9 1.6-1.6c.7.4 1.5.6 2.5.6 5 0 7-5 7-12Z"
          />
        {:else}
          <g stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none">
            <path d="M8 1v14M2 4.5l12 7M2 11.5l12-7" />
            <path d="M6 2.5 8 4l2-1.5M6 13.5 8 12l2 1.5" />
          </g>
        {/if}
      </svg>
      <span>{SEASON_NAMES[season]}</span>
    </button>
  </div>

  <div class="group stats" role="group" aria-label="City">
    {#if sandbox}
      <button
        type="button"
        class="funds"
        use:tooltip={`Funds: unlimited in Sandbox, no bankruptcy. Open the budget (${shortcutFor('openBudget')})`}
        data-testid="funds"
        onclick={() => game.openBudget()}
      >
        <Icon name="funds" size={16} />
        <span class="visually-hidden">Funds</span>
        Unlimited
        <span class="mode" data-testid="mode">Sandbox</span>
      </button>
    {:else}
      <button
        type="button"
        class="funds"
        class:short={$gameStore.funds < 0}
        use:tooltip={`Funds: next month ${formatNet(net)} at ${$gameStore.taxRate}% tax. Open the budget (${shortcutFor('openBudget')})`}
        data-testid="funds"
        onclick={() => game.openBudget()}
      >
        <Icon name="funds" size={16} />
        <span class="visually-hidden">Funds</span>
        {formatMoney($gameStore.funds)}
        <span class="net" class:short={net < 0}>{formatNet(net)}</span>
        <span class="visually-hidden">next month. Open the budget</span>
      </button>
    {/if}
    {#if striking}
      <button
        type="button"
        class="warning"
        data-testid="disaster-alert"
        use:tooltip={`${DISASTER_TYPES[striking.type].name}: show where the disaster is`}
        onclick={() => game.showMe({ x: striking.x, y: striking.y })}
      >
        <Icon name="alert" size={14} />
        {DISASTER_TYPES[striking.type].name}{striking.phase === 'warning' ? ' warning' : '!'}
      </button>
    {/if}
    {#if $gameStore.bankrupt}
      <span
        class="warning"
        role="status"
        data-testid="debt-warning"
        use:tooltip={'Bankrupt: the city ran out of money'}
      >
        Bankrupt
      </span>
    {:else if $gameStore.monthsInDebt > 0}
      <span
        class="warning"
        role="status"
        data-testid="debt-warning"
        use:tooltip={'In debt: get funds above zero before the months run out, or the city goes bankrupt'}
      >
        In debt: {monthsLeft}
        {monthsLeft === 1 ? 'month' : 'months'} to recover
      </span>
    {/if}
    <span class="stat" use:tooltip={'Population: residents of every home'} data-testid="population">
      <Icon name="population" size={16} />
      {formatCount($gameStore.population)}
    </span>
    <span class="stat" use:tooltip={'Jobs: in shops and industry'} data-testid="jobs">
      <Icon name="jobs" size={16} />
      {formatCount($gameStore.jobs)}
    </span>
    <DemandBars />
    <span
      class="stat network"
      class:short={$gameStore.power.unserved > 0}
      use:tooltip={`Power: ${$gameStore.power.demand} used of ${$gameStore.power.supply} supplied${$gameStore.power.unserved > 0 ? `; ${$gameStore.power.unserved} buildings unpowered` : ''}`}
      data-testid="power"
    >
      <Icon name="power" size={16} />
      {formatNetwork($gameStore.power)}
    </span>
    <span
      class="stat network"
      class:short={$gameStore.water.unserved > 0}
      use:tooltip={`Water: ${$gameStore.water.demand} used of ${$gameStore.water.supply} supplied${$gameStore.water.unserved > 0 ? `; ${$gameStore.water.unserved} buildings without water` : ''}`}
      data-testid="water"
    >
      <Icon name="water" size={16} />
      {formatNetwork($gameStore.water)}
    </span>
  </div>

  <div class="segmented" role="group" aria-label="Speed">
    {#each speeds as s (s.speed)}
      <button
        type="button"
        class:active={$gameStore.speed === s.speed}
        aria-pressed={$gameStore.speed === s.speed}
        aria-label={s.speed === 'paused' ? s.title : undefined}
        use:tooltip={`${s.title} (${shortcutFor(s.action)})`}
        data-testid={`speed-${s.speed}`}
        onclick={() => game.setSpeed(s.speed)}
      >
        {#if s.speed === 'paused'}<Icon name="pause" size={14} />{:else}{s.label}{/if}
      </button>
    {/each}
  </div>

  <div class="group" role="group" aria-label="History">
    <button
      type="button"
      class="icon-button"
      disabled={!undoAvailable($gameStore)}
      use:tooltip={undoHint ? `Undo: ${undoHint}` : `Undo (${shortcutFor('undo')})`}
      data-testid="undo"
      onclick={() => game.undo()}
    >
      <Icon name="undo" />
      <span class="visually-hidden">Undo</span>
    </button>
    <button
      type="button"
      class="icon-button"
      disabled={!redoAvailable($gameStore)}
      use:tooltip={undoHint ? `Redo: ${undoHint}` : `Redo (${shortcutFor('redo')})`}
      data-testid="redo"
      onclick={() => game.redo()}
    >
      <Icon name="redo" />
      <span class="visually-hidden">Redo</span>
    </button>
  </div>

  <div class="end">
    {#if $gameStore.saveStatus}
      <span class="status" role="status" data-testid="save-status" use:tooltip={'Save status'}>
        {$gameStore.saveStatus}
      </span>
    {/if}
    <div class="group menu" role="group" aria-label="City menu">
      {#each menu as item (item.section)}
        <button
          type="button"
          class="menu-button"
          aria-haspopup="dialog"
          use:tooltip={item.tip}
          data-testid={item.testid}
          onclick={() => openSection(item.section)}
        >
          <Icon name={item.icon} />
          <span class="wide">{item.label}</span>
          {#if item.section === 'advisors' && urgent > 0}
            <span class="badge" aria-label={`${urgent} urgent`}>{urgent}</span>
          {/if}
        </button>
      {/each}
    </div>
    <!-- Narrow screens: the City menu's buttons fold into this one. -->
    <button
      type="button"
      class="menu-toggle"
      aria-haspopup="dialog"
      data-testid="open-menu"
      onclick={() => game.openPanel('advisors')}
    >
      <Icon name="menu" />
      <span>Menu</span>
      {#if urgent > 0}
        <span class="badge" aria-label={`${urgent} urgent`}>{urgent}</span>
      {/if}
    </button>
  </div>
  <ResizeGrip what="the top bar" />
</header>

<style>
  .topbar {
    position: absolute;
    top: 12px;
    left: 12px;
    right: 12px;
    display: flex;
    flex-wrap: wrap;
    gap: 8px 14px;
    align-items: center;
    padding: 6px 12px;
  }
  .when {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    min-width: 8.5em;
    line-height: 1.2;
  }
  .date {
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .season {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 24px;
    margin-inline-start: -6px;
    padding: 0 6px;
    border-color: transparent;
    background: transparent;
    font-size: 12px;
    color: var(--text-muted);
  }
  .season:hover:not(:disabled) {
    color: var(--text);
    background: var(--control-bg);
  }
  /* Showing another season than the calendar's: marked so it is not mistaken for the date. */
  .season.shifted {
    color: var(--text);
    border-color: var(--accent);
    border-style: dashed;
  }
  .season svg {
    color: var(--accent);
  }
  .group {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  .stats {
    gap: 14px;
    padding-inline: 14px;
    border-inline: 1px solid var(--panel-border);
    font-variant-numeric: tabular-nums;
  }
  .stat {
    display: inline-flex;
    gap: 5px;
    align-items: center;
    white-space: nowrap;
  }
  .stat :global(.icon) {
    color: var(--text-muted);
  }
  .short,
  .stat.short :global(.icon) {
    color: var(--danger);
  }
  .funds {
    white-space: nowrap;
    display: inline-flex;
    gap: 6px;
    align-items: center;
    min-height: 36px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .net {
    font-size: 12px;
    font-weight: 600;
    color: var(--success);
  }
  .net.short {
    color: var(--danger);
  }
  .mode {
    font-size: 12px;
    padding: 0 6px;
    border-radius: 4px;
    background: var(--tint-info);
  }
  .segmented {
    display: inline-flex;
    padding: 2px;
    border: 1px solid var(--panel-border-strong);
    border-radius: var(--radius-md);
    background: var(--control-bg);
  }
  .segmented button {
    display: inline-grid;
    place-items: center;
    min-width: 36px;
    min-height: 32px;
    padding: 0 8px;
    border-color: transparent;
    background: transparent;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }
  .segmented button.active,
  .segmented button.active:hover:not(:disabled) {
    background: var(--accent);
    color: var(--on-accent);
  }
  .segmented button:hover:not(:disabled):not(.active) {
    background: var(--control-hover);
  }
  .icon-button {
    display: inline-grid;
    place-items: center;
    min-width: 36px;
    min-height: 36px;
    padding: 0;
  }
  .end {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-left: auto;
    /* Clear of the resize corner below it (WCAG 2.2 target size). */
    margin-right: 14px;
  }
  .menu {
    gap: 2px;
    padding: 2px;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius-md);
  }
  .menu-button,
  .menu-toggle {
    position: relative;
    display: inline-flex;
    gap: 6px;
    align-items: center;
    min-width: 36px;
    min-height: 36px;
    padding: 0 9px;
  }
  .menu-button {
    border-color: transparent;
    background: transparent;
  }
  .menu-button:hover:not(:disabled) {
    background: var(--control-hover);
  }
  .menu-toggle {
    display: none;
    font-weight: 600;
  }
  .badge {
    min-inline-size: 1.4em;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--danger);
    color: var(--on-danger);
    font-size: 11px;
    font-weight: 700;
    line-height: 1.5;
    text-align: center;
  }
  .menu-button .badge {
    position: absolute;
    top: -4px;
    right: -4px;
  }
  .warning {
    display: inline-flex;
    gap: 4px;
    align-items: center;
    padding: 2px 8px;
    border-radius: var(--radius-sm);
    background: var(--tint-danger);
    color: var(--danger);
    font-weight: 600;
  }
  .status {
    max-width: 22em;
    overflow: hidden;
    color: var(--text-muted);
    font-size: 13px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  /* The menu's labels show when there is room; the names stay for screen readers. */
  @media (max-width: 1679px) {
    .wide {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  }
  /* Narrower: the City menu's buttons fold into one, and the stats lose their divider. */
  @media (max-width: 900px) {
    .menu {
      display: none;
    }
    .menu-toggle {
      display: inline-flex;
    }
    .stats {
      flex-wrap: wrap;
      gap: 8px 12px;
      padding-inline: 0;
      border-inline: 0;
    }
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
