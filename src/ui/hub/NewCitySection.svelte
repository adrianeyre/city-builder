<script lang="ts">
  import { getGame } from '../context';
  import { MAP_SIZES, type MapSize } from '../../sim/balance';
  import { SCENARIOS } from '../../data/scenarios';
  import { goalText } from '../goals';
  import { GameMode, NEW_CITY_OPTIONS } from '../../sim/world';
  import { toSeed } from '../../sim/rng';

  const game = getGame();
  const id = $props.id();

  let tab: 'free' | 'scenario' = $state('free');
  let mode: GameMode = $state(GameMode.Standard);
  let size: MapSize = $state(128);
  let seedText = $state('');
  let disasters = $state(NEW_CITY_OPTIONS.disasters);
  let monster = $state(NEW_CITY_OPTIONS.monster);
  let planned = $state(false);
  let scenario = $state(SCENARIOS[0]!.id);

  const seedValid = $derived(seedText.trim() === '' || /^\d{1,10}$/.test(seedText.trim()));

  function start(): void {
    if (tab === 'scenario') {
      game.startScenario(scenario);
      return;
    }
    if (!seedValid) return;
    const seed =
      seedText.trim() === ''
        ? toSeed(Date.now() ^ (Math.random() * 0x7fffffff))
        : toSeed(Number(seedText.trim()));
    game.startCity({ seed, size, mode, options: { disasters, monster }, planned });
  }
</script>

<p class="section-lead">Start afresh on a new map, or take on a Scenario with goals to meet.</p>
<div class="tabs choices" role="radiogroup" aria-label="Kind of city">
  <label class="choice">
    <input type="radio" name={`${id}-tab`} value="free" bind:group={tab} />
    Free city
  </label>
  <label class="choice">
    <input
      type="radio"
      name={`${id}-tab`}
      value="scenario"
      bind:group={tab}
      data-testid="new-city-scenario-tab"
    />
    Scenario
  </label>
</div>

{#if tab === 'free'}
  <fieldset class="card">
    <legend>Mode</legend>
    <div class="choices">
      <label class="choice">
        <input type="radio" name={`${id}-mode`} value={GameMode.Standard} bind:group={mode} />
        <span class="choice__text">
          <strong>Standard</strong>
          <span class="choice__hint">A budget, debt and bankruptcy.</span>
        </span>
      </label>
      <label class="choice">
        <input
          type="radio"
          name={`${id}-mode`}
          value={GameMode.Sandbox}
          bind:group={mode}
          data-testid="new-city-sandbox"
        />
        <span class="choice__text">
          <strong>Sandbox</strong>
          <span class="choice__hint">Unlimited money, no bankruptcy, everything unlocked.</span>
        </span>
      </label>
    </div>
  </fieldset>

  <fieldset class="card">
    <legend>Map</legend>
    <div class="choices sizes">
      {#each MAP_SIZES as s (s)}
        <label class="choice">
          <input type="radio" name={`${id}-size`} value={s} bind:group={size} />
          {s}×{s}
        </label>
      {/each}
    </div>
    <label class="seed">
      Seed (blank for a random map)
      <input
        type="text"
        inputmode="numeric"
        autocomplete="off"
        bind:value={seedText}
        aria-invalid={!seedValid}
        aria-describedby={`${id}-seed-help`}
        data-testid="new-city-seed"
      />
    </label>
    <p id={`${id}-seed-help`} class="note" class:error={!seedValid}>
      {seedValid
        ? 'The same seed always gives the same starting map.'
        : 'A seed is a whole number of up to 10 digits.'}
    </p>
  </fieldset>

  <fieldset class="card">
    <legend>Layout</legend>
    <label>
      <input
        type="checkbox"
        bind:checked={planned}
        aria-describedby={`${id}-planned-help`}
        data-testid="new-city-create"
      />
      Create City
    </label>
    <p id={`${id}-planned-help`} class="note">
      Lays out a whole working city for you from the seed: roads, rail and stations, every zone,
      power, water, services and a few parks and landmarks. The zones start empty and grow as usual.
    </p>
  </fieldset>

  <fieldset class="card">
    <legend>Disasters</legend>
    <label>
      <input type="checkbox" bind:checked={disasters} data-testid="new-city-disasters" />
      Random disasters (fire, flood, power outages)
    </label>
    <label>
      <input type="checkbox" bind:checked={monster} data-testid="new-city-monster" />
      The chaos monster can visit
    </label>
  </fieldset>
{:else}
  <div class="scenarios" role="radiogroup" aria-label="Scenarios">
    {#each SCENARIOS as s (s.id)}
      <div class="scenario">
        <label class="choice">
          <input
            type="radio"
            name={`${id}-scenario`}
            value={s.id}
            bind:group={scenario}
            data-testid={`scenario-${s.id}`}
          />
          <span>
            <strong>{s.name}</strong>
            <span class="note">{s.description}</span>
            <span class="goals">
              Goals: {s.goals.map((g) => goalText(g.kind, g.target)).join('; ')}, within {Math.round(
                s.months / 12,
              )} years.
            </span>
          </span>
        </label>
      </div>
    {/each}
  </div>
{/if}

<div class="actions">
  <button
    type="button"
    class="primary"
    disabled={tab === 'free' && !seedValid}
    data-testid="new-city-start"
    onclick={start}
  >
    {tab === 'scenario' ? 'Start the scenario' : 'Found the city'}
  </button>
  <p class="note">This city is not saved automatically before you leave it.</p>
</div>

<style>
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  label {
    display: flex;
    gap: 8px;
    align-items: baseline;
    min-block-size: 32px;
  }
  .tabs {
    margin-block-end: 12px;
  }
  .sizes {
    --choice-min: 6.5rem;
  }
  .seed {
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
  }
  .seed input {
    min-block-size: 40px;
    max-inline-size: 16em;
  }
  .note {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .error {
    color: var(--danger);
  }
  .scenarios {
    margin: 12px 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .scenarios span {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .goals {
    font-size: 0.9rem;
  }
  .actions {
    display: flex;
    gap: 12px;
    align-items: center;
    flex-wrap: wrap;
    margin-block-start: 8px;
  }
  .primary {
    min-block-size: 44px;
    padding: 0 20px;
    font-weight: 600;
  }
</style>
