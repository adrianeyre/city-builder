<script lang="ts">
  import { DEMAND } from '../sim/balance';
  import { getGame } from './context';
  import { tooltip } from './tooltip';

  const game = getGame();
  const gameStore = game.store;

  const bars = [
    { key: 'residential', label: 'R', name: 'Residential' },
    { key: 'commercial', label: 'C', name: 'Commercial' },
    { key: 'industrial', label: 'I', name: 'Industrial' },
  ] as const;

  /** Bar length as a percentage of half the track (demand is centred on zero). */
  function extent(value: number): number {
    return Math.min(100, (Math.abs(value) / DEMAND.max) * 100);
  }
</script>

<div class="demand" role="group" aria-label="Demand">
  {#each bars as bar (bar.key)}
    {@const value = $gameStore.demand[bar.key]}
    <div
      class="bar {bar.key}"
      use:tooltip={`${bar.name} demand: ${value > 0 ? '+' : ''}${value}`}
      data-testid={`demand-${bar.key}`}
      data-value={value}
      role="meter"
      aria-label={`${bar.name} demand`}
      aria-valuemin={-DEMAND.max}
      aria-valuemax={DEMAND.max}
      aria-valuenow={value}
    >
      <div class="track">
        <div class="fill" class:negative={value < 0} style:height={`${extent(value) / 2}%`}></div>
      </div>
      <span class="label" aria-hidden="true">{bar.label}</span>
    </div>
  {/each}
</div>

<style>
  .demand {
    display: flex;
    gap: 5px;
    align-items: flex-end;
    height: 34px;
  }
  .bar {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 2px;
    width: 14px;
  }
  .track {
    position: relative;
    width: 10px;
    height: 22px;
    border-radius: 3px;
    background: var(--track);
    overflow: hidden;
  }
  .track::after {
    content: '';
    position: absolute;
    left: 0;
    right: 0;
    top: 50%;
    height: 1px;
    background: var(--track-mark);
  }
  .fill {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 50%;
    transition: height 0.4s ease;
  }
  .fill.negative {
    bottom: auto;
    top: 50%;
  }
  .residential .fill {
    background: var(--demand-residential);
  }
  .commercial .fill {
    background: var(--demand-commercial);
  }
  .industrial .fill {
    background: var(--demand-industrial);
  }
  .label {
    font-size: 10px;
    font-weight: 700;
    line-height: 1;
    opacity: 0.85;
  }
  @media (prefers-reduced-motion: reduce) {
    .fill {
      transition: none;
    }
  }
</style>
