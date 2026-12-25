<script lang="ts">
  import { tick } from 'svelte'
  import SlipItem from '../components/SlipItem.svelte'
  import { addDays, clockTime, localDateOf } from '../lib/dates'
  import { isActivity, slipstreamState, type SlipItem as Item } from '../lib/slipstream.svelte'

  /** Within this many pixels of an end, load more days. */
  const EDGE_PX = 600

  type Column =
    | { type: 'day'; key: string; date: string; part: 'past' | 'future' | 'all'; items: Item[]; label: DayLabel }
    | { type: 'now'; key: string }

  type DayLabel = { weekday: string; day: string; month: string | null }

  let scroller: HTMLElement

  /**
   * One column per day, left (past) to right (future). Today is split by the
   * now line: what happened today on its left, what's still scheduled on its right.
   */
  const columns = $derived.by(() => {
    const { from, to, today, items } = slipstreamState
    if (!from || !to) return []
    const past = new Map<string, Item[]>()
    const future = new Map<string, Item[]>()
    for (const item of items) {
      if (item.kind === 'event') {
        if (!isActivity(item)) continue
        const date = localDateOf(item.at)
        past.set(date, [...(past.get(date) ?? []), item])
      } else {
        if (item.on < today) continue // overdue: not shown for now
        future.set(item.on, [...(future.get(item.on) ?? []), item])
      }
    }
    const out: Column[] = []
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (date === today) {
        out.push({ type: 'day', key: `${date}:past`, date, part: 'past', items: past.get(date) ?? [], label: dayLabel(date) })
        out.push({ type: 'now', key: 'now' })
        const later = future.get(date) ?? []
        if (later.length > 0) {
          out.push({ type: 'day', key: `${date}:future`, date, part: 'future', items: later, label: dayLabel(date) })
        }
      } else {
        const list = date < today ? past.get(date) : future.get(date)
        out.push({ type: 'day', key: date, date, part: 'all', items: list ?? [], label: dayLabel(date) })
      }
    }
    return out
  })

  function dayLabel(date: string): DayLabel {
    const d = new Date(`${date}T00:00:00Z`)
    const showMonth = date.endsWith('-01') || date === slipstreamState.from
    return {
      weekday: d.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }),
      day: String(d.getUTCDate()),
      month: showMonth ? d.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null,
    }
  }

  async function onScroll() {
    if (!slipstreamState.loaded) return
    if (scroller.scrollLeft < EDGE_PX && !slipstreamState.loadingPast) {
      // Prepending widens the content on the left: keep what's on screen in place.
      const fromRight = scroller.scrollWidth - scroller.scrollLeft
      await slipstreamState.loadPast()
      await tick()
      scroller.scrollLeft = scroller.scrollWidth - fromRight
    } else if (scroller.scrollLeft + scroller.clientWidth > scroller.scrollWidth - EDGE_PX) {
      await slipstreamState.loadFuture()
    }
  }

  /** A vertical mouse wheel scrolls the timeline sideways. */
  $effect(() => {
    const el = scroller
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  $effect(() => {
    void (async () => {
      await slipstreamState.init()
      await tick()
      // Open centred on now.
      const now = scroller?.querySelector<HTMLElement>('[data-now]')
      if (now) scroller.scrollLeft = now.offsetLeft - scroller.clientWidth / 2
    })()
    slipstreamState.live.start()
    return () => slipstreamState.live.stop()
  })
</script>

{#if slipstreamState.error}
  <p class="error">
    {slipstreamState.error}
    <button onclick={() => (slipstreamState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if !slipstreamState.loaded && !slipstreamState.error}
  <p class="muted">loading…</p>
{/if}

<div class="timeline" bind:this={scroller} onscroll={onScroll}>
  {#each columns as col (col.key)}
    {#if col.type === 'now'}
      <div class="now" data-now>
        <span class="now-label">now<br /><span class="muted">{slipstreamState.now ? clockTime(slipstreamState.now) : ''}</span></span>
      </div>
    {:else}
      <section class={['day', { empty: col.items.length === 0, today: col.date === slipstreamState.today, future: col.date > slipstreamState.today || col.part === 'future' }]}>
        <header>
          <span class="month label">{col.label.month ?? ''}</span>
          {#if col.items.length === 0}
            <span class="num">{col.label.day}</span>
          {:else if col.part === 'future'}
            <span class="name">later today</span>
          {:else if col.date === slipstreamState.today}
            <span class="name">today</span>
          {:else}
            <span class="name">{col.label.weekday} {col.label.day}</span>
          {/if}
        </header>
        <div class="items">
          {#each col.items as item, i (i)}
            <SlipItem {item} />
          {/each}
        </div>
      </section>
    {/if}
  {/each}
</div>

<style>
  .error {
    color: var(--danger);
    margin: 0 0 1rem;
    display: flex;
    gap: 0.75rem;
  }

  .timeline {
    position: relative; /* offsetLeft of the now line is measured from here */
    flex: 1;
    display: flex;
    align-items: stretch;
    overflow-x: auto;
    min-height: calc(100vh - 10rem);
    padding-bottom: 1rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }

  .day {
    flex: 0 0 13rem;
    padding: 0 0.75rem;
    border-left: 1px solid var(--border);
  }
  /* Days with nothing in them shrink to a thin strip. */
  .day.empty {
    flex: 0 0 2.2rem;
    padding: 0;
    text-align: center;
  }

  header {
    display: flex;
    flex-direction: column;
    margin-bottom: 0.6rem;
    white-space: nowrap;
  }
  .month { min-height: 1.3em; text-align: left; padding-left: 0.25rem; overflow: visible; }
  .empty .month { padding-left: 0.2rem; }
  .name { text-transform: lowercase; }
  .num { color: var(--muted); font-size: 0.8rem; }
  .today .name { text-decoration: underline; text-underline-offset: 0.25em; }
  .future .name { color: var(--muted); }

  .items {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }
  /* Future items are what's planned, not what happened: lighter. */
  .future .items { opacity: 0.75; }

  /* The now line, with room for its label so nothing overlaps it. */
  .now {
    flex: 0 0 4.5rem;
    border-left: 1px solid var(--fg);
    position: relative;
    margin-left: 0.75rem;
  }
  .now-label {
    position: absolute;
    top: 0;
    left: 0.5rem;
    font-size: 0.8rem;
    line-height: 1.3;
    white-space: nowrap;
  }
</style>
