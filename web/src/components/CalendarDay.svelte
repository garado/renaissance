<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import { tick } from 'svelte'
  import { fly } from 'svelte/transition'
  import { cubicOut } from 'svelte/easing'
  import { addDays, clockTime, localDateOf, today } from '../lib/dates'
  import { calendar, useCalendarStep } from '../lib/calendar.svelte'
  import { calendarEvents, type CalendarEvent } from '../lib/calendar-events.svelte'
  import { calendarItems, type DatedItem } from '../lib/calendar-items.svelte'
  import { modals } from '../lib/modals.svelte'
  import { glide } from '../lib/scroll-anim'
  import { tip } from '../lib/tooltip.svelte'

  const VISIBLE = 3
  const CHUNK = 30
  const EDGE = 2 // columns from either end before more are added
  const now = today()

  let first = $state(addDays(calendar.day, -CHUNK))
  let count = $state(CHUNK * 2 + VISIBLE)
  let scroller = $state<HTMLDivElement>()
  let focus = $state(calendar.day)
  let dir = $state(1)

  const days = $derived(Array.from({ length: count }, (_, i) => addDays(first, i)))

  $effect(() => {
    if (!calendarItems.loaded) void calendarItems.load()
  })
  let loadTimer: ReturnType<typeof setTimeout> | undefined
  $effect(() => {
    const from = first
    const to = addDays(first, count - 1)
    clearTimeout(loadTimer)
    loadTimer = setTimeout(() => void calendarEvents.load(from, to), 150)
    return () => clearTimeout(loadTimer)
  })

  const colWidth = () => (scroller ? scroller.clientWidth / VISIBLE : 1)
  const indexOf = (day: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${first}T00:00:00Z`)) / 86_400_000)

  function measure() {
    if (!scroller) return
    const i = Math.round(scroller.scrollLeft / colWidth())
    const next = days[Math.max(0, Math.min(days.length - 1, i))]
    if (next && next !== focus) {
      dir = next > focus ? 1 : -1
      focus = next
      calendar.day = next
      calendar.focus = `${next.slice(0, 7)}-01`
    }
  }

  async function extend() {
    const el = scroller
    if (!el) return
    const w = colWidth()
    if (el.scrollLeft < EDGE * w) {
      const keep = el.scrollLeft
      first = addDays(first, -CHUNK)
      count += CHUNK
      await tick()
      el.scrollLeft = keep + CHUNK * w
      if (heading) heading.left += CHUNK * w
    } else if (el.scrollLeft + el.clientWidth > el.scrollWidth - EDGE * w) {
      count += CHUNK
    }
  }

  let frame = 0
  function onScroll() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      measure()
      void extend()
    })
  }

  function toDay(day: string, smooth: boolean) {
    if (!scroller) return
    const left = indexOf(day) * colWidth()
    if (smooth) glide(scroller, { left })
    else scroller.scrollLeft = left
  }

  // steps from where the view is, one column at a time; quick presses stack on the last target
  let heading: { left: number; until: number } | null = null
  useCalendarStep((d) => {
    if (!scroller) return
    const w = colWidth()
    const from = heading && performance.now() < heading.until ? heading.left : Math.round(scroller.scrollLeft / w) * w
    const left = Math.max(0, from + d * w)
    heading = { left, until: performance.now() + 300 }
    glide(scroller, { left })
  }, () => {
    heading = null
    toDay(now, true)
  })

  $effect(() => {
    if (!scroller) return
    void tick().then(() => toDay(focus, false))
  })

  const title = $derived(new Date(`${focus}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }))
  const dayName = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' })
  const dayNum = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

  type Entry = { key: string; event?: CalendarEvent; item?: DatedItem }
  const identity = (e: Entry) => (e.event ? `e:${e.event.id}` : e.item!.key.replace(/:\d{4}-\d{2}-\d{2}$/, ''))

  // a day's things: all-day events, then tasks and campaigns, then timed events by start
  const entriesOf = (d: string): Entry[] => {
    const events = calendarEvents.byDay.get(d) ?? []
    return [
      ...events.filter((e) => e.all_day).map((e) => ({ key: e.id, event: e })),
      ...(calendarItems.byDay.get(d) ?? []).map((i) => ({ key: i.key, item: i })),
      ...events.filter((e) => !e.all_day).sort((a, b) => a.start.localeCompare(b.start)).map((e) => ({ key: e.id, event: e })),
    ]
  }

  // the same thing on consecutive days becomes one bar across their columns, stacked in lanes
  type Span = { id: string; entry: Entry; start: number; end: number; lane: number }
  const layout = $derived.by(() => {
    const perDay = days.map(entriesOf)
    const seen = new Map<string, { entry: Entry; cols: number[] }>()
    perDay.forEach((list, col) => {
      for (const entry of list) {
        const id = identity(entry)
        const s = seen.get(id)
        if (s) s.cols.push(col)
        else seen.set(id, { entry, cols: [col] })
      }
    })
    const spans: Span[] = []
    const spanned = new Set<string>()
    for (const [id, { entry, cols }] of seen) {
      let run = [cols[0]]
      const flush = () => {
        if (run.length > 1) {
          spans.push({ id, entry, start: run[0], end: run[run.length - 1], lane: 0 })
          for (const c of run) spanned.add(`${c}:${id}`)
        }
      }
      for (const c of cols.slice(1)) {
        if (c === run[run.length - 1] + 1) run.push(c)
        else {
          flush()
          run = [c]
        }
      }
      flush()
    }
    spans.sort((a, b) => a.start - b.start || b.end - b.start - (a.end - a.start))
    const laneEnds: number[] = []
    for (const s of spans) {
      let lane = laneEnds.findIndex((end) => end < s.start)
      if (lane === -1) lane = laneEnds.length
      laneEnds[lane] = s.end
      s.lane = lane
    }
    const lists = perDay.map((list, col) => list.filter((e) => !spanned.has(`${col}:${identity(e)}`)))
    return { spans, lanes: laneEnds.length, lists }
  })

  const timeOf = (e: CalendarEvent, d: string) => (localDateOf(e.start) === d ? clockTime(e.start) : '')
  const open = (e: CalendarEvent) => modals.show({ kind: 'calendar-event', event: e })
  const blockRef = (i: DatedItem) => (i.subtask === undefined ? i.task ?? i.campaign ?? null : null)
  const openItem = (i: DatedItem) =>
    i.task ? modals.show({ kind: 'task', task: i.task }) : i.campaign && modals.show({ kind: 'campaign', campaign: i.campaign })
  const itemTip = (i: DatedItem) => `${i.sensitive ? '' : `${i.title}\n`}${i.sub} · ${i.subtask !== undefined ? 'subtask due' : i.due ? 'due' : 'scheduled'}${i.done ? ' · done' : ''}`
  const eventTip = (e: CalendarEvent) => (e.all_day ? e.title : `${clockTime(e.start)} – ${clockTime(e.end)} ${e.title}`)
