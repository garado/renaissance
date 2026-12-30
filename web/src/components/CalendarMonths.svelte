<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import { tick } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import { cubicOut } from 'svelte/easing'
  import { addDays, clockTime, localDateOf, today } from '../lib/dates'
  import { entryDays, entryPeriod, isoWeekOf, period } from '../lib/fuzzy'
  import { api, call } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import { errorMessage } from '../lib/session.svelte'
  import { InfiniteRows, perFrame } from '../lib/infinite-rows.svelte'
  import { calendar, calendarZoom, monthName, useCalendarStep, weekIndex, weekStart } from '../lib/calendar.svelte'
  import { calendarEvents, type CalendarEvent } from '../lib/calendar-events.svelte'
  import { calendarItems, type DatedItem } from '../lib/calendar-items.svelte'
  import { modals } from '../lib/modals.svelte'
  import { glide } from '../lib/scroll-anim'
  import { tip } from '../lib/tooltip.svelte'
  import { usePageKeys } from '../lib/page-keys.svelte'

  let expanded = $state(false)
  const SHOWN = $derived(expanded ? Infinity : 4)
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
  const itemTip = (i: DatedItem) => `${i.sensitive ? '' : `${i.title}\n`}${i.sub} · ${i.subtask !== undefined ? 'subtask due' : i.due ? 'due' : 'scheduled'}${i.done ? ' · done' : ''}`
  const blockRef = (i: DatedItem) => (i.subtask === undefined ? i.task ?? i.campaign ?? null : null)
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

  // drag an item onto another day to move it there
  let dragging = $state<{ entry: Entry; from: string; days: string[] } | null>(null)
  let dropDay = $state<string | null>(null)
  const dayDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000)
  const canDrag = (e: Entry) => (e.event ? !e.event.recurring : true)

  function startDrag(ev: DragEvent, entry: Entry, from: string, days: string[] = [from]) {
    if (!canDrag(entry)) return ev.preventDefault()
    dragging = { entry, from, days }
    ev.dataTransfer?.setData('text/plain', entry.key)
    if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move'
  }

  async function dropOn(day: string) {
    const d = dragging
    dragging = null
    dropDay = null
    if (!d || d.from === day) return
    const delta = dayDiff(d.from, day)
    if (d.entry.event) return moveEvent(d.entry.event, delta)
    const item = d.entry.item!
    if (item.campaign) {
      await boardState.updateCampaign(item.campaign, item.due ? { due_on: day } : { scheduled_on: day })
    } else if (item.task && item.subtask !== undefined) {
      const t = item.task
      const at = item.subtask
      await boardState.updateTask(t, { checklist: t.checklist.map((x, i) => (i === at ? { ...x, due_on: day } : x)) })
    } else if (item.task) {
      const t = item.task
      if (item.due) {
        await boardState.updateTask(t, { due_on: day })
      } else {
        // every entry the dragged days came from moves by the same number of days
        const schedule = t.schedule.map((e) => {
          if (!entryDays(e).some((x) => d.days.includes(x))) return e
          const p = entryPeriod(e)!
          if (p.range) return `${addDays(p.start, delta)}..${addDays(p.end, delta)}`
          return period(e)?.precision === 'day' ? addDays(p.start, delta) : day
        })
        await boardState.updateTask(t, { schedule })
      }
    }
  }

  async function moveEvent(e: CalendarEvent, delta: number) {
    // local calendar days, so the clock time survives a daylight-saving change
    const shift = (v: string) => {
      if (e.all_day) return addDays(v, delta)
      const t = new Date(v)
      t.setDate(t.getDate() + delta)
      return t.toISOString()
    }
    try {
      await call(api.PATCH('/calendar-events/{id}', { params: { path: { id: e.id } }, body: { etag: e.etag, start: shift(e.start), end: shift(e.end) } }))
    } catch (err) {
      calendarEvents.error = errorMessage(err)
    }
    calendarEvents.reload()
  }
  const add = (d: string) => modals.show({ kind: 'calendar-event', event: null, day: d })
  function openDay(d: string) {
    calendar.day = d
    calendarZoom.set('day')
  }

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

  // the same task or event on consecutive days of a week becomes one bar; bars stack in lanes above the cell lists
  type Span = { id: string; entry: Entry; start: number; end: number; lane: number }
  const identity = (e: Entry) => (e.event ? `e:${e.event.id}` : e.item!.key.replace(/:\d{4}-\d{2}-\d{2}$/, ''))

  function layout(days: string[]) {
    const seen = new Map<string, { entry: Entry; cols: number[] }>()
    const perDay = days.map((d) => entriesOf(d))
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
    const cells = new Map(days.map((d, col) => {
      // only as many lanes as the bars crossing this day reach
      const lanes = spans.reduce((n, s) => (s.start <= col && col <= s.end ? Math.max(n, s.lane + 1) : n), 0)
      const room = Math.max(1, SHOWN - lanes)
      const all = perDay[col].filter((e) => !spanned.has(`${col}:${identity(e)}`))
      const shown = all.length > room ? all.slice(0, room - 1) : all
      return [d, { shown, extra: all.length - shown.length, lanes }]
    }))
    return { spans, lanes: laneEnds.length, cells }
  }

  const layouts = $derived(new Map(weeks.map((w) => [w.start, layout(w.days)])))
  const cellOf = (w: string, d: string) => layouts.get(w)?.cells.get(d)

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

  // expanded: every row tall enough for the busiest loaded day, so rows stay one height for scrolling
  const busiest = $derived(
    expanded
      ? Math.max(0, ...[...layouts.values()].flatMap((l) => [...l.cells.values()].map((c) => c.lanes + c.shown.length + (c.extra ? 1 : 0))))
      : 0,
  )
  const dayHeight = $derived(expanded ? `max(7.5rem, ${1.9 + busiest * 1.25}rem)` : '7.5rem')

  usePageKeys({
    toggleAll: () => {
      const keep = focus
      expanded = !expanded
      void tick().then(() => toRow(focus === now.slice(0, 7) && keep === focus ? nowRow - 1 : weekIndex(`${keep}-01`), 'instant'))
    },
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

<div class={["scroller", { dragging: dragging !== null }]} style:--day-h={dayHeight} bind:this={scroller} onscroll={onScroll}>
  <div class="head" aria-hidden="true">
    <span class="wk"></span>
    {#each DOW as d, i (i)}<span class="dow">{d}</span>{/each}
  </div>
  {#each weeks as w (w.i)}
    <div class={['week', { snap: w.days.some((d) => d.endsWith('-01')) }]} data-row>
      <span class="wk">W{String(w.week).padStart(2, '0')}</span>
      {#each w.days as d (d)}
        <div
          class={['day', { out: d.slice(0, 7) !== focus, now: d === now, past: d < now, target: dragging && dropDay === d }]}
          role="gridcell"
          tabindex="-1"
          ondragover={(e) => {
            if (!dragging) return
            e.preventDefault()
            dropDay = d
          }}
          ondragleave={(e) => {
            if (!(e.currentTarget as HTMLElement).contains(e.relatedTarget as Node) && dropDay === d) dropDay = null
          }}
          ondrop={(e) => {
            e.preventDefault()
            void dropOn(d)
          }}
        >
          <span class="top">
            <button class="num" onclick={() => openDay(d)} {@attach tip('open day')}>{Number(d.slice(8))}</button>
            {#if calendarEvents.configured}<button class="add" onclick={() => add(d)} aria-label="new event" {@attach tip('new event')}>+</button>{/if}
          </span>
          <span class="lanes" style:--lanes={cellOf(w.start, d)?.lanes ?? 0} aria-hidden="true"></span>
          {#each cellOf(w.start, d)?.shown ?? [] as entry (entry.key)}
            {#if entry.event}
              <button
                class={['ev', { allday: entry.event.all_day }]}
                draggable={canDrag(entry)}
                ondragstart={(e) => startDrag(e, entry, d)}
                ondragend={() => { dragging = null; dropDay = null }}
                onclick={() => open(entry.event!)}
                {@attach tip(eventTip(entry.event))}
              >
                {#if !entry.event.all_day && startsOn(entry.event, d)}<span class="t">{clockTime(entry.event.start)}</span>{/if}{entry.event.title || '-'}
              </button>
            {:else if entry.item}
              <button
                class={['ev', 'item', { done: entry.item.done, late: entry.item.due && !entry.item.done && d < now }]}
                style:--c={entry.item.color}
                draggable="true"
                ondragstart={(e) => startDrag(e, entry, d)}
                ondragend={() => { dragging = null; dropDay = null }}
                onclick={() => openItem(entry.item!)}
                {@attach tip(itemTip(entry.item))}
              ><span class={['title-text', { sensitive: entry.item.sensitive }]}>{entry.item.title}</span><BlockedMark item={blockRef(entry.item)} />{#if entry.item.due}<span class="t after">due</span>{/if}</button>
            {/if}
          {/each}
          {#if cellOf(w.start, d)?.extra}
            <span class="more">+{cellOf(w.start, d)?.extra} more</span>
          {/if}
        </div>
      {/each}
      <div class="spans">
        {#each layouts.get(w.start)?.spans ?? [] as s (s.id + s.start)}
          {#if s.entry.event}
            <button
              class="bar allday"
              style:grid-column="{s.start + 1} / {s.end + 2}"
              style:grid-row={s.lane + 1}
              draggable={canDrag(s.entry)}
              ondragstart={(e) => startDrag(e, s.entry, w.days[s.start], w.days.slice(s.start, s.end + 1))}
              ondragend={() => { dragging = null; dropDay = null }}
              onclick={() => open(s.entry.event!)}
              {@attach tip(eventTip(s.entry.event))}
            >{s.entry.event.title || '-'}</button>
          {:else if s.entry.item}
            <button
              class={['bar', 'item', { done: s.entry.item.done }]}
              style:--c={s.entry.item.color}
              style:grid-column="{s.start + 1} / {s.end + 2}"
              style:grid-row={s.lane + 1}
              draggable="true"
              ondragstart={(e) => startDrag(e, s.entry, w.days[s.start], w.days.slice(s.start, s.end + 1))}
              ondragend={() => { dragging = null; dropDay = null }}
              onclick={() => openItem(s.entry.item!)}
              {@attach tip(itemTip(s.entry.item))}
            ><span class={{ sensitive: s.entry.item.sensitive }}>{s.entry.item.title}</span><BlockedMark item={blockRef(s.entry.item)} /></button>
          {/if}
        {/each}
      </div>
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
  .week { position: relative; --lane-h: 1.1rem; --lane-gap: 0.1rem; }
  /* room in every cell for the week's bars, which sit on top of it */
  .lanes { flex: none; height: calc(var(--lanes) * (var(--lane-h) + var(--lane-gap))); margin-bottom: calc(var(--lane-gap) * -1); }
  .spans {
    position: absolute;
    left: 3rem;
    right: 0;
    top: 1.6rem;
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    grid-auto-rows: var(--lane-h);
    row-gap: var(--lane-gap);
    pointer-events: none;
  }
  .bar {
    pointer-events: auto;
    margin: 0 0.4rem;
    min-width: 0;
    text-align: left;
    font-size: 0.75rem;
    line-height: var(--lane-h);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    padding: 0 0.3rem;
  }
  .bar.allday { background: var(--bg-raised); }
  .bar.item { background: color-mix(in srgb, var(--c) 22%, transparent); border-left: 2px solid var(--c); }
  .bar.item.done { color: var(--muted); text-decoration: line-through; }
  .bar:hover { filter: brightness(1.15); }
  /* while dragging, bars let the drop through to the day under them */
  .scroller.dragging .bar { pointer-events: none; }
  .day.target { box-shadow: inset 0 0 0 1.5px var(--fg); }
  .ev[draggable='true'], .bar[draggable='true'] { cursor: grab; }
  .head { position: sticky; top: 0; z-index: 1; height: var(--head-h); box-sizing: border-box; align-items: center; background: var(--bg); border-bottom: 1px solid var(--border); }
  .dow, .wk { font-size: 0.75rem; color: var(--muted); padding: 0.2rem 0.4rem; }
  .dow { text-align: center; letter-spacing: 0.05em; }
  .wk { font-variant-numeric: tabular-nums; }
  .week .wk { padding-top: 0.3rem; }
  .day {
    height: var(--day-h, 7.5rem);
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
  .ev.item { border-left: 2px solid var(--c); padding-left: 0.3rem; display: flex; }
  /* the title shortens first so "due" stays visible */
  .ev.item .title-text { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
  .ev .t.after { flex: none; margin: 0 0 0 0.3rem; }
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
