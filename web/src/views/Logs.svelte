<script lang="ts">
  import WorkLogModal from '../components/WorkLogModal.svelte'
  import type { Campaign, Front } from '../lib/api'
  import { addDays, formatDuration } from '../lib/dates'
  import { workLogsState, type WorkLog } from '../lib/worklogs.svelte'

  let editing = $state<WorkLog | null>(null)
  let sentinel = $state<HTMLElement>()

  type Row = { log: WorkLog; campaign?: Campaign; front?: Front }

  /** Logs grouped by day, newest day first (the server sends them in that order). */
  const days = $derived.by(() => {
    const out: { date: string; logs: Row[]; minutes: number }[] = []
    for (const log of workLogsState.logs) {
      let day = out.at(-1)
      if (day?.date !== log.worked_on) out.push((day = { date: log.worked_on, logs: [], minutes: 0 }))
      const campaign = workLogsState.campaign(log.campaign_id)
      day.logs.push({ log, campaign, front: workLogsState.front(campaign?.front_id) })
      day.minutes += log.minutes ?? 0
    }
    return out
  })

  /** Monday of the current week. */
  const weekStart = $derived.by(() => {
    const t = workLogsState.today
    if (!t) return ''
    const weekday = (new Date(`${t}T00:00:00Z`).getUTCDay() + 6) % 7 // Monday = 0
    return addDays(t, -weekday)
  })

  const total = (since: string) =>
    workLogsState.logs.filter((l) => l.worked_on >= since).reduce((sum, l) => sum + (l.minutes ?? 0), 0)
  const thisWeek = $derived(weekStart ? total(weekStart) : 0)
  const last30 = $derived(workLogsState.today ? total(addDays(workLogsState.today, -29)) : 0)

  const dayName = (date: string) => {
    if (date === workLogsState.today) return 'today'
    if (date === addDays(workLogsState.today, -1)) return 'yesterday'
    return new Date(`${date}T00:00:00Z`)
      .toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
      .toLowerCase()
  }

  const time = (m: number) => (m > 0 ? formatDuration(m) : '0m')

  $effect(() => {
    void workLogsState.init()
    workLogsState.live.start()
    return () => workLogsState.live.stop()
  })

  // Load older logs when the bottom of the list comes into view.
  $effect(() => {
    if (!sentinel) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void workLogsState.loadOlder()
    }, { rootMargin: '400px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  })
</script>

<div class="bar muted">
  {#if workLogsState.loaded}
    <span>this week <span class="num">{time(thisWeek)}</span></span>
    <span>last 30 days <span class="num">{time(last30)}</span></span>
  {/if}
</div>

{#if workLogsState.error}
  <p class="error">
    {workLogsState.error}
    <button onclick={() => (workLogsState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if !workLogsState.loaded && !workLogsState.error}
  <p class="muted">loading…</p>
{:else if workLogsState.loaded}
  {#if days.length === 0}
    <p class="muted">No work logged in the last 30 days. Use <span class="plain">+ log work</span> at the top.</p>
  {/if}

  <div class="days">
    {#each days as day (day.date)}
      <section>
        <header>
          <span class={{ today: day.date === workLogsState.today }}>{dayName(day.date)}</span>
          <span class="muted num">{day.minutes ? time(day.minutes) : ''}</span>
        </header>
        <ul>
          {#each day.logs as { log, campaign, front } (log.id)}
            <li>
              <button class="log" style:--c={front?.color ?? 'var(--border-strong)'} onclick={() => (editing = log)}>
                <span class="main">
                  <!-- Timed on a task: the task is the title, its campaign leads the line under it. -->
                  <!-- "Be a good in-law (3h)": the duration rides on the title. -->
                  <span class="name">{log.task_title ?? campaign?.name ?? 'unknown campaign'}{#if log.minutes && !(log.started_at && !log.ended_at)}<span class="duration">({formatDuration(log.minutes)})</span>{/if}</span>
                  {#if log.started_at && !log.ended_at}
                    <span class="sub"><span class="running">running</span>{log.task_title ? ` · ${campaign?.name ?? ''}` : ''}</span>
                  {:else if log.task_title}
                    <span class="sub">{campaign?.name ?? ''}</span>
                  {/if}
                  <!-- The note is the log's own words: normal text, not a grey subtitle. -->
                  {#if log.note}<span class="note">{log.note}</span>{/if}
                </span>
                <span class="front">{front?.name ?? ''}</span>
              </button>
            </li>
          {/each}
        </ul>
      </section>
    {/each}
  </div>

  <div class="more" bind:this={sentinel}>
    {#if workLogsState.loadingOlder}loading older…{:else}<button class="muted" onclick={() => workLogsState.loadOlder()}>load older</button>{/if}
  </div>
{/if}

{#if editing}
  <WorkLogModal log={editing} onClose={() => (editing = null)} onSaved={() => workLogsState.reload()} />
{/if}

<style>
  .bar {
    display: flex;
    gap: 2rem;
    margin-bottom: 1.25rem;
  }
  .num { color: var(--fg); font-variant-numeric: tabular-nums; margin-left: 0.3rem; }

  .error {
    color: var(--danger);
    margin: 0 0 1rem;
    display: flex;
    gap: 0.75rem;
  }
  .plain { color: var(--fg); }

  .days {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    border-bottom: 1px solid var(--border);
    padding-bottom: 0.25rem;
    margin-bottom: 0.35rem;
  }
  header .num { margin-left: 0; }
  .today { text-decoration: underline; text-underline-offset: 0.25em; }

  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.35rem; }

  .log {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    text-align: left;
    padding: 0.2rem 0;
  }
  /* The title's left edge is the front's colour; the lines under it line up with the title text. */
  .main {
    --inset: calc(0.6rem + 2px);
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .name { overflow-wrap: anywhere; padding-left: 0.6rem; border-left: 2px solid var(--c); }
  .sub { font-size: 0.75rem; color: var(--muted); overflow-wrap: anywhere; padding-left: var(--inset); }
  .note { overflow-wrap: anywhere; white-space: pre-line; padding-left: var(--inset); }
  /* A margin, not a space: Svelte trims leading whitespace inside the span. */
  .duration { color: var(--muted); margin-left: 0.3em; }
  .running { color: var(--danger); }
  .front { font-size: 0.75rem; color: var(--muted); white-space: nowrap; }
  .log:hover .name { color: var(--muted); }

  .more { padding: 1.5rem 0; color: var(--muted); font-size: 0.85rem; }
</style>
