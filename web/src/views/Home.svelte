<script lang="ts">
  import BlockedMark from '../components/BlockedMark.svelte'
  import { api, call, type Campaign, type Task } from '../lib/api'
  import { store } from '../lib/store.svelte'
  import { addDays, clockTime, dueText, formatDuration, isPast, localDateOf, shortDate, timeAgo } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import { compactDate, period, sortKey, entryDays } from '../lib/fuzzy'
  import { tip } from '../lib/tooltip.svelte'
  import { modals } from '../lib/modals.svelte'
  import { lastDays, recentCount, recentTarget, weekday, type Habit } from '../lib/habits'
  import { today as localToday } from '../lib/dates'
  import HabitDays from '../components/HabitDays.svelte'
  import MonthHeatmap from '../components/MonthHeatmap.svelte'
  import { isConflict } from '../lib/session.svelte'
  import { ulid } from '../lib/ulid'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import CalendarBlankIcon from 'phosphor-svelte/lib/CalendarBlankIcon'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'
  import TimerIcon from 'phosphor-svelte/lib/TimerIcon'
  import { timerState, type WorkLog } from '../lib/timer.svelte'
  import { daysOf, type CalendarEvent } from '../lib/calendar-events.svelte'
  import { openScheduleDay } from '../lib/calendar.svelte'

  let today = $state('')
  const fronts = $derived(store.fronts)
  const campaigns = $derived(store.campaigns)
  const tasks = $derived(store.tasks)
  let events = $state<CalendarEvent[]>([])
  let backupWarning = $state<string | null>(null)
  let logs = $state<WorkLog[]>([])
  let loaded = $state(false)
  let error = $state<string | null>(null)

  async function load() {
    try {
      const health = await call(api.GET('/health'))
      today = health.today
      // logs and events come in with the store, so worked-on rows don't show and then vanish
      const [, gotLogs, gotEvents] = await Promise.all([
        store.loaded ? store.sync() : store.load(),
        call(api.GET('/work-logs', { params: { query: { from: addDays(today, -30) } } })).catch(() => [] as WorkLog[]),
        call(api.GET('/calendar-events', { params: { query: { from: today, to: addDays(today, 6) } } })).then((r) => r.events, () => [] as CalendarEvent[]),
      ])
      logs = gotLogs
      events = gotEvents
      if (store.error) throw new Error(store.error)
      loaded = true
      error = null
    } catch (err) {
      error = errorMessage(err)
    }
    try {
      const s = await call(api.GET('/settings'))
      const stale = !s.backup_last_at || Date.now() - Date.parse(s.backup_last_at) > 2 * 86_400_000
      backupWarning = !s.backup_dir ? null
        : s.backup_last_error ? `last backup failed: ${s.backup_last_error}`
        : stale ? `no backup since ${s.backup_last_at ? timeAgo(s.backup_last_at) : 'ever'}`
        : null
    } catch {
      backupWarning = null
    }
  }

  $effect(() => {
    void load()
  })

  // reload after a window opened from here closes
  let wasOpen = false
  $effect(() => {
    const open = modals.current !== null
    if (wasOpen && !open) void load()
    wasOpen = open
  })

  let lastRunning: string | null = null
  $effect(() => {
    const id = timerState.running?.log.id ?? null
    if (lastRunning && id !== lastRunning) void load()
    lastRunning = id
  })

  const focused = $derived.by(() => {
    const monday = addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7))
    const live = timerState.running?.log
    let day = 0
    let week = 0
    for (const l of logs) {
      if (l.id === live?.id || !l.minutes || l.worked_on < monday || l.worked_on > today) continue
      week += l.minutes
      if (l.worked_on === today) day += l.minutes
    }
    if (live?.started_at) {
      const m = Math.max(0, Math.floor((timerState.now - Date.parse(live.started_at)) / 60_000))
      week += m
      day += m
    }
    return { day: formatDuration(day) || '0m', week: formatDuration(week) || '0m' }
  })

  const front = (id: string | null | undefined) => fronts.find((f) => f.id === id)
  const campaign = (id: string | null | undefined) => campaigns.find((c) => c.id === id)
  const isOpen = (t: Task) => t.status === 'todo' || t.status === 'started'
  const isLive = (c: Campaign) => c.status !== 'done' && c.status !== 'dropped'

  type HabitItem = { habit: Habit; campaign: Campaign; color: string }
  const habits = $derived.by(() => {
    const frontRank = new Map(fronts.map((f, i) => [f.id, i]))
    return campaigns
      .filter(isLive)
      .map((c, i) => ({ c, i, rank: frontRank.get(c.front_id) ?? Infinity }))
      .sort((a, b) => a.rank - b.rank || a.i - b.i)
      .flatMap(({ c }) =>
        c.habits
          .filter((h) => h.status === 'active')
          .map((h): HabitItem => ({ habit: h, campaign: c, color: front(c.front_id)?.color ?? 'var(--border-strong)' })),
      )
  })

  const dateTitle = new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }).replace(/,/g, '')
  const monthLabel = new Date().toLocaleDateString('en-US', { month: 'long' }).toLowerCase()

  type TodayItem = {
    key: string; name: string; sub: string; color: string; order: string
    label: string; late: boolean; run: () => void; sensitive?: boolean
    tick?: { done: boolean; started: boolean; toggle: () => void; tip: string }
  }
  let tickedHere = $state(new Set<string>())

  function itemsFor(day: string, overdue: boolean): TodayItem[] {
    const out: TodayItem[] = []
    const consider = (due: string | null, scheduled: string[]) => {
      if (overdue && due && isPast(due, day)) return { label: dueText(due, today), late: true, order: `0${sortKey(due)}` }
      if (due && period(due)?.end === day) return { label: 'due', late: false, order: '1' }
      if (scheduled.some((e) => entryDays(e).includes(day))) return { label: 'scheduled', late: false, order: '2' }
      return null
    }
    for (const c of campaigns) {
      if (!isLive(c)) continue
      const hit = consider(c.due_on, c.scheduled_on ? [c.scheduled_on] : [])
      if (!hit) continue
      out.push({
        key: c.id, name: c.name, sub: front(c.front_id)?.name ?? '', color: front(c.front_id)?.color ?? 'var(--border-strong)',
        ...hit, run: () => modals.show({ kind: 'campaign', campaign: c }),
      })
    }
    for (const t of tasks) {
      if (!isOpen(t) && !tickedHere.has(t.id)) continue
      const hit = consider(t.due_on, t.schedule)
      if (!hit) continue
      const c = campaign(t.campaign_id)
      // scheduled and already worked on that day
      if (hit.label === 'scheduled' && c && !loggedHere.has(t.id) && logs.some((l) => l.task_ids.includes(t.id) && l.worked_on === day)) continue
      out.push({
        key: t.id, name: t.title, sub: c?.name ?? 'inbox', color: front(c?.front_id)?.color ?? 'var(--border-strong)',
        ...hit, sensitive: t.sensitive, run: () => modals.show({ kind: 'task', task: t }),
        tick: hit.label === 'scheduled' && c && t.status !== 'done' ? workTick(t, c.id) : doneTick(t),
      })
    }
    for (const t of tasks) {
      if (!isOpen(t)) continue
      const c = campaign(t.campaign_id)
      t.checklist.forEach((item, i) => {
        const key = `${t.id}:${i}`
        if (item.done && !tickedHere.has(key)) return
        const hit = consider(item.due_on ?? null, [])
        if (!hit) return
        out.push({
          key, name: item.text, sub: t.sensitive ? c?.name ?? 'inbox' : t.title, color: front(c?.front_id)?.color ?? 'var(--border-strong)',
          ...hit, sensitive: item.sensitive || t.sensitive, run: () => modals.show({ kind: 'task', task: t }),
          tick: { done: item.done, started: false, toggle: () => tickSubtask(t, i), tip: item.done ? 'undo' : 'mark done' },
        })
      })
    }
    return out.sort((a, b) => a.order.localeCompare(b.order) || a.name.localeCompare(b.name))
  }
  const eventsOn = (day: string) =>
    events
      .filter((e) => daysOf(e).includes(day))
      .sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.start.localeCompare(b.start))
  type Recent = { key: string; name: string; sub: string; color: string; at: string; taskId: string | null; campaignId: string }
  const recent = $derived.by(() => {
    const seen = new Set<string>()
    const out: Recent[] = []
    const timed = logs.filter((l) => l.started_at && l.campaign_id).sort((a, b) => (b.ended_at ?? b.started_at!).localeCompare(a.ended_at ?? a.started_at!))
    for (const l of timed) {
      const key = (l.task_id ?? l.campaign_id)!
      if (seen.has(key)) continue
      seen.add(key)
      const c = campaign(l.campaign_id!)
      if (!c || !isLive(c)) continue
      const task = l.task_id ? tasks.find((x) => x.id === l.task_id) : null
      if (l.task_id && (!task || !isOpen(task))) continue
      out.push({
        key, name: task?.title ?? c.name, sub: task ? c.name : front(c.front_id)?.name ?? '',
        color: front(c.front_id)?.color ?? 'var(--border-strong)', at: l.ended_at ?? l.started_at!,
        taskId: l.task_id, campaignId: c.id,
      })
      if (out.length === 5) break
    }
    return out
  })
  const running = (r: Recent) =>
    timerState.running !== null && (r.taskId ? timerState.running.log.task_id === r.taskId : !timerState.running.log.task_id && timerState.running.log.campaign_id === r.campaignId)
  const resume = (r: Recent) => (r.taskId ? timerState.startTask(r.taskId) : timerState.startCampaign(r.campaignId))

  const todayItems = $derived(today ? itemsFor(today, true) : [])
  const todayEvents = $derived(today ? eventsOn(today) : [])
  const shownAbove = $derived(new Set(todayItems.map((i) => i.key)))

  const doneTick = (t: Task) => ({
    done: t.status === 'done', started: t.status === 'started', toggle: () => tick(t), tip: t.status === 'done' ? 'undo' : 'mark done',
  })
  let loggedHere = $state(new Map<string, WorkLog>())
  const workTick = (t: Task, campaignId: string) => {
    const mine = loggedHere.get(t.id)
    const worked = logs.some((l) => l.task_ids.includes(t.id) && l.worked_on === today)
    return {
      done: worked, started: t.status === 'started', toggle: () => toggleWorked(t, campaignId),
      tip: mine ? 'undo' : worked ? 'worked on today' : 'log work',
    }
  }

  async function toggleWorked(t: Task, campaignId: string) {
    const mine = loggedHere.get(t.id)
    try {
      if (mine) {
        await call(api.PATCH('/work-logs/{id}', { params: { path: { id: mine.id } }, body: { version: mine.version, deleted: true } }))
        logs = logs.filter((l) => l.id !== mine.id)
        const next = new Map(loggedHere)
        next.delete(t.id)
        loggedHere = next
      } else if (!logs.some((l) => l.task_ids.includes(t.id) && l.worked_on === today)) {
        const log = await call(api.POST('/work-logs', { body: { id: ulid(), campaign_id: campaignId, task_id: t.id, worked_on: today } }))
        logs = [log, ...logs]
        loggedHere = new Map(loggedHere).set(t.id, log)
      }
      error = null
    } catch (err) {
      error = errorMessage(err)
    }
  }

  async function tick(t: Task) {
    const status = t.status === 'done' ? 'todo' : 'done'
    try {
      const updated = await call(api.PATCH('/tasks/{id}', { params: { path: { id: t.id } }, body: { version: t.version, status } }))
      store.putTask(updated)
      void store.sync()
      tickedHere = new Set(tickedHere).add(t.id)
      error = null
    } catch (err) {
      error = isConflict(err) ? 'That task changed somewhere else. Showing the latest version.' : errorMessage(err)
      await load()
    }
  }

  async function tickSubtask(t: Task, at: number) {
    try {
      const checklist = t.checklist.map((x, i) => (i === at ? { ...x, done: !x.done } : x))
      const updated = await call(api.PATCH('/tasks/{id}', { params: { path: { id: t.id } }, body: { version: t.version, checklist } }))
      store.putTask(updated)
      void store.sync()
      tickedHere = new Set(tickedHere).add(`${t.id}:${at}`)
      error = null
    } catch (err) {
      error = isConflict(err) ? 'That task changed somewhere else. Showing the latest version.' : errorMessage(err)
      await load()
    }
  }

  const habitToday = localToday()
  const habitDays = lastDays(habitToday)

  function replaceHabit(h: Habit) {
    const c = store.campaign(h.campaign_id)
    if (c) store.putCampaign({ ...c, habits: c.habits.map((x) => (x.id === h.id ? h : x)) })
    void store.sync()
    error = null
  }

  type Column = 'week' | 'month' | 'quarter' | 'year' | 'later'
  const COLUMNS: { id: Column; label: string }[] = [
    { id: 'month', label: 'next 30 days' },
    { id: 'quarter', label: 'next 3 months' },
    { id: 'year', label: 'next 12 months' },
    { id: 'later', label: 'next 5 years' },
  ]
  type Item = { key: string; low: boolean; name: string; sub: string; color: string; when: string; due: boolean; late: boolean; run: () => void }

  const lastDay = (y: number, month: number) => new Date(Date.UTC(y, month, 0)).toISOString().slice(0, 10)
  const addMonths = (day: string, n: number) => {
    const [y, m, d] = day.split('-').map(Number)
    const last = Number(lastDay(y, m + n).slice(8))
    return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
  }
  const ends = $derived(
    today
      ? { week: addDays(today, 7), month: addDays(today, 30), quarter: addMonths(today, 3), year: addMonths(today, 12), later: addMonths(today, 60) }
      : null,
  )

  // scheduled wins over due; an item lands in the smallest column holding its whole period
  const timeline = $derived.by(() => {
    const cols = new Map<Column, Item[]>(COLUMNS.map((c) => [c.id, []]))
    if (!ends) return cols
    const place = (item: Item) => {
      const end = period(item.when)?.end
      if (!end) return
      const col: Column = end <= ends.month ? 'month' : end <= ends.quarter ? 'quarter' : end <= ends.year ? 'year' : 'later'
      if (col === 'later' && (item.low || end > ends.later)) return
      cols.get(col)!.push(item)
    }
    // a campaign shows at the earliest of its own date and its open tasks' dates
    const earliest = new Map<string, { when: string; due: boolean }>()
    const consider = (id: string, when: string | null, due: boolean) => {
      if (!when) return
      const seen = earliest.get(id)
      if (!seen || sortKey(when) < sortKey(seen.when)) earliest.set(id, { when, due })
    }
    for (const c of campaigns) consider(c.id, c.scheduled_on ?? c.due_on, !c.scheduled_on)
    for (const t of tasks) {
      if (!isOpen(t) || !t.campaign_id || shownAbove.has(t.id)) continue
      consider(t.campaign_id, t.scheduled_on ?? t.due_on, !t.scheduled_on)
    }
    for (const c of campaigns) {
      const hit = earliest.get(c.id)
      if (!isLive(c) || !hit) continue
      const { when, due } = hit
      place({
        key: c.id, low: c.priority === 'low', name: c.name, sub: front(c.front_id)?.name ?? '',
        color: front(c.front_id)?.color ?? 'var(--border-strong)', when, due, late: due && isPast(when, today),
        run: () => modals.show({ kind: 'campaign', campaign: c }),
      })
    }
    for (const list of cols.values()) list.sort((a, b) => sortKey(a.when).localeCompare(sortKey(b.when)))
    return cols
  })
