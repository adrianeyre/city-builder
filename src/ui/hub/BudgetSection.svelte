<script lang="ts">
  import { getGame } from '../context';
  import { budgetTable, formatNet } from '../budget';
  import { formatMoney } from '../format';
  import { TAX } from '../../sim/balance';

  const game = getGame();
  const gameStore = game.store;

  const last = $derived(budgetTable($gameStore.lastBudget));
  const next = $derived(budgetTable($gameStore.projectedBudget));
  const rateId = $props.id();
</script>

<dl class="stats">
  <div class="stat">
    <dt>Funds</dt>
    <dd data-testid="budget-funds" class:short={$gameStore.funds < 0}>
      {formatMoney($gameStore.funds)}
    </dd>
  </div>
  <div class="stat">
    <dt>Next month</dt>
    <dd class:short={next.net < 0} class:gain={next.net > 0}>{formatNet(next.net)}</dd>
  </div>
</dl>

<section class="card" aria-labelledby={`${rateId}-tax`}>
  <h3 class="card-title" id={`${rateId}-tax`}>Taxes</h3>
  <div class="rate">
    <label for={rateId}>Tax rate</label>
    <input
      id={rateId}
      type="range"
      min={TAX.minRate}
      max={TAX.maxRate}
      step="1"
      value={$gameStore.taxRate}
      aria-valuetext={`${$gameStore.taxRate}%`}
      data-testid="tax-rate"
      onchange={(event) => game.setTaxRate(Number(event.currentTarget.value))}
    />
    <output for={rateId} data-testid="tax-rate-value">{$gameStore.taxRate}%</output>
  </div>
  <p class="note">
    Above {TAX.neutralRate}%, taxes lower demand and happiness; below it, they raise them. A new
    rate applies from the next month.
  </p>
</section>

<section class="card table-card">
  <table>
    <caption class="visually-hidden">Income and expenses by month</caption>
    <thead>
      <tr>
        <th scope="col"></th>
        <th scope="col">Last month</th>
        <th scope="col">Next month (projected)</th>
      </tr>
    </thead>
    <tbody>
      {#each last.income as row, k (row.label)}
        <tr>
          <th scope="row">{row.label}</th>
          <td>{formatMoney(row.amount)}</td>
          <td>{formatMoney(next.income[k]!.amount)}</td>
        </tr>
      {/each}
      <tr class="total">
        <th scope="row">Income</th>
        <td>{formatMoney(last.totalIncome)}</td>
        <td data-testid="projected-income">{formatMoney(next.totalIncome)}</td>
      </tr>
      {#each last.expenses as row, k (row.label)}
        <tr>
          <th scope="row">{row.label}</th>
          <td>{formatMoney(row.amount)}</td>
          <td>{formatMoney(next.expenses[k]!.amount)}</td>
        </tr>
      {/each}
      <tr class="total">
        <th scope="row">Expenses</th>
        <td>{formatMoney(last.totalExpenses)}</td>
        <td data-testid="projected-expenses">{formatMoney(next.totalExpenses)}</td>
      </tr>
      <tr class="net">
        <th scope="row">Balance</th>
        <td class:short={last.net < 0}>{formatNet(last.net)}</td>
        <td class:short={next.net < 0} data-testid="projected-net">{formatNet(next.net)}</td>
      </tr>
    </tbody>
  </table>
</section>

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr));
    gap: 12px;
    margin: 12px 0 16px;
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
  .stat dd.gain {
    color: var(--success);
  }
  .table-card {
    padding: 8px 8px 4px;
  }
  .card-title {
    margin-block-start: 0;
  }
  .rate {
    display: flex;
    gap: 12px;
    align-items: center;
  }
  .rate input {
    flex: 1;
    min-block-size: 44px;
  }
  .rate output {
    min-inline-size: 3em;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .note {
    margin: 4px 0 0;
    color: var(--text-muted);
    font-size: 0.9rem;
  }
  table {
    inline-size: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }
  th,
  td {
    padding: 6px 8px;
    text-align: end;
  }
  th[scope='row'] {
    text-align: start;
    font-weight: normal;
    color: var(--text-muted);
  }
  thead th {
    font-size: 0.85rem;
    color: var(--text-muted);
  }
  .total th,
  .total td,
  .net th,
  .net td {
    border-block-start: 1px solid var(--panel-border);
    font-weight: 600;
    color: var(--text);
  }
  .short {
    color: var(--danger);
  }
  .visually-hidden {
    position: absolute;
    inline-size: 1px;
    block-size: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
</style>
