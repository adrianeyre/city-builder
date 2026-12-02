<script lang="ts">
  import { onDestroy } from 'svelte';
  import ExplorerEditor, { type ExplorerPart } from '../ExplorerEditor.svelte';
  import Icon from '../Icon.svelte';
  import type { IconName } from '../lineIcons';

  /**
   * The City menu's Explorer tab: the same Explorer editor as the Explorer panel (Figure, Outfit,
   * a turning 3D preview and Random to try a look on), with the parts to choose as a row of
   * buttons above it, so the Explorer can be dressed from the map without opening Explore.
   */
  const PARTS: readonly { id: ExplorerPart; label: string; icon: IconName }[] = [
    { id: 'figure', label: 'Figure', icon: 'figure' },
    { id: 'hair', label: 'Hair', icon: 'hair' },
    { id: 'face', label: 'Face', icon: 'face' },
    { id: 'top', label: 'Top', icon: 'top' },
    { id: 'bottom', label: 'Bottom', icon: 'bottom' },
    { id: 'shoes', label: 'Shoes', icon: 'shoes' },
    { id: 'headwear', label: 'Headwear', icon: 'headwear' },
    { id: 'accessories', label: 'Accessories', icon: 'accessories' },
    { id: 'held', label: 'In hand', icon: 'held' },
  ];

  let part = $state<ExplorerPart>('figure');
  let editor: ExplorerEditor | undefined = $state();

  // Leaving the tab with a random look on trial discards it, as closing the panel does.
  onDestroy(() => editor?.finish());
</script>

<div class="parts" role="group" aria-label="Part of the Explorer to choose">
  {#each PARTS as p (p.id)}
    <button
      type="button"
      class="part"
      aria-pressed={part === p.id}
      onclick={() => (part = p.id)}
      data-testid={`explorer-part-${p.id}`}
    >
      <Icon name={p.icon} />
      <span>{p.label}</span>
    </button>
  {/each}
</div>
<ExplorerEditor bind:this={editor} active={part} />

<style>
  .parts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-block-end: 14px;
  }
  .part {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-block-size: 40px;
    padding: 0 12px;
    font-weight: 600;
  }
  .part[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
    border-color: transparent;
  }
</style>