</script>

{#snippet dayList(items: TodayItem[], dayEvents: CalendarEvent[], day: string)}
  {#if items.length === 0 && dayEvents.length === 0}
    <p class="muted empty">No tasks or events remaining.</p>
  {:else}
    <ul class="today">
      {#each dayEvents as e (e.id)}
        <li>
          <span class="mark"><CalendarBlankIcon size="1.05rem" /></span>
          <button class="name event" onclick={() => modals.show({ kind: 'calendar-event', event: e })}>
            <span class="title">{e.title || '-'}</span>
          </button>
          <span class="when">{e.all_day ? 'all day' : localDateOf(e.start) === day ? clockTime(e.start) : ''}</span>
        </li>
      {/each}
      {#each items as item (item.key)}
        <li class={{ done: item.tick?.done }}>
          {#if item.tick}
            <button
              class="mark"
              onclick={item.tick.toggle}
              aria-label="{item.name}: {item.tick.tip}"
              {@attach tip(item.tick.tip)}
            >
              {#if item.tick.done}<CheckCircleIcon size="1.05rem" weight="fill" />{:else if item.tick.started}<CircleHalfIcon size="1.05rem" weight="bold" />{:else}<CircleIcon size="1.05rem" weight="bold" />{/if}
            </button>
          {:else}
            <span class="mark"></span>
          {/if}
          <button class="name" style:--c={item.color} onclick={item.run}>
            <span class="line"><span class={['title', { sensitive: item.sensitive }]}>{item.name}</span><BlockedMark id={item.key} /></span>
            <span class="sub">{item.sub}</span>
          </button>
          <span class={['when', { danger: item.late }]}>{item.label}</span>
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if error}
  <p class="error">{error}</p>
{/if}

{#if !loaded && !error}
  <p class="muted">loading…</p>
{:else if loaded}
<div class="home">
  <h1 class="focus-title"><button type="button" class="date-link" onclick={() => openScheduleDay(localToday())}>{dateTitle}</button></h1>
  {#if backupWarning}<a class="error backup" href="#/settings">{backupWarning}</a>{/if}
  <div class="now-row">
  <div class="days-col">
  <section aria-label="today">
  <div class="section-head">
    <h2 class="label">today</h2>
    <span class="focused">{focused.day} today · {focused.week} this week</span>
  </div>
  {@render dayList(todayItems, todayEvents, today)}
  </section>

  </div>

  <div class="days-col">
  <section aria-label="habits">
  <h2 class="label">habits</h2>
  {#if habits.length === 0}
    <p class="muted empty">-</p>
  {:else}
    <ul class="habits">
      <li class="head" aria-hidden="true">
        <span></span>
        <span class="days">{#each habitDays as d (d)}<span class={['dow', { now: d === habitToday }]}>{weekday(d).slice(0, 1).toUpperCase()}</span>{/each}</span>
        <span></span>
      </li>
      {#each habits as item (item.habit.id)}
        <li class="habit" style:--c={item.color}>
          <button
            class="name"
            onclick={() => modals.show({ kind: 'habit', habit: item.habit })}
          >
            <span class="title">{item.habit.name}</span>
            <span class="sub">{item.campaign.name}</span>
          </button>
            <HabitDays habit={item.habit} onChange={replaceHabit} onError={(m) => (error = m)} />
            <span class={['count', { met: recentCount(item.habit, today) >= recentTarget(item.habit, today) }]}>
              {recentCount(item.habit, today)}/{recentTarget(item.habit, today)}
            </span>
        </li>
      {/each}
    </ul>
  {/if}
  </section>

  {#if recent.length > 0}
    <section aria-label="recent">
    <h2 class="label">recent work logs</h2>
    <ul class="today recent">
      {#each recent as r (r.key)}
        <li>
          <button class="mark" onclick={() => resume(r)} disabled={running(r) || timerState.busy} aria-label="time {r.name}" {@attach tip(running(r) ? 'running' : 'start timer')}>
            {#if running(r)}<TimerIcon size="1.05rem" weight="fill" />{:else}<PlayIcon size="1.05rem" />{/if}
          </button>
          <button class="name" style:--c={r.color} onclick={() => modals.show(r.taskId ? { kind: 'task', task: tasks.find((x) => x.id === r.taskId)! } : { kind: 'campaign', campaign: campaign(r.campaignId)! })}>
            <span class="line"><span class="title">{r.name}</span><BlockedMark id={r.key} /></span>
            <span class="sub">{r.sub}</span>
          </button>
          <span class="when">{timeAgo(r.at)}</span>
        </li>
      {/each}
    </ul>
    </section>
  {/if}
  </div>

  <section aria-label="month">
  <h2 class="label month-label">{monthLabel}</h2>
  <MonthHeatmap />
  </section>
  </div>

  <div class="ahead-block">
  <h1 class="focus-title ahead">Looking ahead</h1>
  <div class="horizons">
    {#each COLUMNS as col (col.id)}
      <section class="horizon" aria-label={col.label}>
        <h2 class="label" {@attach tip(col.id === 'later' ? 'excludes low priority items' : undefined)}>{col.label}</h2>
        {#each (timeline.get(col.id) ?? []).filter((i) => !shownAbove.has(i.key)) as item (item.key)}
          <button
            class="focus"
            style:--c={item.color}
            onclick={item.run}
            {@attach tip(`${item.sub} · ${item.due ? dueText(item.when, today) : `scheduled ${shortDate(item.when, today)}`}`)}
          >
            <span class="line"><span class="name">{item.name}</span><BlockedMark id={item.key} /></span>
            <span class={['when', { danger: item.late }]}>{compactDate(item.when, col.id === 'later')}</span>
          </button>
        {:else}
          <p class="muted empty">-</p>
        {/each}
      </section>
    {/each}
  </div>
  </div>
</div>
{/if}

<style>
  .focus-title { font-size: 2rem; font-weight: 400; margin: 0 0 0.25rem; }
  .date-link { font: inherit; padding: 0; text-align: left; }
  .date-link:hover { color: var(--muted); }
  .focus-title.ahead { font-size: 1.75rem; }
  .month-label { padding-left: 0.75rem; padding-bottom: 0.3rem; }
  .home { flex: 1; display: flex; flex-direction: column; }
  .ahead-block { margin-top: auto; min-height: 27rem; }
  .horizons {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 1.5rem;
  }
  @media (max-width: 60rem) {
    .horizons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .horizon { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; min-height: 4rem; }
  .horizon h2 { margin-bottom: 0; }
  h2 { font-weight: 400; margin: 0 0 0.4rem; }
  p { margin: 0; }
  .error { color: var(--danger); }
  .backup { display: block; font-size: 0.85rem; margin-bottom: 0.5rem; }
  .focus { display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem; text-align: left; padding-left: 0.5rem; border-left: 2px solid var(--c); }
  .focus .name { overflow-wrap: anywhere; line-height: 1.3; }
  .focus:hover .name { color: var(--muted); }
  .focus .when { font-size: 0.8rem; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .focus .when.danger { color: var(--danger); }
  .empty { font-size: 0.85rem; }
  .now-row {
    display: grid;
    grid-template-columns: minmax(0, 30rem) minmax(0, 28rem) max-content;
    justify-content: space-between;
    gap: 1.5rem 3rem;
    margin-bottom: 2rem;
  }
  @media (max-width: 60rem) {
    .now-row { grid-template-columns: minmax(0, 1fr); }
  }
  .now-row section { min-width: 0; }
  .section-head { display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
  .focused { font-size: 0.8rem; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
  .days-col { display: flex; flex-direction: column; gap: 1.5rem; min-width: 0; }
  .today {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr) max-content;
    align-items: center;
    gap: 0.4rem 0.75rem;
  }
  .today li { display: contents; }
  .today .mark { display: inline-flex; color: var(--muted); width: 1.05rem; }
  .today .mark:hover { color: var(--fg); }
  .today .name { display: flex; flex-direction: column; text-align: left; overflow-wrap: anywhere; line-height: 1.3; padding-left: 0.5rem; border-left: 2px solid var(--c); margin-right: 0.75rem; }
  .today .name:hover .title { color: var(--muted); }
  .today .name.event { border-left-color: var(--accent); }
  .today .sub { font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
  .today .when { font-size: 0.8rem; color: var(--muted); white-space: nowrap; text-align: right; }
  .today.recent { grid-template-columns: max-content minmax(0, 1fr) max-content; }
  .today .when.danger { color: var(--danger); }
  .today .done .title { text-decoration: line-through; color: var(--muted); }
  .today .done .mark { color: var(--fg); }
  .habits {
    list-style: none;
    margin: -0.5rem 0 0;
    padding: 0;
    display: grid;
    grid-template-columns: minmax(0, 1fr) max-content max-content;
    align-items: center;
    gap: 0.4rem 1.5rem;
  }
  .habits li { display: contents; }
  .habit .name { display: flex; flex-direction: column; text-align: left; overflow-wrap: anywhere; line-height: 1.3; padding-left: 0.5rem; border-left: 2px solid var(--c); }
  .habit .name:hover .title { color: var(--muted); }
  .habit .sub { font-size: 0.65rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--muted); }
  /* rows are two lines tall now, so pull the letters down onto the first row's boxes */
  .head .days { display: inline-flex; gap: 0.3rem; margin-bottom: -0.75rem; }
  .dow { width: 0.9rem; text-align: center; font-size: 0.7rem; color: var(--muted); }
  .dow.now { color: var(--fg); }
  .count { font-size: 0.8rem; color: var(--muted); font-variant-numeric: tabular-nums; min-width: 2em; text-align: right; }
  .count.met { color: var(--fg); }
</style>
