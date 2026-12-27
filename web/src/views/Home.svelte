<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call, type Campaign, type Front, type Task } from '../lib/api'
  import { addDays, dueText, formatDuration, isPast, shortDate, timeAgo } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import { timerState } from '../lib/timer.svelte'
  import { boardState } from '../lib/board.svelte'
  import { frontsState } from '../lib/fronts.svelte'
  import CampaignModal from '../components/CampaignModal.svelte'
  import FrontModal from '../components/FrontModal.svelte'
  import TaskModal from '../components/TaskModal.svelte'
  import WorkLogModal from '../components/WorkLogModal.svelte'
  import { compactDate, period, sortKey } from '../lib/fuzzy'
  import { tip } from '../lib/tooltip.svelte'
  import { toggleDay, weekCount, type Habit } from '../lib/habits'
  import { modals } from '../lib/modals.svelte'

  type WorkLog = components['schemas']['WorkLog']

  const QUIET_DAYS = 7

  let today = $state('')
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let tasks = $state<Task[]>([])
  let logs = $state<WorkLog[]>([])
  let habits = $state<Habit[]>([])
  let loaded = $state(false)
  let error = $state<string | null>(null)

  let openCampaign = $state<Campaign | null>(null)
  let openTask = $state<Task | null>(null)
  let openFront = $state<Front | null>(null)
  let openLog = $state<WorkLog | null>(null)

  async function load() {
    try {
      const health = await call(api.GET('/health'))
      today = health.today
      ;[fronts, campaigns, tasks, logs, habits] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        call(api.GET('/tasks')),
        call(api.GET('/work-logs', { params: { query: { from: addDays(health.today, -13) } } })),
        call(api.GET('/habits', { params: { query: { status: 'active' } } })),
      ])
      loaded = true
      error = null
    } catch (err) {
      error = errorMessage(err)
    }
  }

  $effect(() => {
    void load()
  })

  function open(set: () => void) {
    void boardState.load()
    void frontsState.load()
    set()
  }

  function closed() {
    openCampaign = openTask = openFront = openLog = null
    void load()
  }

  const front = (id: string | null | undefined) => fronts.find((f) => f.id === id)
  const campaign = (id: string | null | undefined) => campaigns.find((c) => c.id === id)
  const isOpen = (t: Task) => t.status === 'todo' || t.status === 'started'
  const isLive = (c: Campaign) => c.status !== 'done' && c.status !== 'dropped'

  const dueWithinWeek = (d: string) => {
    const end = period(d)?.end ?? ''
    return end >= today && end <= addDays(today, 7)
  }

  // not done today first
  const habitsToday = $derived(
    [...habits].sort((a, b) => Number(a.checks.includes(today)) - Number(b.checks.includes(today))),
  )
  let habitError = $state<string | null>(null)
  // reload after a window opened from here closes
  let wasOpen = false
  $effect(() => {
    const open = modals.current !== null
    if (wasOpen && !open) void load()
    wasOpen = open
  })
  async function tickHabit(h: Habit) {
    try {
      const updated = await toggleDay(h, today)
      habits = habits.map((x) => (x.id === h.id ? updated : x))
      habitError = null
    } catch (err) {
      habitError = errorMessage(err)
    }
  }

  const overdue = $derived(tasks.filter((t) => isOpen(t) && t.due_on !== null && isPast(t.due_on, today)))
  const forToday = $derived(tasks.filter((t) =>
    isOpen(t) && !overdue.includes(t) && ((t.scheduled_on !== null && (period(t.scheduled_on)?.start ?? '') <= today) || t.due_on === today)))

  const highPriority = $derived(campaigns.filter((c) => c.status === 'active' && c.priority === 'high'))

  const dueSoon = $derived([
    ...campaigns.filter((c) => isLive(c) && c.due_on !== null && dueWithinWeek(c.due_on))
      .map((c) => ({ key: c.id, name: c.name, due: c.due_on!, where: front(c.front_id)?.name ?? '', run: () => open(() => (openCampaign = c)) })),
    ...tasks.filter((t) => isOpen(t) && t.due_on !== null && dueWithinWeek(t.due_on) && t.due_on !== today)
      .map((t) => ({ key: t.id, name: t.title, due: t.due_on!, where: campaign(t.campaign_id)?.name ?? 'inbox', run: () => open(() => (openTask = t)) })),
  ].sort((a, b) => sortKey(a.due).localeCompare(sortKey(b.due))))

  const quiet = $derived(
    fronts
      .filter((f) => !f.last_touched_at || Date.now() - Date.parse(f.last_touched_at) > QUIET_DAYS * 86_400_000)
      .sort((a, b) => (a.last_touched_at ?? '').localeCompare(b.last_touched_at ?? '')),
  )

  const weekStart = $derived(today ? addDays(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7)) : '')
  const minutesFor = (frontId: string, from: string, to: string) =>
    logs
      .filter((l) => l.worked_on >= from && l.worked_on <= to && campaign(l.campaign_id)?.front_id === frontId)
      .reduce((sum, l) => sum + (l.minutes ?? 0), 0)
  const balance = $derived(
    weekStart
      ? fronts.map((f) => ({
          front: f,
          now: minutesFor(f.id, weekStart, today),
          before: minutesFor(f.id, addDays(weekStart, -7), addDays(weekStart, -1)),
        }))
      : [],
  )
  const most = $derived(Math.max(1, ...balance.map((b) => b.now)))

  const recent = $derived(logs.slice(0, 8))

  type Column = 'week' | 'month' | 'quarter' | 'year' | 'later'
  const COLUMNS: { id: Column; label: string }[] = [
    { id: 'week', label: 'next 7 days' },
    { id: 'month', label: 'next 30 days' },
    { id: 'quarter', label: 'next 3 months' },
    { id: 'year', label: 'next 12 months' },
    { id: 'later', label: 'next 5 years' },
  ]
  type Item = { key: string; campaignId: string | null; isCampaign: boolean; low: boolean; name: string; sub: string; color: string; when: string; due: boolean; late: boolean; run: () => void }

  const lastDay = (y: number, month: number) => new Date(Date.UTC(y, month, 0)).toISOString().slice(0, 10)
  const addMonths = (day: string, n: number) => {
    const [y, m, d] = day.split('-').map(Number)
    const last = Number(lastDay(y, m + n).slice(8))
    return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
  }
  const ends = $derived.by(() => {
    if (!today) return null
    const y = Number(today.slice(0, 4))
    const m = Number(today.slice(5, 7))
    return { week: addDays(today, 7), month: addDays(today, 30), quarter: addMonths(today, 3), year: addMonths(today, 12), later: addMonths(today, 60) }
  })

  // scheduled wins over due; an item lands in the smallest column holding its whole period
  const timeline = $derived.by(() => {
    const cols = new Map<Column, Item[]>(COLUMNS.map((c) => [c.id, []]))
    if (!ends) return cols
    const place = (item: Item) => {
      const end = period(item.when)?.end
      if (!end) return
      const col: Column = end <= ends.week ? 'week' : end <= ends.month ? 'month' : end <= ends.quarter ? 'quarter' : end <= ends.year ? 'year' : 'later'
      if (col === 'later' && (item.low || end > ends.later)) return
      cols.get(col)!.push(item)
    }
    for (const c of campaigns) {
      const when = c.scheduled_on ?? c.due_on
      if (!isLive(c) || !when) continue
      const due = !c.scheduled_on
      place({ key: c.id, campaignId: c.id, isCampaign: true, low: c.priority === 'low', name: c.name, sub: front(c.front_id)?.name ?? '', color: front(c.front_id)?.color ?? 'var(--border-strong)', when, due, late: due && isPast(when, today), run: () => open(() => (openCampaign = c)) })
    }
    for (const t of tasks) {
      const when = t.scheduled_on ?? t.due_on
      if (!isOpen(t) || !when) continue
      const due = !t.scheduled_on
      const c = campaign(t.campaign_id)
      place({ key: t.id, campaignId: t.campaign_id, isCampaign: false, low: t.priority === 'low', name: t.title, sub: c?.name ?? 'inbox', color: front(c?.front_id)?.color ?? 'var(--border-strong)', when, due, late: due && isPast(when, today), run: () => open(() => (openTask = t)) })
    }
    for (const list of cols.values()) list.sort((a, b) => sortKey(a.when).localeCompare(sortKey(b.when)))
    return cols
  })

