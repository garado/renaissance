<script lang="ts">
  import { tick } from 'svelte'
  import { addDays, localDateOf } from '../lib/dates'
  import { loadAtEdges } from '../lib/edge-scroll'
  import { futureEntries, pastEntries, scheduleState, type Entry } from '../lib/schedule.svelte'
  import ScheduleItem from './ScheduleItem.svelte'
  import { jumpRows, usePageKeys } from '../lib/page-keys.svelte'
  import { glide } from '../lib/scroll-anim'

  type Row = { key: string; date: string; items: Entry[]; num: string; wd: string; month: string | null }

  let scroller = $state<HTMLElement>()

  const rows = $derived.by(() => {
    const { from, to, today, items } = scheduleState
    if (!from || !to) return []
    const past = pastEntries(items, localDateOf, { notes: scheduleState.showNotes.on })
    const future = futureEntries(items, today)
    const out: Row[] = []
    for (let date = from; date <= to; date = addDays(date, 1)) {
      // today: what's done, then what's still to come
      const list = date < today ? past.get(date) : date > today ? future.get(date) : [...(past.get(date) ?? []), ...(future.get(date) ?? [])]
      out.push({ key: date, date, num: String(Number(date.slice(8))), wd: weekday(date), month: monthLabel(date), items: list ?? [] })
    }
    return out
  })

  const weekday = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' })

  function monthLabel(date: string): string | null {
    if (!date.endsWith('-01') && date !== scheduleState.from) return null
    return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  }

  let centred = false
  $effect(() => {
    if (!scheduleState.loaded || centred) return
    centred = true
    void tick().then(() => {
      if (scroller) scroller.scrollTop = todayTop(scroller)
    })
  })

  // today's row, or its month label when it starts a month
  function todayTop(el: HTMLElement): number {
    const row = el.querySelector<HTMLElement>('[data-today]')
    if (!row) return el.scrollTop
    const label = row.previousElementSibling?.classList.contains('month') ? row.previousElementSibling as HTMLElement : row
    return label.getBoundingClientRect().top - el.getBoundingClientRect().top + el.scrollTop
  }

  usePageKeys({
    jump: (dir) => jumpRows(dir, scroller ?? null),
    today: () => { if (scroller) glide(scroller, { top: todayTop(scroller) }) },
  })
</script>

<div class="timeline" bind:this={scroller} onscroll={() => scroller && loadAtEdges(scroller, 'y')}>
  {#each rows as row (row.key)}
    {#if row.month}<div class="month">{row.month}</div>{/if}
    <section
      data-jump
      data-today={row.date === scheduleState.today ? '' : undefined}
      class={['day', { empty: row.items.length === 0, today: row.date === scheduleState.today, future: row.date > scheduleState.today }]}
    >
      <span class="date">
        <span class="num">{row.num}</span>
        <span class="wd">{row.date === scheduleState.today ? 'Today' : row.wd}</span>
      </span>
      <div class="items">
        {#each row.items as entry (entry.key)}
          <ScheduleItem {entry} />
        {/each}
      </div>
    </section>
  {/each}
</div>

<style>
  .timeline {
    height: calc(100vh - 12rem);
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }

  .month { padding: 1.2rem 0 0.3rem; font-weight: 700; }

  .day {
    display: grid;
    grid-template-columns: 4.5rem minmax(0, 1fr);
    gap: 1rem;
    padding: 0.5rem 0.4rem;
  }
  .day:not(.empty, .future) { border-top: 1px solid var(--border); }
  .day.empty { padding-block: 0.05rem; }
  .day.today { padding-block: 0.5rem; background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .date { display: flex; align-items: baseline; gap: 0.5rem; }
  .num { width: 1.4rem; text-align: right; font-variant-numeric: tabular-nums; }
  .wd { font-size: 0.75rem; color: var(--muted); }
  .today .num { font-weight: 700; }
  .today .wd { color: var(--fg); }
  .future .num { color: var(--muted); }

  /* same columns on every day, stretched to the full width */
  .items {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
    gap: 0.5rem 1.5rem;
  }
  .items > :global(*) { min-width: 0; }
  .future .items { opacity: 0.75; }
</style>
