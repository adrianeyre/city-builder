<script lang="ts">
  import { getGame } from '../context';
  import { DEMAND, TAX } from '../../sim/balance';
  import { SEASONS, seasonAt, shiftSeason, type Season } from '../../sim/tick';
  import Icon from '../Icon.svelte';
  import { formatCount, formatMonth } from '../format';
  import { tooltip } from '../tooltip';
  import { landNeeded, ZONE_KEYS, ZONE_NAMES } from '../overview';

  /**
   * The City menu's first tab: the city at a glance. Headline figures, the land the city wants
   * zoned next, how much of each zone has been built on, population and jobs over time, power and
   * water, the Buildings by kind and the living conditions in its homes, shops and factories.
   */
  const game = getGame();
  const gameStore = game.store;
  const uid = $props.id();

  // Re-read on every store update: each diff from the worker updates the store after the mirror
  // (the overview is cached against the mirror's version, so this is cheap between diffs).
  const overview = $derived.by(() => {
    const state = $gameStore;
    return state.ready ? game.cityOverview() : null;
  });

  const needed = $derived(landNeeded($gameStore.demand));
  const neededText = $derived.by(() => {
    const names = needed.map((k) => ZONE_NAMES[k].toLowerCase());
    if (names.length === 0) return 'No zone is in demand right now: let the city catch up.';
    if (names.length === 1) return `The city needs more ${names[0]} land.`;
    const last = names.at(-1)!;
    return `The city needs more ${names.slice(0, -1).join(', ')} and ${last} land, most of all ${names[0]}.`;
  });

  /** Demand as a share of half the track, signed. */
  function demandExtent(value: number): number {
    return Math.max(-100, Math.min(100, (value / DEMAND.max) * 100));
  }
  function demandWord(value: number): string {
    if (value > DEMAND.max * 0.5) return 'High demand';
    if (value > DEMAND.max * 0.1) return 'Some demand';
    if (value < -DEMAND.max * 0.1) return 'Too much';
    return 'Balanced';
  }

  const landMax = $derived(
    overview ? Math.max(1, ...ZONE_KEYS.map((k) => overview.land[k].zoned)) : 1,
  );
  const zonedTotal = $derived(
    overview ? ZONE_KEYS.reduce((sum, k) => sum + overview.land[k].zoned, 0) : 0,
  );
  const buildingMax = $derived(
    overview ? Math.max(1, ...overview.buildings.map((b) => b.count)) : 1,
  );

  const conditions = $derived(
    overview?.conditions
      ? [
          { label: 'Land value', value: overview.conditions.landValue, better: 'higher' },
          { label: 'Happiness', value: overview.conditions.happiness, better: 'higher' },
          { label: 'Pollution', value: overview.conditions.pollution, better: 'lower' },
          { label: 'Crime', value: overview.conditions.crime, better: 'lower' },
        ]
      : [],
  );

  const utilities = $derived([
    { key: 'power', label: 'Power', stats: $gameStore.power },
    { key: 'water', label: 'Water', stats: $gameStore.water },
  ]);
  function usage(stats: { supply: number; demand: number }): number {
    if (stats.supply === 0) return stats.demand > 0 ? 100 : 0;
    return Math.min(100, (stats.demand / stats.supply) * 100);
  }

  // The history chart, drawn in pixels at the width it is given so its text and lines stay crisp.
  const history = $derived($gameStore.history);
  let chartWidth = $state(0);
  const CHART_HEIGHT = 168;
  const PAD = { top: 12, right: 12, bottom: 24, left: 48 };
  let hoverIndex: number | null = $state(null);

  /** A round number at or above the largest value, so the top gridline reads cleanly. */
  function niceCeil(value: number): number {
    if (value <= 10) return 10;
    const step = 10 ** Math.floor(Math.log10(value));
    for (const m of [1, 2, 2.5, 5, 10]) if (m * step >= value) return m * step;
    return 10 * step;
  }

  const chart = $derived.by(() => {
    const plotW = Math.max(0, chartWidth - PAD.left - PAD.right);
    const plotH = CHART_HEIGHT - PAD.top - PAD.bottom;
    const top = niceCeil(Math.max(...history.map((s) => Math.max(s.population, s.jobs)), 0));
    const span = Math.max(1, history.length - 1);
    const x = (k: number): number => PAD.left + (k / span) * plotW;
    const y = (v: number): number => PAD.top + plotH - (v / top) * plotH;
    const line = (pick: (k: number) => number): string =>
      history
        .map((_, k) => `${k === 0 ? 'M' : 'L'}${x(k).toFixed(1)},${y(pick(k)).toFixed(1)}`)
        .join('');
    return {
      plotW,
      plotH,
      top,
      x,
      y,
      ticks: [0, top / 2, top],
      population: line((k) => history[k]!.population),
      jobs: line((k) => history[k]!.jobs),
    };
  });

  function onChartPointer(event: PointerEvent): void {
    if (history.length < 2 || chart.plotW <= 0) return;
    const rect = (event.currentTarget as Element).getBoundingClientRect();
    const px = event.clientX - rect.left - PAD.left;
    const k = Math.round((px / chart.plotW) * (history.length - 1));
    hoverIndex = Math.max(0, Math.min(history.length - 1, k));
  }

  const SEASON_NAMES: Readonly<Record<Season, string>> = {
    spring: 'Spring',
    summer: 'Summer',
    autumn: 'Autumn',
    winter: 'Winter',
  };
  const season = $derived(shiftSeason(seasonAt($gameStore.tick), $gameStore.seasonShift));
  const taxRate = $derived($gameStore.taxRate);

  function stepTax(by: number): void {
    const rate = Math.min(TAX.maxRate, Math.max(TAX.minRate, taxRate + by));
    if (rate !== taxRate) game.setTaxRate(rate);
  }

  /** The shown sample: the hovered month, or the latest. */
  const shown = $derived(
    history.length === 0
      ? null
      : history[Math.min(hoverIndex ?? history.length - 1, history.length - 1)]!,
  );
