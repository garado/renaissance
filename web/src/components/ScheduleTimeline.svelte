<script lang="ts">
  import { tick } from 'svelte'
  import { addDays, clockTime, localDateOf } from '../lib/dates'
  import { loadAtEdges } from '../lib/edge-scroll'
  import { futureEntries, pastEntries, scheduleState, type Entry } from '../lib/schedule.svelte'
  import ScheduleItem from './ScheduleItem.svelte'
  import { jumpRows, usePageKeys } from '../lib/page-keys.svelte'
  import { glide } from '../lib/scroll-anim'

  type Row =
    | { type: 'day'; key: string; date: string; part: 'past' | 'future' | 'all'; items: Entry[]; label: string; month: string | null }
    | { type: 'now'; key: string }

  let scroller = $state<HTMLElement>()

  const rows = $derived.by(() => {
    const { from, to, today, items } = scheduleState
    if (!from || !to) return []
    const past = pastEntries(items, localDateOf, { notes: scheduleState.showNotes.on })
    const future = futureEntries(items, today)
    const out: Row[] = []
    for (let date = from; date <= to; date = addDays(date, 1)) {
      const base = { type: 'day' as const, date, label: dayLabel(date), month: monthLabel(date) }
      if (date === today) {
        out.push({ ...base, key: `${date}:past`, part: 'past', items: past.get(date) ?? [] })
        out.push({ type: 'now', key: 'now' })
        const later = future.get(date) ?? []
        if (later.length > 0) out.push({ ...base, key: `${date}:future`, part: 'future', items: later, month: null })
      } else {
        const list = date < today ? past.get(date) : future.get(date)
        out.push({ ...base, key: date, part: 'all', items: list ?? [] })
      }
    }
    return out
  })

  function dayLabel(date: string): string {
    const d = new Date(`${date}T00:00:00Z`)
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).toLowerCase()
  }

  function monthLabel(date: string): string | null {
    if (!date.endsWith('-01') && date !== scheduleState.from) return null
    return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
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
    {#if row.type === 'now'}
      <div class="now" data-now>now <span class="muted">{scheduleState.now ? clockTime(scheduleState.now) : ''}</span></div>
    {:else}
      {#if row.month}<div class="month label">{row.month}</div>{/if}
      <section data-jump data-today={row.date === scheduleState.today && row.part !== 'future' ? '' : undefined} class={['day', { empty: row.items.length === 0, future: row.date > scheduleState.today || row.part === 'future' }]}>
        <span class={['date', { today: row.date === scheduleState.today && row.part !== 'future' }]}>
          {#if row.part === 'future'}later today{:else if row.date === scheduleState.today}today{:else}{row.label}{/if}
        </span>
        <div class="items">
          {#each row.items as entry (entry.key)}
            <ScheduleItem {entry} />
          {/each}
        </div>
      </section>
    {/if}
  {/each}
</div>

<style>
  .timeline {
    height: calc(100vh - 12rem);
    overflow-y: auto;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }

  .month { padding: 1.2rem 0 0.3rem; }

  .day {
    display: grid;
    grid-template-columns: 7rem minmax(0, 1fr);
    gap: 1rem;
    padding: 0.5rem 0;
    border-top: 1px solid var(--border);
  }
  .day.empty { padding: 0.05rem 0; }
  .empty .date { color: var(--muted); font-size: 0.8rem; }
  .date.today { text-decoration: underline; text-underline-offset: 0.25em; }
  .future .date { color: var(--muted); }

  .items {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem 1.5rem;
  }
  .items > :global(*) { width: 15rem; }
  .future .items { opacity: 0.75; }

  .now {
    border-top: 1px solid var(--fg);
    margin: 0.5rem 0;
    padding-top: 0.3rem;
    font-size: 0.8rem;
  }
</style>