</script>

{#if error}
  <p class="error">{error}</p>
{/if}

{#if !loaded && !error}
  <p class="muted">loading…</p>
{:else if loaded}
  <h1 class="focus-title">Current focus</h1>
  <div class="horizons">
    {#each COLUMNS as col (col.id)}
      <section class="horizon" aria-label={col.label}>
        <h2 class="label" {@attach tip(col.id === 'later' ? 'excludes low priority items' : undefined)}>{col.label}</h2>
        {#each timeline.get(col.id) ?? [] as item (item.key)}
          <button
            class="focus"
            style:--c={item.color}
            onclick={item.run}
            {@attach tip(`${item.sub} · ${item.due ? dueText(item.when, today) : `scheduled ${shortDate(item.when, today)}`}`)}
          >
            <span class="name">{item.name}</span>
            <span class={['when', { danger: item.late }]}>{compactDate(item.when, col.id === 'later')}</span>
          </button>
        {:else}
          <p class="muted empty">—</p>
        {/each}
      </section>
    {/each}
  </div>

  <div class="grid">
    <section>
      <h2 class="label">today</h2>
      {#if timerState.running}
        <p class="running">⏱ {timerState.label} <span class="muted">{timerState.elapsed}</span></p>
      {/if}
      {#each overdue as t (t.id)}
        <button class="item" onclick={() => open(() => (openTask = t))}>
          <span>{t.title}</span><span class="danger">{dueText(t.due_on!, today)}</span>
        </button>
      {/each}
      {#each forToday as t (t.id)}
        <button class="item" onclick={() => open(() => (openTask = t))}>
          <span>{t.title}</span><span class="muted">{t.due_on === today ? 'due today' : 'scheduled'}</span>
        </button>
      {/each}
      {#if !timerState.running && overdue.length === 0 && forToday.length === 0}
        <p class="muted">nothing scheduled or due</p>
      {/if}
    </section>

    {#if habits.length > 0}
      <section>
        <h2 class="label">habits</h2>
        {#each habitsToday as h (h.id)}
          <div class="habit">
            <button
              class={['tick', { on: h.checks.includes(today) }]}
              onclick={() => tickHabit(h)}
              aria-label="{h.name}: {h.checks.includes(today) ? 'done today' : 'not done today'}"
              aria-pressed={h.checks.includes(today)}
            ></button>
            <button class="habit-name" onclick={() => modals.show({ kind: 'habit', habit: h })}>{h.name}</button>
            <span class="muted habit-count">{weekCount(h, today)}/{h.per_week} this week</span>
          </div>
        {/each}
        {#if habitError}<p class="error">{habitError}</p>{/if}
      </section>
    {/if}

    <section>
      <h2 class="label">this week <span class="sub">last week</span></h2>
      {#each balance as { front: f, now, before } (f.id)}
        <div class="bal">
          <span class="name">{f.name}</span>
          <span class="barcell">
            {#if now}<span class="bar" style:--c={f.color} style:width="{(100 * now) / most}%"></span>{/if}
            <span class={now ? '' : 'muted'}>{now ? formatDuration(now) : '—'}</span>
          </span>
          <span class="muted">{before ? formatDuration(before) : '—'}</span>
        </div>
      {/each}
    </section>

    <section>
      <h2 class="label">high priority</h2>
      {#each highPriority as c (c.id)}
        <button class="item" onclick={() => open(() => (openCampaign = c))}>
          <span>{c.name}</span><span class="muted">{front(c.front_id)?.name ?? ''}</span>
        </button>
      {:else}
        <p class="muted">none</p>
      {/each}
    </section>

    <section>
      <h2 class="label">going quiet</h2>
      {#each quiet as f (f.id)}
        <button class="item" onclick={() => open(() => (openFront = f))}>
          <span><span class="swatch" style:--c={f.color}></span>{f.name}</span>
          <span class="muted">{f.last_touched_at ? `updated ${timeAgo(f.last_touched_at)}` : 'never updated'}</span>
        </button>
      {:else}
        <p class="muted">every front updated this week</p>
      {/each}
    </section>

    <section>
      <h2 class="label">due soon</h2>
      {#each dueSoon as d (d.key)}
        <button class="item" onclick={d.run}>
          <span>{d.name} <span class="muted small">{d.where}</span></span><span class="muted">{shortDate(d.due, today)}</span>
        </button>
      {:else}
        <p class="muted">nothing in the next 7 days</p>
      {/each}
    </section>

    <section>
      <h2 class="label">recent logs</h2>
      {#each recent as l (l.id)}
        <button class="item" onclick={() => open(() => (openLog = l))}>
          <span>{l.task_title ?? campaign(l.campaign_id)?.name ?? ''}{#if l.minutes}<span class="muted dur">({formatDuration(l.minutes)})</span>{/if}</span>
          <span class="muted">{shortDate(l.worked_on, today)}</span>
        </button>
      {:else}
        <p class="muted">nothing logged in two weeks</p>
      {/each}
    </section>
  </div>
{/if}

{#if openCampaign}
  <CampaignModal campaign={openCampaign} editor={boardState} onClose={closed} />
{:else if openTask}
  <TaskModal task={openTask} onClose={closed} />
{:else if openFront}
  <FrontModal front={openFront} onClose={closed} />
{:else if openLog}
  <WorkLogModal log={openLog} onClose={closed} />
{/if}

<style>
  .focus-title { font-size: 2rem; font-weight: 400; margin: 0 0 1rem; }
  .horizons {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 1.5rem;
    margin-bottom: 2.5rem;
    padding-bottom: 1.5rem;
    border-bottom: 1px solid var(--border);
  }
  @media (max-width: 60rem) {
    .horizons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .horizon { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; min-height: 4rem; }
  .focus { display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem; text-align: left; padding-left: 0.5rem; border-left: 2px solid var(--c); }
  .focus .name { overflow-wrap: anywhere; line-height: 1.3; }
  .focus:hover .name { color: var(--muted); }
  .focus .when { font-size: 0.8rem; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .focus .when.danger { color: var(--danger); }
  .empty { font-size: 0.85rem; }

  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(22rem, 1fr));
    gap: 2.5rem 4rem;
  }
  section { display: flex; flex-direction: column; gap: 0.35rem; min-width: 0; }
  h2 { font-weight: 400; margin: 0 0 0.4rem; }
  h2 .sub { float: right; }
  p { margin: 0; }
  .error, .danger { color: var(--danger); }
  .running { color: var(--danger); }

  .item {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    text-align: left;
  }
  .item > span:first-child { overflow-wrap: anywhere; }
  .item > span:last-child { white-space: nowrap; font-size: 0.85rem; }
  .item:hover > span:first-child { color: var(--muted); }
  .habit { display: flex; align-items: baseline; gap: 0.6rem; padding: 0.15rem 0; }
  .tick { width: 0.85rem; height: 0.85rem; border-radius: 50%; border: 1.5px solid var(--fg); padding: 0; flex: none; align-self: center; }
  .tick.on { background: var(--fg); }
  .habit-name { flex: 1; min-width: 0; text-align: left; overflow-wrap: anywhere; }
  .habit-name:hover { color: var(--muted); }
  .habit-count { white-space: nowrap; font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .small { font-size: 0.8rem; margin-left: 0.3rem; }
  .dur { margin-left: 0.3em; }

  .swatch {
    display: inline-block;
    width: 0.6rem;
    height: 0.6rem;
    margin-right: 0.5rem;
    background: var(--c);
  }

  .bal {
    display: grid;
    grid-template-columns: 7rem 1fr 4rem;
    align-items: center;
    gap: 0.75rem;
    font-size: 0.9rem;
  }
  .bal .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bal > span:last-child { text-align: right; font-variant-numeric: tabular-nums; }
  .barcell { display: flex; align-items: center; gap: 0.5rem; font-variant-numeric: tabular-nums; min-width: 0; }
  .bar { height: 0.45rem; max-width: 75%; background: var(--c); flex: none; }
</style>