</script>

<p class="section-lead">The city at a glance, updated every day.</p>

<dl class="stats" data-testid="overview-stats">
  <div class="stat">
    <dt>Population</dt>
    <dd data-testid="overview-population">{formatCount($gameStore.population)}</dd>
  </div>
  <div class="stat">
    <dt>Jobs</dt>
    <dd data-testid="overview-jobs">{formatCount($gameStore.jobs)}</dd>
  </div>
  <div class="stat">
    <dt>Zoned tiles</dt>
    <dd data-testid="overview-zoned">{formatCount(zonedTotal)}</dd>
  </div>
</dl>

<section class="card controls" aria-labelledby={`${uid}-controls`} data-testid="overview-controls">
  <h3 class="card-title" id={`${uid}-controls`}>Taxes and season</h3>
  <div class="control-row">
    <span class="control-label" id={`${uid}-tax`}>Tax rate</span>
    <div class="stepper" role="group" aria-labelledby={`${uid}-tax`}>
      <button
        type="button"
        class="step"
        onclick={() => stepTax(-1)}
        disabled={taxRate <= TAX.minRate}
        aria-label="Lower taxes by 1%"
        data-testid="overview-tax-down"
      >
        <Icon name="minus" />
      </button>
      <output class="rate" aria-live="polite" data-testid="overview-tax-rate">{taxRate}%</output>
      <button
        type="button"
        class="step"
        onclick={() => stepTax(1)}
        disabled={taxRate >= TAX.maxRate}
        aria-label="Raise taxes by 1%"
        data-testid="overview-tax-up"
      >
        <Icon name="plus" />
      </button>
    </div>
  </div>
  <p class="note">
    {taxRate > TAX.neutralRate
      ? 'Above the usual rate: more income, but lower demand and happiness.'
      : taxRate < TAX.neutralRate
        ? 'Below the usual rate: less income, but higher demand and happiness.'
        : `The usual rate (${TAX.neutralRate}%).`}
    A new rate applies from the next month.
  </p>
  <div class="control-row">
    <span class="control-label" id={`${uid}-season`}>Season</span>
    <div class="seasons" role="group" aria-labelledby={`${uid}-season`}>
      {#each SEASONS as s (s)}
        <button
          type="button"
          class="season"
          aria-pressed={season === s}
          onclick={() => game.setShownSeason(s)}
          data-testid={`overview-season-${s}`}
        >
          {SEASON_NAMES[s]}
        </button>
      {/each}
    </div>
  </div>
  <p class="note">
    How the map looks: trees, grass and snow. The seasons still turn as time passes.
  </p>
</section>

<section class="card" aria-labelledby={`${uid}-needed`} data-testid="overview-demand">
  <h3 class="card-title" id={`${uid}-needed`}>Land needed</h3>
  <p class="headline">{neededText}</p>
  <ul class="diverging">
    {#each ZONE_KEYS as key (key)}
      {@const value = $gameStore.demand[key]}
      {@const extent = demandExtent(value)}
      <li
        use:tooltip={`${ZONE_NAMES[key]} demand: ${value > 0 ? '+' : ''}${value} of ${DEMAND.max}`}
        data-testid={`overview-demand-${key}`}
        data-value={value}
      >
        <span class="row-label">
          <span class="swatch {key}" aria-hidden="true"></span>{ZONE_NAMES[key]}
        </span>
        <span class="diverging-track" aria-hidden="true">
          <span
            class="diverging-fill {key}"
            class:negative={extent < 0}
            style:inline-size={`${Math.abs(extent) / 2}%`}
          ></span>
        </span>
        <span class="row-value">{demandWord(value)}</span>
      </li>
    {/each}
  </ul>
  <p class="axis-note" aria-hidden="true"><span>Too much</span><span>Wanted</span></p>
</section>

<section class="card" aria-labelledby={`${uid}-land`} data-testid="overview-land">
  <h3 class="card-title" id={`${uid}-land`}>Zoned land</h3>
  {#if !overview || zonedTotal === 0}
    <p class="empty">
      Nothing is zoned yet. Paint residential, commercial and industrial zones beside a road.
    </p>
  {:else}
    <ul class="bars">
      {#each ZONE_KEYS as key (key)}
        {@const land = overview.land[key]}
        {@const empty = land.zoned - land.built}
        <li
          use:tooltip={`${ZONE_NAMES[key]}: ${formatCount(land.built)} built, ${formatCount(empty)} empty, ${formatCount(land.high)} high density`}
          data-testid={`overview-land-${key}`}
        >
          <span class="row-label">
            <span class="swatch {key}" aria-hidden="true"></span>{ZONE_NAMES[key]}
          </span>
          <span class="track" aria-hidden="true">
            <span class="fill {key}" style:inline-size={`${(land.built / landMax) * 100}%`}></span>
            <span class="fill vacant {key}" style:inline-size={`${(empty / landMax) * 100}%`}
            ></span>
          </span>
          <span class="row-value">{formatCount(land.built)} / {formatCount(land.zoned)}</span>
        </li>
      {/each}
    </ul>
    <p class="legend">
      <span><span class="key solid" aria-hidden="true"></span>Built on</span>
      <span><span class="key hatched" aria-hidden="true"></span>Zoned, still empty</span>
    </p>
  {/if}
</section>

<section class="card" aria-labelledby={`${uid}-history`} data-testid="overview-history">
  <h3 class="card-title" id={`${uid}-history`}>Population and jobs</h3>
  {#if history.length < 2}
    <p class="empty">The chart fills in month by month while the city runs.</p>
  {:else}
    <p class="legend">
      <span><span class="key line population" aria-hidden="true"></span>Population</span>
      <span><span class="key line jobs" aria-hidden="true"></span>Jobs</span>
      {#if shown}
        <span class="readout" aria-live="polite">
          {formatMonth(shown.month)}: {formatCount(shown.population)} people, {formatCount(
            shown.jobs,
          )}
          jobs
        </span>
      {/if}
    </p>
    <div class="chart" bind:clientWidth={chartWidth}>
      {#if chartWidth > 0}
        <svg
          width={chartWidth}
          height={CHART_HEIGHT}
          role="img"
          aria-label={`Population and jobs from ${formatMonth(history[0]!.month)} to ${formatMonth(history.at(-1)!.month)}: population ${formatCount(history[0]!.population)} to ${formatCount(history.at(-1)!.population)}, jobs ${formatCount(history[0]!.jobs)} to ${formatCount(history.at(-1)!.jobs)}`}
          onpointermove={onChartPointer}
          onpointerleave={() => (hoverIndex = null)}
        >
          {#each chart.ticks as t (t)}
            <line
              class="grid"
              x1={PAD.left}
              x2={PAD.left + chart.plotW}
              y1={chart.y(t)}
              y2={chart.y(t)}
            />
            <text
              class="tick"
              x={PAD.left - 6}
              y={chart.y(t)}
              text-anchor="end"
              dominant-baseline="middle"
            >
              {formatCount(t)}
            </text>
          {/each}
          <text class="tick" x={PAD.left} y={CHART_HEIGHT - 6}>
            {formatMonth(history[0]!.month)}
          </text>
          <text class="tick" x={PAD.left + chart.plotW} y={CHART_HEIGHT - 6} text-anchor="end">
            {formatMonth(history.at(-1)!.month)}
          </text>
          <path class="series jobs" d={chart.jobs} />
          <path class="series population" d={chart.population} />
          {#if hoverIndex !== null}
            {@const s = history[hoverIndex]!}
            <line
              class="crosshair"
              x1={chart.x(hoverIndex)}
              x2={chart.x(hoverIndex)}
              y1={PAD.top}
              y2={PAD.top + chart.plotH}
            />
            <circle class="dot jobs" cx={chart.x(hoverIndex)} cy={chart.y(s.jobs)} r="4" />
            <circle
              class="dot population"
              cx={chart.x(hoverIndex)}
              cy={chart.y(s.population)}
              r="4"
            />
          {/if}
        </svg>
      {/if}
    </div>
  {/if}
</section>

<section class="card" aria-labelledby={`${uid}-utilities`} data-testid="overview-utilities">
  <h3 class="card-title" id={`${uid}-utilities`}>Power and water</h3>
  <ul class="bars">
    {#each utilities as u (u.key)}
      {@const used = usage(u.stats)}
      {@const short = u.stats.demand > u.stats.supply}
      <li
        use:tooltip={`${u.label}: ${formatCount(u.stats.demand)} used of ${formatCount(u.stats.supply)} supplied${u.stats.unserved > 0 ? `, ${formatCount(u.stats.unserved)} buildings without` : ''}`}
        data-testid={`overview-${u.key}`}
      >
        <span class="row-label">{u.label}</span>
        <span class="track" aria-hidden="true">
          <span class="fill utility" class:short style:inline-size={`${used}%`}></span>
        </span>
        <span class="row-value" class:short-text={short}>
          {#if u.stats.supply === 0 && u.stats.demand === 0}
            None needed yet
          {:else if short}
            Short by {formatCount(u.stats.demand - u.stats.supply)}
          {:else}
            {Math.round(used)}% used
          {/if}
        </span>
      </li>
    {/each}
  </ul>
</section>

<section class="card" aria-labelledby={`${uid}-buildings`} data-testid="overview-buildings">
  <h3 class="card-title" id={`${uid}-buildings`}>Buildings</h3>
  {#if !overview || overview.buildings.length === 0}
    <p class="empty">No buildings yet.</p>
  {:else}
    <ul class="bars">
      {#each overview.buildings as b (b.label)}
        <li use:tooltip={`${b.label}: ${formatCount(b.count)}`}>
          <span class="row-label">{b.label}</span>
          <span class="track" aria-hidden="true">
            <span class="fill count" style:inline-size={`${(b.count / buildingMax) * 100}%`}></span>
          </span>
          <span class="row-value">{formatCount(b.count)}</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<section class="card" aria-labelledby={`${uid}-conditions`} data-testid="overview-conditions">
  <h3 class="card-title" id={`${uid}-conditions`}>Living conditions</h3>
  {#if conditions.length === 0}
    <p class="empty">Shown once the first homes, shops and factories are built.</p>
  {:else}
    <p class="note">Average over every built zone tile, out of 100.</p>
    <ul class="bars">
      {#each conditions as c (c.label)}
        <li use:tooltip={`${c.label}: ${c.value} of 100 (${c.better} is better)`}>
          <span class="row-label stacked">
            {c.label}<span class="better">{c.better} is better</span>
          </span>
          <span class="track" aria-hidden="true">
            <span class="fill count" style:inline-size={`${c.value}%`}></span>
          </span>
          <span class="row-value">{c.value} / 100</span>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  .control-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 8px 16px;
  }
  .control-label {
    font-weight: 600;
  }
  .stepper {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }
  .step {
    display: grid;
    place-items: center;
    inline-size: 40px;
    block-size: 40px;
    padding: 0;
  }
  .rate {
    min-inline-size: 3.2em;
    text-align: center;
    font-size: 1.25rem;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }
  .seasons {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 4px;
  }
  .season {
    min-block-size: 40px;
    padding: 0 12px;
    font-weight: 600;
  }
  .season[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
    border-color: transparent;
  }
  .controls .note {
    margin: 6px 0 14px;
  }
  .controls .note:last-child {
    margin-block-end: 0;
  }
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(8rem, 1fr));
    gap: 12px;
    margin: 0 0 16px;
  }
  .stat {
    padding: 12px 16px;
    border: 1px solid var(--panel-border);
    border-radius: var(--radius-md);
    background: var(--panel-bg);
  }
  .stat dt {
    font-size: 0.8rem;
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--text-muted);
  }
  .stat dd {
    margin: 2px 0 0;
    font-size: 1.6rem;
    font-weight: 700;
    letter-spacing: -0.01em;
    font-variant-numeric: tabular-nums;
  }
  .card-title {
    margin-block-start: 0;
  }
  .headline {
    margin: 0 0 10px;
    font-weight: 600;
  }
  .empty,
  .note {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  .note {
    margin-block-end: 8px;
  }

  /* Rows of label, bar and value: the bar charts and the diverging demand chart share them. */
  .bars,
  .diverging {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .bars li,
  .diverging li {
    display: grid;
    grid-template-columns: minmax(6.5em, 9em) 1fr minmax(6em, auto);
    gap: 10px;
    align-items: center;
    font-size: 0.9rem;
  }
  .row-label {
    display: flex;
    gap: 6px;
    align-items: center;
    min-inline-size: 0;
  }
  .row-value {
    color: var(--text-muted);
    font-variant-numeric: tabular-nums;
    text-align: end;
    white-space: nowrap;
  }
  .row-value.short-text {
    color: var(--danger);
    font-weight: 600;
  }
  .row-label.stacked {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
  }
  .better {
    font-size: 0.75rem;
    color: var(--text-muted);
  }
  .swatch {
    flex: none;
    inline-size: 10px;
    block-size: 10px;
    border-radius: 2px;
  }

  .track {
    display: flex;
    gap: 2px;
    block-size: 12px;
    border-radius: 4px;
    background: var(--track);
    overflow: hidden;
  }
  .fill {
    display: block;
    block-size: 100%;
    border-radius: 0 4px 4px 0;
    transition: inline-size 0.4s ease;
  }
  .fill:first-child {
    border-start-start-radius: 4px;
    border-end-start-radius: 4px;
  }
  .fill.count,
  .fill.utility {
    background: var(--accent);
  }
  .fill.utility.short {
    background: var(--danger);
  }

  .residential {
    --zone: var(--demand-residential);
  }
  .commercial {
    --zone: var(--demand-commercial);
  }
  .industrial {
    --zone: var(--demand-industrial);
  }
  .swatch,
  .fill.residential,
  .fill.commercial,
  .fill.industrial {
    background: var(--zone);
  }
  /* Empty zoned land: the zone's colour as a hatch, so it does not rely on a paler shade alone. */
  .fill.vacant {
    background: repeating-linear-gradient(135deg, var(--zone) 0 2px, transparent 2px 5px);
  }

  /* Demand runs either way from a centre line: wanted to the right, too much to the left. */
  .diverging-track {
    position: relative;
    block-size: 12px;
    border-radius: 4px;
    background: var(--track);
  }
  .diverging-track::after {
    content: '';
    position: absolute;
    inset-block: -3px;
    inset-inline-start: 50%;
    inline-size: 2px;
    margin-inline-start: -1px;
    background: var(--track-mark);
  }
  .diverging-fill {
    position: absolute;
    inset-block: 0;
    inset-inline-start: 50%;
    background: var(--zone);
    border-radius: 0 4px 4px 0;
    transition: inline-size 0.4s ease;
  }
  .diverging-fill.negative {
    inset-inline-start: auto;
    inset-inline-end: 50%;
    border-radius: 4px 0 0 4px;
  }
  .axis-note {
    display: grid;
    grid-template-columns: minmax(6.5em, 9em) 1fr 1fr minmax(6em, auto);
    gap: 10px;
    margin: 4px 0 0;
    font-size: 0.75rem;
    color: var(--text-muted);
  }
  .axis-note span:first-child {
    grid-column: 2;
  }
  .axis-note span:last-child {
    grid-column: 3;
    text-align: end;
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    align-items: center;
    margin: 10px 0 0;
    font-size: 0.85rem;
    color: var(--text-muted);
  }
  .legend > span {
    display: inline-flex;
    gap: 6px;
    align-items: center;
  }
  .key {
    display: inline-block;
    inline-size: 14px;
    block-size: 10px;
    border-radius: 2px;
  }
  .key.solid {
    background: var(--text-muted);
  }
  .key.hatched {
    background: repeating-linear-gradient(135deg, var(--text-muted) 0 2px, transparent 2px 5px);
    outline: 1px solid var(--panel-border);
  }
  .key.line {
    block-size: 0;
    border-block-start: 2px solid var(--accent);
    border-radius: 0;
  }
  .key.line.jobs {
    border-block-start: 2px dashed var(--text-muted);
  }
  .readout {
    margin-inline-start: auto;
    color: var(--text);
    font-variant-numeric: tabular-nums;
  }
  [data-testid='overview-history'] .legend {
    margin: 0 0 6px;
  }

  .chart {
    inline-size: 100%;
  }
  .chart svg {
    display: block;
    touch-action: pan-y;
  }
  .grid {
    stroke: var(--panel-border);
    stroke-width: 1;
  }
  .tick {
    fill: var(--text-muted);
    font-size: 11px;
    font-variant-numeric: tabular-nums;
  }
  .series {
    fill: none;
    stroke-width: 2;
    stroke-linejoin: round;
    stroke-linecap: round;
  }
  .series.population {
    stroke: var(--accent);
  }
  .series.jobs {
    stroke: var(--text-muted);
    stroke-dasharray: 5 4;
  }
  .crosshair {
    stroke: var(--text-muted);
    stroke-width: 1;
  }
  .dot {
    stroke: var(--surface);
    stroke-width: 2;
  }
  .dot.population {
    fill: var(--accent);
  }
  .dot.jobs {
    fill: var(--text-muted);
  }

  @media (prefers-reduced-motion: reduce) {
    .fill,
    .diverging-fill {
      transition: none;
    }
  }
</style>
