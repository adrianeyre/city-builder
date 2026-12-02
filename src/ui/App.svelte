<script lang="ts">
  import { getGame } from './context';
  import TopBar from './TopBar.svelte';
  import ToolPalette from './ToolPalette.svelte';
  import ViewOptions from './ViewOptions.svelte';
  import QueryPanel from './QueryPanel.svelte';
  import NotificationsFeed from './NotificationsFeed.svelte';
  import HeatmapLegend from './HeatmapLegend.svelte';
  import ContinueDialog from './ContinueDialog.svelte';
  import BankruptDialog from './BankruptDialog.svelte';
  import ImportDialog from './ImportDialog.svelte';
  import CityMenu from './hub/CityMenu.svelte';
  import GoalsPanel from './GoalsPanel.svelte';
  import TutorialGuide from './TutorialGuide.svelte';
  import CursorHint from './CursorHint.svelte';
  import InfoPanel from './InfoPanel.svelte';
  import IntroPage from './IntroPage.svelte';
  // Explore's HUD and the Explorer panel load only when they are first needed (ADR-0014).
  const exploreOverlay = () => import('./ExploreOverlay.svelte');
  const explorerPanel = () => import('./ExplorerPanel.svelte');
  import { dock } from './layout';

  const game = getGame();
  const gameStore = game.store;

  // The map starts where the docked tool menu ends, so the menu never covers any of it. The dock
  // is in the HUD's own pixels, which the interface size scales.
  $effect(() => {
    const world = document.getElementById('world');
    if (!world) return;
    const left = $dock.left * ($gameStore.settings.uiScale / 100);
    world.style.left = left ? `${left}px` : '';
  });
</script>

<div
  class="hud"
  class:hidden={$gameStore.scene === 'reference'}
  style:--dock-left={$dock.left && !$gameStore.explore ? `${$dock.left}px` : null}
  style:--dock-right={$dock.right && !$gameStore.explore ? `${$dock.right}px` : null}
>
  {#if $gameStore.explore}
    <!-- Explore has the screen: its own HUD only (ADR-0014). -->
    {#await exploreOverlay() then { default: ExploreOverlay }}
      <ExploreOverlay />
    {/await}
  {:else if $gameStore.scene === 'reference'}
    <!-- The reference city scene draws the map only, for screenshot tests. -->
    {#if $gameStore.referenceReady}
      <span class="visually-hidden" data-testid="reference-ready">Reference city ready</span>
    {/if}
  {:else if $gameStore.scene === 'depth'}
    <div class="panel banner" role="status">
      Depth-sorting test scene (dev only). Move the cursor behind buildings; toggle see-through with
      <kbd>T</kbd>.
    </div>
  {:else}
    <TopBar />
    <ToolPalette />
    <QueryPanel />
    <NotificationsFeed />
    <HeatmapLegend />
    <CityMenu />
    <ContinueDialog />
    <BankruptDialog />
    <ImportDialog />
    <GoalsPanel />
    <TutorialGuide />
    <InfoPanel />
    <CursorHint />
    <IntroPage />
    {#if $gameStore.dropActive}
      <div class="drop" aria-hidden="true">Drop a .citybuilder file to import the city</div>
    {/if}
  {/if}
  {#if $gameStore.scene !== 'reference' && !$gameStore.explore}
    <ViewOptions />
  {/if}
  {#if $gameStore.explorerPanel}
    {#await explorerPanel() then { default: ExplorerPanel }}
      <ExplorerPanel />
    {/await}
  {/if}
  {#if $gameStore.error}
    <div class="panel error" role="alert">{$gameStore.error}</div>
  {:else if !$gameStore.ready}
    <div class="panel loading" role="status">Generating city…</div>
  {/if}
</div>

<style>
  .hud {
    position: absolute;
    /* The docked tool menu sits in the room left at its edge (see ToolPalette's dock). */
    inset: 0 var(--dock-right, 0px) 0 var(--dock-left, 0px);
    pointer-events: none;
    /* The interface size setting (PRD §7: scalable UI). The map itself is never scaled. */
    zoom: var(--ui-scale, 1);
  }
  .drop {
    position: absolute;
    inset: 24px;
    display: grid;
    place-items: center;
    border: 3px dashed var(--accent);
    border-radius: 16px;
    background: var(--panel-bg);
    color: var(--text);
    font-size: 20px;
    font-weight: 600;
  }
  .visually-hidden {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  .hud :global(.panel) {
    pointer-events: auto;
    background: var(--panel-bg);
    color: var(--panel-fg);
    border: 1px solid var(--panel-border);
    border-radius: var(--radius-lg);
    box-shadow: var(--elevation-mid);
    backdrop-filter: blur(8px);
  }
  .banner {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    padding: 8px 14px;
    font-size: 14px;
  }
  .loading,
  .error {
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    padding: 14px 20px;
  }
  .error {
    color: var(--danger);
  }
  kbd {
    font-family: inherit;
    border: 1px solid var(--panel-border);
    border-radius: 4px;
    padding: 0 4px;
  }
</style>
