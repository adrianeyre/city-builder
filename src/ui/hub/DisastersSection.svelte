<script lang="ts">
  import { getGame } from '../context';
  import { DISASTER_IDS, DISASTER_TYPES, FLOOD, OUTAGE } from '../../data/disasters';
  import { formatMoney } from '../format';

  const game = getGame();
  const gameStore = game.store;

  const PHASES = { warning: 'Warning', impact: 'Under way', recovery: 'Recovering' } as const;
  const TIPS = {
    fire: 'Fire stations put fires out; bulldozing a gap stops one spreading.',
    flood: `Flood walls (${formatMoney(FLOOD.wallCostPerTile)} a tile) hold water back; high ground stays dry.`,
    outage: `Repair a failed plant from the query panel for ${formatMoney(OUTAGE.repairCost)}, or build a second plant.`,
    monster: 'It walks across the map and wrecks what it treads on. Keep money aside to rebuild.',
  } as const;
</script>

<p class="section-lead">
  Every disaster gives a warning, then strikes, then the city recovers and clears the rubble. Its
  tiles keep their zones, so the city grows back.
</p>
<fieldset class="card">
  <legend>Random disasters</legend>
  <label>
    <input
      type="checkbox"
      checked={$gameStore.options.disasters}
      data-testid="disasters-random"
      onchange={(e) =>
        game.setDisasterOptions({
          disasters: e.currentTarget.checked,
          monster: $gameStore.options.monster,
        })}
    />
    Fires, floods and power outages happen now and then
  </label>
  <label>
    <input
      type="checkbox"
      checked={$gameStore.options.monster}
      data-testid="disasters-monster"
      onchange={(e) =>
        game.setDisasterOptions({
          disasters: $gameStore.options.disasters,
          monster: e.currentTarget.checked,
        })}
    />
    The chaos monster can visit (with random disasters on)
  </label>
</fieldset>

{#if $gameStore.disasters.length > 0}
  <h3 class="card-title">Under way</h3>
  <ul class="active" aria-live="polite">
    {#each $gameStore.disasters as d (d.id)}
      <li>
        <strong>{DISASTER_TYPES[d.type].name}</strong>: {PHASES[d.phase]}
        <button type="button" onclick={() => game.showMe({ x: d.x, y: d.y })}>Show me</button>
      </li>
    {/each}
  </ul>
{/if}

<h3 class="card-title">Start one now</h3>
<p class="note">
  To practise recovering. Each needs something to hit: buildings for a fire, low land by water for a
  flood, a power plant for an outage.
</p>
<ul class="start">
  {#each DISASTER_IDS as id (id)}
    <li>
      <button
        type="button"
        data-testid={`start-${id}`}
        disabled={$gameStore.bankrupt || $gameStore.disasters.some((d) => d.type === id)}
        onclick={() => {
          game.startDisaster(id);
          game.closeDialog();
        }}
      >
        {DISASTER_TYPES[id].name}
      </button>
      <span class="tip">{TIPS[id]}</span>
    </li>
  {/each}
</ul>

<style>
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  label {
    display: flex;
    gap: 8px;
    align-items: baseline;
    min-block-size: 32px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  li {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .active li {
    justify-content: space-between;
    padding: 8px 12px;
    border: 1px solid var(--panel-border);
    border-inline-start: 4px solid var(--danger);
    border-radius: var(--radius-md);
  }
  .start {
    gap: 0;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius-md);
    background: var(--panel-bg);
  }
  .start li {
    flex-wrap: nowrap;
    gap: 14px;
    padding: 10px 14px;
  }
  .start li + li {
    border-block-start: 1px solid var(--panel-border);
  }
  .start button {
    flex: none;
    min-inline-size: 8.5em;
    min-block-size: 44px;
  }
  .tip {
    color: var(--text-muted);
    font-size: 0.9rem;
    line-height: 1.4;
  }
  @media (max-width: 30rem) {
    .start li {
      flex-wrap: wrap;
    }
  }
  .note {
    margin: 0 0 8px;
    color: var(--text-muted);
    font-size: 0.9rem;
  }
</style>