</script>

<div class="nav">
  <span class="title">
    {#key title}
      <h1 in:fly={{ y: dir * 14, duration: 260, easing: cubicOut }} out:fly={{ y: dir * -14, duration: 200, easing: cubicOut }}>{title}</h1>
    {/key}
  </span>
  {#if focus > now || addDays(focus, VISIBLE - 1) < now}
    <button class="today" onclick={() => toDay(now, true)}>today</button>
  {/if}
</div>

<div class="scroller" bind:this={scroller} onscroll={onScroll} style:--visible={VISIBLE} data-board>
  <div class="track" style:grid-template-rows="auto repeat({layout.lanes}, var(--lane-h)) 1fr">
    {#each days as d, col (d)}
      <div class={['rule', { now: d === now }]} style:grid-column={col + 1}></div>
      <header class={{ past: d < now, now: d === now }} style:grid-column={col + 1}>
        <span class="dow">{dayName(d)}</span>
        <span class="date">{dayNum(d)}</span>
        {#if calendarEvents.configured}
          <button class="add" onclick={() => modals.show({ kind: 'calendar-event', event: null, day: d })} aria-label="new event" {@attach tip('new event')}>+</button>
        {/if}
      </header>
      <div class="list" style:grid-column={col + 1} style:grid-row={layout.lanes + 2}>
        {#each layout.lists[col] ?? [] as entry (entry.key)}
          {#if entry.event?.all_day}
            <button class="ev allday" onclick={() => open(entry.event!)} {@attach tip(eventTip(entry.event))}><span class="text">{entry.event.title || '-'}</span></button>
          {:else if entry.event}
            <button class="ev" onclick={() => open(entry.event!)} {@attach tip(eventTip(entry.event))}>
              <span class="time">{timeOf(entry.event, d)}</span><span class="text">{entry.event.title || '-'}</span>
            </button>
          {:else if entry.item}
            <button class={['ev', 'item', { done: entry.item.done }]} style:--c={entry.item.color} onclick={() => openItem(entry.item!)} {@attach tip(itemTip(entry.item))}>
              <span class={['text', { sensitive: entry.item.sensitive }]}>{entry.item.title}</span><BlockedMark item={blockRef(entry.item)} />{#if entry.item.due}<span class="tag">due</span>{/if}
            </button>
          {/if}
        {/each}
      </div>
    {/each}
    {#each layout.spans as s (s.id + s.start)}
      {#if s.entry.event}
        <button
          class="bar allday"
          style:grid-column="{s.start + 1} / {s.end + 2}"
          style:grid-row={s.lane + 2}
          onclick={() => open(s.entry.event!)}
          {@attach tip(eventTip(s.entry.event))}
        ><span class="text">{s.entry.event.title || '-'}</span></button>
      {:else if s.entry.item}
        <button
          class={['bar', 'item', { done: s.entry.item.done }]}
          style:--c={s.entry.item.color}
          style:grid-column="{s.start + 1} / {s.end + 2}"
          style:grid-row={s.lane + 2}
          onclick={() => openItem(s.entry.item!)}
          {@attach tip(itemTip(s.entry.item))}
        ><span class={['text', { sensitive: s.entry.item.sensitive }]}>{s.entry.item.title}</span><BlockedMark item={blockRef(s.entry.item)} /></button>
      {/if}
    {/each}
  </div>
</div>

<style>
  .nav { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; }
  .title { display: grid; overflow: hidden; }
  .title h1 { grid-area: 1 / 1; font-size: 2rem; font-weight: 400; margin: 0; white-space: nowrap; }
  .today { color: var(--muted); }
  .today:hover { color: var(--fg); }

  .scroller {
    height: calc(100vh - 12rem);
    overflow-x: auto;
    overflow-y: hidden;
    overflow-anchor: none;
    scroll-snap-type: x proximity;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
    container-type: inline-size;
  }
  /* one grid for every day: headers on top, bars in lanes under them, each day's list below */
  .track {
    --lane-h: 1.5rem;
    display: grid;
    grid-auto-columns: calc(100cqw / var(--visible));
    grid-auto-flow: column;
    height: 100%;
    row-gap: 0.2rem;
  }
  .rule { grid-row: 1 / -1; border-left: 1px solid var(--border); }
  .rule.now { background: color-mix(in srgb, var(--accent) 8%, transparent); }
  header {
    grid-row: 1;
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    padding: 0.4rem 0.6rem;
    border-bottom: 1px solid var(--border);
    scroll-snap-align: start;
    min-width: 0;
  }
  .dow { font-size: 0.95rem; }
  .date { font-size: 0.8rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  header.past .dow { color: var(--muted); }
  header.now .dow { font-weight: 700; }
  .add { margin-left: auto; color: var(--muted); opacity: 0; line-height: 1; }
  header:hover .add, .add:focus-visible { opacity: 1; }
  .add:hover { color: var(--fg); }

  .list { min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 0.2rem; padding: 0.2rem 0.6rem 0.4rem; }
  .ev, .bar { display: flex; align-items: baseline; gap: 0.4rem; text-align: left; font-size: 0.85rem; line-height: 1.4; min-width: 0; padding: 0.05rem 0.4rem; }
  .ev:hover { color: var(--muted); }
  .ev.allday { background: var(--bg-raised); }
  .ev.item { border-left: 2px solid var(--c); }
  .ev.item.done, .bar.item.done { color: var(--muted); text-decoration: line-through; }
  .bar { margin: 0 0.6rem; align-items: center; }
  .bar.allday { background: var(--bg-raised); }
  .bar.item { background: color-mix(in srgb, var(--c) 22%, transparent); border-left: 2px solid var(--c); }
  .bar:hover { filter: brightness(1.15); }
  /* a bar's title stays in view while its start is scrolled off to the left */
  .bar .text { position: sticky; left: 0.6rem; }
  .text { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .tag { flex: none; color: var(--muted); font-size: 0.8rem; margin-left: auto; }
  .time { flex: none; color: var(--muted); font-size: 0.8rem; font-variant-numeric: tabular-nums; }
</style>
