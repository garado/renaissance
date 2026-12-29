<script lang="ts">
  import CaretLeftIcon from 'phosphor-svelte/lib/CaretLeftIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import { addDays, today } from '../lib/dates'
  import { isoWeekOf } from '../lib/fuzzy'
  import { mondayOf } from '../lib/habits'
  import { tip } from '../lib/tooltip.svelte'

  const now = today()
  const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

  // first of the shown month, as yyyy-mm-01
  let month = $state(`${now.slice(0, 7)}-01`)

  function shift(n: number) {
    const [y, m] = month.split('-').map(Number)
    const d = new Date(Date.UTC(y, m - 1 + n, 1))
    month = d.toISOString().slice(0, 10)
  }

  const title = $derived(
    new Date(`${month}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).toLowerCase(),
  )

  // whole weeks, monday first, covering the month
  const weeks = $derived.by(() => {
    const prefix = month.slice(0, 7)
    const out: { week: number; days: string[] }[] = []
    for (let start = mondayOf(month); start.slice(0, 7) <= prefix; start = addDays(start, 7)) {
      out.push({ week: isoWeekOf(start).week, days: Array.from({ length: 7 }, (_, i) => addDays(start, i)) })
    }
    return out
  })
</script>

<div class="nav">
  <h1>{title}</h1>
  <span class="arrows">
    <button onclick={() => shift(-1)} aria-label="previous month" {@attach tip('previous month')}><CaretLeftIcon size="1rem" /></button>
    <button class={['today', { muted: month.slice(0, 7) === now.slice(0, 7) }]} onclick={() => (month = `${now.slice(0, 7)}-01`)}>today</button>
    <button onclick={() => shift(1)} aria-label="next month" {@attach tip('next month')}><CaretRightIcon size="1rem" /></button>
  </span>
</div>

<div class="grid" role="grid" aria-label={title}>
  <span class="wk"></span>
  {#each DOW as d, i (i)}<span class="dow">{d}</span>{/each}
  {#each weeks as w (w.days[0])}
    <span class="wk">W{String(w.week).padStart(2, '0')}</span>
    {#each w.days as d (d)}
      <div class={['day', { other: d.slice(0, 7) !== month.slice(0, 7), now: d === now, past: d < now }]} role="gridcell">
        <span class="num">{Number(d.slice(8))}</span>
      </div>
    {/each}
  {/each}
</div>

<style>
  .nav { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; }
  h1 { font-size: 2rem; font-weight: 400; margin: 0; }
  .arrows { display: inline-flex; align-items: center; gap: 0.75rem; }
  .arrows button { display: inline-flex; align-items: center; }
  .today.muted { color: var(--muted); }

  .grid {
    display: grid;
    grid-template-columns: auto repeat(7, minmax(0, 1fr));
    border-top: 1px solid var(--border);
    border-left: 1px solid var(--border);
  }
  .dow, .wk { font-size: 0.75rem; color: var(--muted); }
  .dow { padding: 0.2rem 0.4rem; border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); }
  .wk { padding: 0.3rem 0.4rem; border-right: 1px solid var(--border); border-bottom: 1px solid var(--border); font-variant-numeric: tabular-nums; }
  .day {
    min-height: 6rem;
    padding: 0.3rem 0.4rem;
    border-right: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    min-width: 0;
  }
  .num { font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .day.past .num, .day.other .num { color: var(--muted); }
  .day.other { background: var(--bg-sunken); }
  .day.now .num { background: var(--fg); color: var(--bg); padding: 0 0.3rem; }
</style>
