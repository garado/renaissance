<script lang="ts">
  import { tick } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import { cubicOut } from 'svelte/easing'
  import { addDays, clockTime, localDateOf, today } from '../lib/dates'
  import { isoWeekOf } from '../lib/fuzzy'
  import { InfiniteRows, perFrame } from '../lib/infinite-rows.svelte'
  import { calendar, monthName, useCalendarStep, weekIndex, weekStart } from '../lib/calendar.svelte'
  import { calendarEvents, type CalendarEvent } from '../lib/calendar-events.svelte'
  import { calendarItems, type DatedItem } from '../lib/calendar-items.svelte'
  import { modals } from '../lib/modals.svelte'
  import { glide } from '../lib/scroll-anim'
  import { tip } from '../lib/tooltip.svelte'

  const SHOWN = 4
  const title = (ym: string) => monthName(ym).replace(/^./, (c) => c.toUpperCase())

  $effect(() => {
    if (!calendarItems.loaded) void calendarItems.load()
  })

  type Entry = { key: string; event?: CalendarEvent; item?: DatedItem }
  const entriesOf = (d: string): Entry[] => {
    const events = calendarEvents.byDay.get(d) ?? []
    const items = calendarItems.byDay.get(d) ?? []
    return [
      ...events.filter((e) => e.all_day).map((e) => ({ key: e.id, event: e })),
      ...items.map((i) => ({ key: i.key, item: i })),
      ...events.filter((e) => !e.all_day).map((e) => ({ key: e.id, event: e })),
    ]
  }
  const itemTip = (i: DatedItem) => `${i.sub} · ${i.due ? 'due' : 'scheduled'}${i.done ? ' · done' : ''}`
  const openItem = (i: DatedItem) =>
    i.task ? modals.show({ kind: 'task', task: i.task }) : i.campaign && modals.show({ kind: 'campaign', campaign: i.campaign })

  let loadTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => {
    const from = weekStart(rows.first)
    const to = addDays(weekStart(rows.first + rows.count - 1), 6)
    clearTimeout(loadTimer)
    loadTimer = setTimeout(() => void calendarEvents.load(from, to), 150)
    return () => clearTimeout(loadTimer)
  })

  const startsOn = (e: CalendarEvent, d: string) => (e.all_day ? e.start : localDateOf(e.start)) === d
  const eventTip = (e: CalendarEvent) =>
    e.all_day ? e.title : `${clockTime(e.start)} – ${clockTime(e.end)} ${e.title}`
  const open = (e: CalendarEvent) => modals.show({ kind: 'calendar-event', event: e })
  const add = (d: string) => modals.show({ kind: 'calendar-event', event: null, day: d })

  const now = today()
  const nowRow = weekIndex(now)
  const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']

  const rows = new InfiniteRows(weekIndex(calendar.focus), 26)
  let scroller = $state<HTMLDivElement>()

  const weeks = $derived(
    rows.indexes.map((i) => {
      const start = weekStart(i)
      return { i, start, week: isoWeekOf(addDays(start, 1)).week, days: Array.from({ length: 7 }, (_, d) => addDays(start, d)) }
    }),
  )

  const cells = $derived(
    new Map(weeks.flatMap((w) => w.days).map((d) => {
      const all = entriesOf(d)
      const shown = all.length > SHOWN ? all.slice(0, SHOWN - 1) : all
      return [d, { shown, extra: all.length - shown.length }]
    })),
  )

  let focus = $state(calendar.focus.slice(0, 7))
  let dir = $state(1)
  let todayVisible = $state(true)

  function measure() {
    const el = scroller
    if (!el) return
    const next = addDays(weekStart(rows.rowAt(el, el.clientHeight / 3)), 3).slice(0, 7)
    if (next !== focus) {
      dir = next > focus ? 1 : -1
      focus = next
      calendar.focus = `${next}-01`
    }
    todayVisible = rows.visible(el, nowRow)
  }

  const onScroll = perFrame(() => {
    measure()
    if (scroller) void rows.extend(scroller)
  })

  let heading: { ym: string; until: number } | null = null
  useCalendarStep((dir) => {
    const from = heading && performance.now() < heading.until ? heading.ym : focus
    const [y, m] = from.split('-').map(Number)
    const ym = new Date(Date.UTC(y, m - 1 + dir, 1)).toISOString().slice(0, 7)
    heading = { ym, until: performance.now() + 300 }
    if (scroller) glide(scroller, { top: rows.offset(scroller, weekIndex(`${ym}-01`)) })
  }, () => {
    heading = null
    if (scroller) glide(scroller, { top: rows.offset(scroller, nowRow - 1) })
  })

  function toRow(i: number, behavior: ScrollBehavior) {
    scroller?.scrollTo({ top: rows.offset(scroller, i), behavior })
  }

  $effect(() => {
    if (!scroller) return
    void tick().then(() => {
      toRow(focus === now.slice(0, 7) ? nowRow - 1 : weekIndex(`${focus}-01`), 'instant')
      measure()
    })
  })
</script>

