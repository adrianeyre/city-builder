<script lang="ts">
  import { getGame } from '../context';
  import Sheet, { type SheetSection } from '../Sheet.svelte';
  import { HUB_INFO, HUB_SECTIONS, isHubSection, type HubSection } from './sections';
  import OverviewSection from './OverviewSection.svelte';
  import AdvisorsSection from './AdvisorsSection.svelte';
  import BudgetSection from './BudgetSection.svelte';
  import DisastersSection from './DisastersSection.svelte';
  import SavesSection from './SavesSection.svelte';
  import NewCitySection from './NewCitySection.svelte';
  import SettingsSection from './SettingsSection.svelte';
  import ExplorerSection from './ExplorerSection.svelte';

  /**
   * The City menu: the overview, advisors, budget, disasters, saves, new city, the Explorer and settings as tabs of one
   * side sheet, with the map still in view beside it. Any of the HUD's buttons for them (or their
   * shortcuts) opens it at that tab.
   */
  const game = getGame();
  const gameStore = game.store;

  const open = $derived(isHubSection($gameStore.dialog));
  /** The last tab shown, kept while the menu is closed so it closes on what it showed. */
  let last: HubSection = $state('overview');
  $effect(() => {
    const dialog = $gameStore.dialog;
    if (isHubSection(dialog)) last = dialog;
  });
  const active = $derived(isHubSection($gameStore.dialog) ? $gameStore.dialog : last);

  const urgent = $derived($gameStore.advice.filter((a) => a.severity >= 80).length);
  const sections: SheetSection<HubSection>[] = $derived(
    HUB_SECTIONS.map((id) => ({
      id,
      ...HUB_INFO[id],
      ...(id === 'advisors' ? { badge: urgent, badgeLabel: 'urgent' } : {}),
    })),
  );
</script>

<Sheet
  {open}
  {sections}
  {active}
  navLabel="City menu"
  testid="city-menu"
  onselect={(id) => game.openDialog(id)}
  onclose={() => game.closeDialog()}
>
  {#if active === 'overview'}
    <OverviewSection />
  {:else if active === 'advisors'}
    <AdvisorsSection />
  {:else if active === 'budget'}
    <BudgetSection />
  {:else if active === 'disasters'}
    <DisastersSection />
  {:else if active === 'saves'}
    <SavesSection />
  {:else if active === 'newCity'}
    <NewCitySection />
  {:else if active === 'explorer'}
    <ExplorerSection />
  {:else}
    <SettingsSection />
  {/if}
</Sheet>
