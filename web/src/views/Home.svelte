<script lang="ts">
  import { api, call, type Campaign, type Front, type Task } from '../lib/api'
  import { addDays, dueText, isPast, shortDate } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import { compactDate, period, sortKey } from '../lib/fuzzy'
  import { tip } from '../lib/tooltip.svelte'
  import { modals } from '../lib/modals.svelte'
  import { lastDays, weekCount, weekday, weekTarget, type Habit } from '../lib/habits'
  import { today as localToday } from '../lib/dates'
  import HabitDays from '../components/HabitDays.svelte'

  let today = $state('')
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let tasks = $state<Task[]>([])
  let loaded = $state(false)
  let error = $state<string | null>(null)

  async function load() {
    try {
      const health = await call(api.GET('/health'))
      today = health.today
      ;[fronts, campaigns, tasks] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        call(api.GET('/tasks')),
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

  // reload after a window opened from here closes
  let wasOpen = false
  $effect(() => {
    const open = modals.current !== null
    if (wasOpen && !open) void load()
    wasOpen = open
  })

  const front = (id: string | null | undefined) => fronts.find((f) => f.id === id)
  const campaign = (id: string | null | undefined) => campaigns.find((c) => c.id === id)
  const isOpen = (t: Task) => t.status === 'todo' || t.status === 'started'
  const isLive = (c: Campaign) => c.status !== 'done' && c.status !== 'dropped'

  // active habits of live campaigns, by front then campaign order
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

  // same days as HabitDays, which uses the browser's date
  const habitToday = localToday()
  const habitDays = lastDays(habitToday)

  function replaceHabit(h: Habit) {
    campaigns = campaigns.map((c) =>
      c.id === h.campaign_id ? { ...c, habits: c.habits.map((x) => (x.id === h.id ? h : x)) } : c,
    )
    error = null
  }

  type Column = 'week' | 'month' | 'quarter' | 'year' | 'later'
  const COLUMNS: { id: Column; label: string }[] = [
    { id: 'week', label: 'next 7 days' },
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
      const col: Column = end <= ends.week ? 'week' : end <= ends.month ? 'month' : end <= ends.quarter ? 'quarter' : end <= ends.year ? 'year' : 'later'
      if (col === 'later' && (item.low || end > ends.later)) return
      cols.get(col)!.push(item)
    }
    for (const c of campaigns) {
      const when = c.scheduled_on ?? c.due_on
      if (!isLive(c) || !when) continue
      const due = !c.scheduled_on
      place({
        key: c.id, low: c.priority === 'low', name: c.name, sub: front(c.front_id)?.name ?? '',
        color: front(c.front_id)?.color ?? 'var(--border-strong)', when, due, late: due && isPast(when, today),
        run: () => modals.show({ kind: 'campaign', campaign: c }),
      })
    }
    for (const t of tasks) {
      const when = t.scheduled_on ?? t.due_on
      if (!isOpen(t) || !when) continue
      const due = !t.scheduled_on
      const c = campaign(t.campaign_id)
      place({
        key: t.id, low: t.priority === 'low', name: t.title, sub: c?.name ?? 'inbox',
        color: front(c?.front_id)?.color ?? 'var(--border-strong)', when, due, late: due && isPast(when, today),
        run: () => modals.show({ kind: 'task', task: t }),
      })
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
  {#if habits.length > 0}
    <h1 class="focus-title">Habits</h1>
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
            <span class={['count', { met: weekCount(item.habit, today) >= weekTarget(item.habit, today) }]}>
              {weekCount(item.habit, today)}/{weekTarget(item.habit, today)}
            </span>
        </li>
      {/each}
    </ul>
  {/if}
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
          <p class="muted empty">-</p>
        {/each}
      </section>
    {/each}
  </div>
{/if}

<style>
  .focus-title { font-size: 2rem; font-weight: 400; margin: 0 0 0.25rem; }
  .horizons {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 1.5rem;
  }
  @media (max-width: 60rem) {
    .horizons { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  .horizon { display: flex; flex-direction: column; gap: 0.4rem; min-width: 0; min-height: 4rem; }
  h2 { font-weight: 400; margin: 0 0 0.4rem; }
  p { margin: 0; }
  .error { color: var(--danger); }
  .focus { display: flex; justify-content: space-between; align-items: baseline; gap: 0.75rem; text-align: left; padding-left: 0.5rem; border-left: 2px solid var(--c); }
  .focus .name { overflow-wrap: anywhere; line-height: 1.3; }
  .focus:hover .name { color: var(--muted); }
  .focus .when { font-size: 0.8rem; color: var(--muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .focus .when.danger { color: var(--danger); }
  .empty { font-size: 0.85rem; }
  .habits {
    list-style: none;
    margin: 0 0 2rem;
    padding: 0;
    display: grid;
    grid-template-columns: minmax(0, max-content) max-content max-content;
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