<div class="nav">
  <span class="title">
    {#key focus}
      <h1 in:fly={{ y: dir * 14, duration: 260, easing: cubicOut }} out:fly={{ y: dir * -14, duration: 200, easing: cubicOut }}>{title(focus)}</h1>
    {/key}
  </span>
  {#if calendarEvents.error}<span class="cal-error" {@attach tip(calendarEvents.error)}>calendar unavailable</span>{/if}
  {#if !todayVisible}
    <button class="today" transition:fade={{ duration: 150 }} onclick={() => toRow(nowRow - 1, 'smooth')}>today</button>
  {/if}
</div>

<div class="scroller" bind:this={scroller} onscroll={onScroll}>
  <div class="head" aria-hidden="true">
    <span class="wk"></span>
    {#each DOW as d, i (i)}<span class="dow">{d}</span>{/each}
  </div>
  {#each weeks as w (w.i)}
    <div class={['week', { snap: w.days.some((d) => d.endsWith('-01')) }]} data-row>
      <span class="wk">W{String(w.week).padStart(2, '0')}</span>
      {#each w.days as d (d)}
        <div class={['day', { out: d.slice(0, 7) !== focus, now: d === now, past: d < now }]}>
          <span class="top">
            <span class="num">{Number(d.slice(8))}</span>
            {#if calendarEvents.configured}<button class="add" onclick={() => add(d)} aria-label="new event" {@attach tip('new event')}>+</button>{/if}
          </span>
          {#each cells.get(d)?.shown ?? [] as entry (entry.key)}
            {#if entry.event}
              <button class={['ev', { allday: entry.event.all_day }]} onclick={() => open(entry.event!)} {@attach tip(eventTip(entry.event))}>
                {#if !entry.event.all_day && startsOn(entry.event, d)}<span class="t">{clockTime(entry.event.start)}</span>{/if}{entry.event.title || '-'}
              </button>
            {:else if entry.item}
              <button
                class={['ev', 'item', { done: entry.item.done, late: entry.item.due && !entry.item.done && d < now }]}
                style:--c={entry.item.color}
                onclick={() => openItem(entry.item!)}
                {@attach tip(itemTip(entry.item))}
              >{#if entry.item.due}<span class="t">due</span>{/if}<span class={{ sensitive: entry.item.sensitive }}>{entry.item.title}</span></button>
            {/if}
          {/each}
          {#if cells.get(d)?.extra}
            <span class="more">+{cells.get(d)?.extra} more</span>
          {/if}
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .nav { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; }
  .title { display: grid; overflow: hidden; }
  .title h1 { grid-area: 1 / 1; font-size: 2rem; font-weight: 400; margin: 0; white-space: nowrap; }
  .today { color: var(--muted); }
  .today:hover { color: var(--fg); }

  .scroller {
    --head-h: 1.6rem;
    position: relative;
    height: calc(100vh - 12rem);
    overflow-y: auto;
    overflow-anchor: none;
    scroll-snap-type: y proximity;
    scroll-padding-top: var(--head-h);
  }
  .week.snap { scroll-snap-align: start; }
  .head, .week {
    display: grid;
    grid-template-columns: 3rem repeat(7, minmax(0, 1fr));
  }
  .head { position: sticky; top: 0; z-index: 1; height: var(--head-h); box-sizing: border-box; align-items: center; background: var(--bg); border-bottom: 1px solid var(--border); }
  .dow, .wk { font-size: 0.75rem; color: var(--muted); padding: 0.2rem 0.4rem; }
  .dow { text-align: center; letter-spacing: 0.05em; }
  .wk { font-variant-numeric: tabular-nums; }
  .week .wk { padding-top: 0.3rem; }
  .day {
    height: 7.5rem;
    box-sizing: border-box;
    padding: 0.3rem 0.4rem;
    border-left: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    min-width: 0;
    overflow: hidden;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    transition: background-color 0.3s ease;
  }
  .top { display: flex; justify-content: space-between; align-items: baseline; }
  .add { color: var(--muted); opacity: 0; line-height: 1; padding: 0 0.1rem; }
  .day:hover .add, .add:focus-visible { opacity: 1; }
  .add:hover { color: var(--fg); }
  .ev {
    display: block;
    width: 100%;
    text-align: left;
    font-size: 0.75rem;
    line-height: 1.35;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding: 0 0.2rem;
  }
  .ev.allday { background: var(--bg-raised); }
  .ev:hover { color: var(--muted); }
  .ev .t { color: var(--muted); margin-right: 0.3rem; font-variant-numeric: tabular-nums; }
  .ev.item { border-left: 2px solid var(--c); padding-left: 0.3rem; }
  .ev.item.done { color: var(--muted); text-decoration: line-through; }
  .ev.item.late .t { color: var(--danger); }
  .more { font-size: 0.7rem; color: var(--muted); padding: 0 0.2rem; }
  .cal-error { font-size: 0.8rem; color: var(--danger); margin-left: auto; }
  .num { font-size: 0.85rem; font-variant-numeric: tabular-nums; transition: color 0.3s ease; }
  .day.past .num { color: var(--muted); }
  .day.out { background: var(--bg-sunken); }
  .day.out .num { color: var(--muted); }
  .day.now { background: color-mix(in srgb, var(--accent) 14%, transparent); }
  .day.now .num { color: var(--fg); }
</style>
