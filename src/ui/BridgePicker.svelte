<script lang="ts">
  /**
   * The Bridge-type picker (#50) for the current network tool: every type of that network with its
   * maximum Span, cost and upkeep, plus the Level crossing switch for road and rail. Drags across
   * water or another network build a Bridge of the picked type.
   */
  import { getGame } from './context';
  import { shortcutFor } from '../input/keymap';
  import { BRIDGE_TYPES, bridgeIdsFor, type NetworkId } from '../data/transport';
  import { formatMoney } from './format';
  import { bridgeIconName } from './icons';
  import ToolIcon from './ToolIcon.svelte';

  interface Props {
    network: NetworkId;
  }

  const { network }: Props = $props();
  const game = getGame();
  const gameStore = game.store;
  const types = $derived(bridgeIdsFor(network).map((id) => BRIDGE_TYPES[id]));
</script>

<fieldset class="bridges" data-testid="bridge-picker">
  <legend>
    Bridge type
    <span class="keys">({shortcutFor('bridgePrevious')} {shortcutFor('bridgeNext')})</span>
  </legend>
  {#each types as type (type.id)}
    <label
      class="bridge"
      title={`${type.name}: spans up to ${type.maxSpan} tiles, ${formatMoney(type.costPerTile)} a tile, ${formatMoney(type.upkeepPerTile)} a tile a month${type.landmark ? '; a landmark that raises land value nearby' : ''}`}
    >
      <input
        type="radio"
        name={`bridge-${network}`}
        value={type.id}
        checked={$gameStore.bridges[network] === type.id}
        data-testid={`bridge-${type.id}`}
        onchange={() => game.setBridge(network, type.id)}
      />
      <ToolIcon name={bridgeIconName(type.id)} size={56} lazy />
      <span class="text">
        <span class="name">{type.name}{type.landmark ? ' ★' : ''}</span>
        <span class="span">Spans {type.maxSpan} tiles</span>
      </span>
    </label>
  {/each}
  {#if network !== 'motorway'}
    <label class="crossings" title={`Toggle (${shortcutFor('toggleLevelCrossings')})`}>
      <input
        type="checkbox"
        checked={$gameStore.levelCrossings}
        data-testid="level-crossings"
        onchange={() => game.toggleLevelCrossings()}
      />
      Level crossings
    </label>
  {/if}
</fieldset>

<style>
  .bridges {
    margin: 0;
    padding: 6px 8px;
    border: 1px solid var(--panel-border);
    border-radius: 6px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 12px;
  }
  legend {
    padding: 0 4px;
    font-weight: 600;
  }
  .keys {
    font-weight: normal;
    color: var(--text-muted);
  }
  label {
    display: flex;
    gap: 6px;
    align-items: center;
    min-height: 24px;
    cursor: pointer;
  }
  .bridge {
    padding: 2px 4px;
    border-radius: 6px;
    border: 1px solid transparent;
  }
  /* The picked type: the same tinted card as the tool in hand. */
  .bridge:has(input:checked) {
    background: var(--tint-info);
    border-color: var(--accent);
  }
  .text {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
    line-height: 1.25;
  }
  .name {
    font-weight: 600;
  }
  .span {
    color: var(--text-muted);
  }
  .crossings {
    border-top: 1px solid var(--panel-border);
    margin-top: 4px;
    padding-top: 4px;
  }
</style>
