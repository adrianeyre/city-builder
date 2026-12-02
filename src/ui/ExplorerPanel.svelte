<script lang="ts">
  import { getGame } from './context';
  import ExplorerEditor, { type ExplorerPart } from './ExplorerEditor.svelte';
  import Sheet, { type SheetSection } from './Sheet.svelte';

  /**
   * The Explorer panel (#110): the Explorer editor in a sheet of its own, with the Figure (and its
   * skin), hair, the face, each garment, accessories and the held item as tabs. Opened beside the Explorer pin, from the City menu, or with O in
   * Explore (the 3D scene stays frozen behind it).
   */
  const game = getGame();

  type SectionId = ExplorerPart;
  const SECTIONS: readonly SheetSection<SectionId>[] = [
    {
      id: 'figure',
      label: 'Figure',
      title: 'Explorer: Figure and skin',
      closeLabel: 'Close the Explorer panel',
      icon: 'figure',
    },
    {
      id: 'hair',
      label: 'Hair',
      title: 'Explorer: hair',
      closeLabel: 'Close the Explorer panel',
      icon: 'hair',
    },
    {
      id: 'face',
      label: 'Face',
      title: 'Explorer: face',
      closeLabel: 'Close the Explorer panel',
      icon: 'face',
    },
    {
      id: 'top',
      label: 'Top',
      title: 'Explorer: top',
      closeLabel: 'Close the Explorer panel',
      icon: 'top',
    },
    {
      id: 'bottom',
      label: 'Bottom',
      title: 'Explorer: bottom',
      closeLabel: 'Close the Explorer panel',
      icon: 'bottom',
    },
    {
      id: 'shoes',
      label: 'Shoes',
      title: 'Explorer: shoes',
      closeLabel: 'Close the Explorer panel',
      icon: 'shoes',
    },
    {
      id: 'headwear',
      label: 'Headwear',
      title: 'Explorer: headwear',
      closeLabel: 'Close the Explorer panel',
      icon: 'headwear',
    },
    {
      id: 'accessories',
      label: 'Accessories',
      title: 'Explorer: accessories',
      closeLabel: 'Close the Explorer panel',
      icon: 'accessories',
    },
    {
      id: 'held',
      label: 'In hand',
      title: 'Explorer: in hand',
      closeLabel: 'Close the Explorer panel',
      icon: 'held',
    },
  ];

  let active = $state<SectionId>('figure');

  let editor: ExplorerEditor | undefined = $state();

  function close(): void {
    game.closeExplorerPanel(editor?.finish());
  }
</script>

<Sheet
  open={true}
  sections={SECTIONS}
  {active}
  navLabel="Explorer"
  onselect={(id) => (active = id)}
  onclose={close}
  testid="explorer-panel"
  rekey={false}
>
  <ExplorerEditor bind:this={editor} {active} />
</Sheet>
