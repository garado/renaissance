<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call, type Campaign, type Front, type Task } from '../lib/api'
  import { addDays, dueText, formatDuration, shortDate, timeAgo } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import { timerState } from '../lib/timer.svelte'
  import { boardState } from '../lib/board.svelte'
  import { frontsState } from '../lib/fronts.svelte'
  import CampaignModal from '../components/CampaignModal.svelte'
  import FrontModal from '../components/FrontModal.svelte'
  import TaskModal from '../components/TaskModal.svelte'
  import WorkLogModal from '../components/WorkLogModal.svelte'

  type WorkLog = components['schemas']['WorkLog']

  const QUIET_DAYS = 7

  let today = $state('')
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let tasks = $state<Task[]>([])
  let logs = $state<WorkLog[]>([])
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
      ;[fronts, campaigns, tasks, logs] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        call(api.GET('/tasks')),
        call(api.GET('/work-logs', { params: { query: { from: addDays(health.today, -13) } } })),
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

  const overdue = $derived(tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on < today))
  const forToday = $derived(tasks.filter((t) =>
    isOpen(t) && !overdue.includes(t) && ((t.scheduled_on !== null && t.scheduled_on <= today) || t.due_on === today)))

  const highPriority = $derived(campaigns.filter((c) => c.status === 'active' && c.priority === 'high'))

  const dueSoon = $derived([
    ...campaigns.filter((c) => isLive(c) && c.due_on !== null && c.due_on >= today && c.due_on <= addDays(today, 7))
      .map((c) => ({ key: c.id, name: c.name, due: c.due_on!, where: front(c.front_id)?.name ?? '', run: () => open(() => (openCampaign = c)) })),
    ...tasks.filter((t) => isOpen(t) && t.due_on !== null && t.due_on > today && t.due_on <= addDays(today, 7))
      .map((t) => ({ key: t.id, name: t.title, due: t.due_on!, where: campaign(t.campaign_id)?.name ?? 'inbox', run: () => open(() => (openTask = t)) })),
  ].sort((a, b) => a.due.localeCompare(b.due)))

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
</script>

{#if error}
  <p class="error">{error}</p>
{/if}

{#if !loaded && !error}
  <p class="muted">loading…</p>
{:else if loaded}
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
