<script lang="ts">
  import { tick } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import { cubicOut } from 'svelte/easing'
  import { today } from '../lib/dates'
  import { InfiniteRows, perFrame } from '../lib/infinite-rows.svelte'
  import { calendar, calendarZoom, monthName, useCalendarStep } from '../lib/calendar.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import { glide } from '../lib/scroll-anim'
  import { calendarEvents } from '../lib/calendar-events.svelte'
  import { calendarItems } from '../lib/calendar-items.svelte'

  const now = today()
  const cap = (s: string) => s.replace(/^./, (c) => c.toUpperCase())
  const nowYear = Number(now.slice(0, 4))

  const rows = new InfiniteRows(Number(calendar.focus.slice(0, 4)), 10)
  let scroller = $state<HTMLDivElement>()

  function cells(y: number, m: number): (string | null)[] {
    const ym = `${y}-${String(m).padStart(2, '0')}`
    const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
    const length = new Date(Date.UTC(y, m, 0)).getUTCDate()
    return Array.from({ length: 42 }, (_, i) => {
      const d = i - lead + 1
      return d >= 1 && d <= length ? `${ym}-${String(d).padStart(2, '0')}` : null
    })
  }

  const years = $derived(
    rows.indexes.map((y) => ({
      y,
      months: Array.from({ length: 12 }, (_, i) => ({ ym: `${y}-${String(i + 1).padStart(2, '0')}`, cells: cells(y, i + 1) })),
    })),
  )

  let focus = $state(Number(calendar.focus.slice(0, 4)))

  $effect(() => {
    if (!calendarItems.loaded) void calendarItems.load()
  })
  let loadTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => {
    const y = focus
    clearTimeout(loadTimer)
    loadTimer = setTimeout(() => void calendarEvents.load(`${y - 1}-01-01`, `${y + 1}-12-31`), 150)
    return () => clearTimeout(loadTimer)
  })
  const busy = (d: string) => calendarEvents.byDay.has(d) || calendarItems.byDay.has(d)
  let dir = $state(1)
  let todayVisible = $state(true)

  function measure() {
    const el = scroller
    if (!el) return
    const next = rows.rowAt(el, el.clientHeight / 3)
    if (next !== focus) {
      dir = next > focus ? 1 : -1
      focus = next
      if (Number(calendar.focus.slice(0, 4)) !== next) calendar.focus = `${next}-01-01`
    }
    todayVisible = rows.visible(el, nowYear)
  }

  const onScroll = perFrame(() => {
    measure()
    if (scroller) void rows.extend(scroller)
  })

  let heading: { y: number; until: number } | null = null
  useCalendarStep((dir) => {
    const y = (heading && performance.now() < heading.until ? heading.y : focus) + dir
    heading = { y, until: performance.now() + 300 }
    if (scroller) glide(scroller, { top: rows.offset(scroller, y) })
  }, () => {
    heading = null
    if (scroller) glide(scroller, { top: rows.offset(scroller, nowYear) })
  })

  function toYear(y: number, behavior: ScrollBehavior) {
    scroller?.scrollTo({ top: rows.offset(scroller, y), behavior })
  }

  function zoomInto(ym: string, e: MouseEvent) {
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const frame = (e.currentTarget as HTMLElement).closest('[data-zoom-frame]')?.getBoundingClientRect()
    if (frame) calendar.origin = `${box.left + box.width / 2 - frame.left}px ${box.top + box.height / 2 - frame.top}px`
    calendar.focus = `${ym}-01`
    calendarZoom.set('month')
  }

  $effect(() => {
    if (!scroller) return
    void tick().then(() => {
      toYear(focus, 'instant')
      measure()
    })
  })
</script>

<div class="nav">
  <span class="title">
    {#key focus}
      <h1 in:fly={{ y: dir * 14, duration: 260, easing: cubicOut }} out:fly={{ y: dir * -14, duration: 200, easing: cubicOut }}>{focus}</h1>
    {/key}
  </span>
  {#if !todayVisible}
    <button class="today" transition:fade={{ duration: 150 }} onclick={() => toYear(nowYear, 'smooth')}>today</button>
  {/if}
</div>

<div class="scroller" bind:this={scroller} onscroll={onScroll}>
  {#each years as year (year.y)}
    <div class={['year', { out: year.y !== focus }]} data-row>
      {#each year.months as month (month.ym)}
        <button class="month" onclick={(e) => zoomInto(month.ym, e)} {@attach tip(cap(monthName(month.ym)))}>
          <span class={['name', { current: month.ym === now.slice(0, 7) }]}>{cap(monthName(month.ym, { month: 'short' }))}</span>
          <span class="days">
            {#each month.cells as d, i (i)}
              <span class={['d', { now: d === now, busy: d !== null && busy(d) }]}>{d ? Number(d.slice(8)) : ''}</span>
            {/each}
          </span>
        </button>
      {/each}
    </div>
  {/each}
</div>

<style>
  .nav { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; }
  .title { display: grid; overflow: hidden; }
  .title h1 { grid-area: 1 / 1; font-size: 2rem; font-weight: 400; margin: 0; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .today { color: var(--muted); }
  .today:hover { color: var(--fg); }

  .scroller {
    position: relative;
    height: calc(100vh - 12rem);
    overflow-y: auto;
    overflow-anchor: none;
    scroll-snap-type: y proximity;
  }
  .year {
    scroll-snap-align: start;
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 1.25rem 1.5rem;
    padding: 1rem 0 1.25rem;
    border-bottom: 1px solid var(--border);
    transition: opacity 0.3s ease;
  }
  @media (max-width: 60rem) {
    .year { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }
  .year.out { opacity: 0.45; }
  .month { display: flex; flex-direction: column; gap: 0.3rem; text-align: left; min-width: 0; padding: 0; }
  .name { font-size: 0.85rem; }
  .name.current { text-decoration: underline; text-underline-offset: 0.2em; }
  .month:hover .name { color: var(--muted); }
  .days { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); row-gap: 0.1rem; }
  .d { font-size: 0.65rem; line-height: 1.5; text-align: center; color: var(--muted); font-variant-numeric: tabular-nums; }
  .d.busy { color: var(--fg); font-weight: 600; }
  .d.now { background: var(--fg); color: var(--bg); }
</style>
