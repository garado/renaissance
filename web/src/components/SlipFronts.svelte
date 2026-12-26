<script lang="ts">
  import type { components } from '../lib/api-types'
  import { addDays, formatDuration, localDateOf } from '../lib/dates'
  import { pastEntries, slipstreamState, type Entry } from '../lib/slipstream.svelte'
  import WorkLogModal from './WorkLogModal.svelte'

  type WorkLog = components['schemas']['WorkLog']

  /**
   * Slipstream by front, for balance: one column per front, one row per week
   * (newest first). Each cell has a bar for the week's logged time (relative to
   * the busiest cell shown), the campaigns worked on, and how many things were
   * finished. Click a cell for its full log. Older weeks load as you scroll down.
   */

  type Cell = {
    minutes: number
    /** Campaigns worked on, in first-seen order. */
    campaigns: string[]
    finished: number
    /** Every entry, newest day first, for the expanded view. */
    entries: { date: string; entry: Entry }[]
  }

  let sentinel = $state<HTMLElement>()
  let editing = $state<WorkLog | null>(null)
  /** Expanded cells, as "week|frontId". */
  let open = $state<string[]>([])

  /** Monday of the week `date` is in. */
  const weekOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))

  /** Week starts (Mondays), this week first, down to the oldest loaded day's week. */
  const weeks = $derived.by(() => {
    const out: string[] = []
    const { from, today } = slipstreamState
    if (!from || !today) return out
    for (let w = weekOf(today); w >= weekOf(from); w = addDays(w, -7)) out.push(w)
    return out
  })

  const byDay = $derived(pastEntries(slipstreamState.items, localDateOf))

  const key = (week: string, frontId: string | null) => `${week}|${frontId ?? ''}`

  const cells = $derived.by(() => {
    const out = new Map<string, Cell>()
    const cell = (week: string, frontId: string | null) => {
      const k = key(week, frontId)
      if (!out.has(k)) out.set(k, { minutes: 0, campaigns: [], finished: 0, entries: [] })
      return out.get(k)!
    }
    // Campaign names come from the work logs themselves (a log timed on a task is titled by the task).
    for (const item of slipstreamState.items) {
      if (item.kind !== 'work_log') continue
      const c = cell(weekOf(item.on), item.front_id)
      if (!c.campaigns.includes(item.campaign_name)) c.campaigns.push(item.campaign_name)
    }
    const dates = [...byDay.keys()].sort().reverse()
    for (const date of dates) {
      for (const entry of byDay.get(date)!) {
        const c = cell(weekOf(date), entry.frontId)
        c.entries.push({ date, entry })
        if (entry.icon === 'work') c.minutes += entry.minutes ?? 0
        else c.finished += 1
      }
    }
    return out
  })

  /** The busiest cell sets the full bar width, so the bars compare fronts and weeks. */
  const most = $derived(Math.max(1, ...[...cells.values()].map((c) => c.minutes)))

  /** Fronts in their usual order, plus "no front" if anything needs it (inbox tasks). */
  const columns = $derived.by(() => {
    const list = slipstreamState.fronts.map((f) => ({ id: f.id as string | null, name: f.name, color: f.color }))
    if ([...cells.keys()].some((k) => k.endsWith('|'))) list.push({ id: null, name: 'no front', color: 'var(--border-strong)' })
    return list
  })

  /** Logged time per front over everything loaded. */
  const totals = $derived.by(() => {
    const out = new Map<string, number>()
    for (const [k, c] of cells) {
      const front = k.slice(k.indexOf('|') + 1)
      out.set(front, (out.get(front) ?? 0) + c.minutes)
    }
    return out
  })

  /** Work logs by entry key, so clicking one opens it. */
  const logs = $derived(new Map<string, WorkLog>(
    slipstreamState.items.flatMap((i) => (i.kind === 'work_log' ? [[`w:${i.work_log.id}`, i.work_log as WorkLog] as [string, WorkLog]] : [])),
  ))

  const short = (date: string, withMonth = true) =>
    new Date(`${date}T00:00:00Z`)
      .toLocaleDateString('en-GB', { day: 'numeric', month: withMonth ? 'short' : undefined, timeZone: 'UTC' })
      .toLowerCase()

  /** "this week", "last week", "dec 7–13", "nov 30–dec 6". */
  function weekName(monday: string): string {
    const current = weekOf(slipstreamState.today)
    if (monday === current) return 'this week'
    if (monday === addDays(current, -7)) return 'last week'
    const sunday = addDays(monday, 6)
    const sameMonth = monday.slice(0, 7) === sunday.slice(0, 7)
    const [m, d] = short(monday).split(' ').reverse()
    return sameMonth ? `${m} ${d}–${short(sunday, false)}` : `${m} ${d}–${short(sunday).split(' ').reverse().join(' ')}`
  }

  const dayName = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }).toLowerCase()

  function toggle(k: string) {
    open = open.includes(k) ? open.filter((x) => x !== k) : [...open, k]
  }

  // Load older days when the bottom comes into view.
  $effect(() => {
    if (!sentinel) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void slipstreamState.loadPast()
    }, { rootMargin: '600px' })
    observer.observe(sentinel)
    return () => observer.disconnect()
  })
</script>

<div class="grid" style:--cols={columns.length}>
  <div class="head corner"></div>
  {#each columns as col (col.id)}
    <div class="head front" style:--c={col.color}>
      <span class="name">{col.name}</span>
      <span class="total">{totals.get(col.id ?? '') ? formatDuration(totals.get(col.id ?? '')!) : '—'}</span>
    </div>
  {/each}

  {#each weeks as week (week)}
    <div class={['week', { current: week === weekOf(slipstreamState.today) }]}>{weekName(week)}</div>
    {#each columns as col (col.id)}
      {#if cells.get(key(week, col.id))}
        <div class="cell">
        <button class="summary" style:--c={col.color} onclick={() => toggle(key(week, col.id))}>
          <span class="time">
            <span class="bar" style:width="{(100 * cells.get(key(week, col.id))!.minutes) / most}%"></span>
            <span class="num">{cells.get(key(week, col.id))!.minutes ? formatDuration(cells.get(key(week, col.id))!.minutes) : ''}</span>
          </span>
          {#each cells.get(key(week, col.id))!.campaigns as name (name)}
            <span class="campaign">{name}</span>
          {/each}
          {#if cells.get(key(week, col.id))!.finished}
            <span class="finished">✓ {cells.get(key(week, col.id))!.finished} finished</span>
          {/if}
        </button>
        {#if open.includes(key(week, col.id))}
          <ul class="detail">
            {#each cells.get(key(week, col.id))!.entries as { date, entry } (entry.key)}
              <li>
                {#if logs.has(entry.key)}
                  <button class="entry" onclick={() => (editing = logs.get(entry.key)!)}>
                    <span class="day">{dayName(date)}</span>
                    <span><span class="title">{entry.title}</span> <span class="sub">{entry.sub}</span></span>
                  </button>
                {:else}
                  <span class="entry faded">
                    <span class="day">{dayName(date)}</span>
                    <span class="title">✓ {entry.title}</span>
                  </span>
                {/if}
              </li>
            {/each}
          </ul>
        {/if}
        </div>
      {:else}
        <div class="cell empty">—</div>
      {/if}
    {/each}
  {/each}
</div>

<div class="more" bind:this={sentinel}>
  {#if slipstreamState.loadingPast}loading older…{:else}<button class="muted" onclick={() => slipstreamState.loadPast()}>load older</button>{/if}
</div>

{#if editing}
  <WorkLogModal log={editing} onClose={() => (editing = null)} onSaved={() => slipstreamState.reload()} />
{/if}

<style>
  /* Week labels, then equal columns, one per front. */
  .grid {
    display: grid;
    grid-template-columns: 6.5rem repeat(var(--cols), minmax(0, 1fr));
    column-gap: 1rem;
  }

  /* Front names stay at the top while the weeks scroll under them. */
  .head {
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--bg);
    padding: 0.3rem 0 0.4rem;
    border-bottom: 1px solid var(--border-strong);
  }
  .front {
    display: flex;
    flex-direction: column;
    border-top: 3px solid var(--c);
    min-width: 0;
  }
  .front .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .total { font-size: 0.75rem; color: var(--muted); font-variant-numeric: tabular-nums; }
  .corner { border-top: 3px solid transparent; }

  .week {
    grid-column: 1;
    font-size: 0.8rem;
    color: var(--muted);
    padding: 0.6rem 0;
    white-space: nowrap;
    border-bottom: 1px solid var(--border);
  }
  .week.current { color: var(--fg); }

  .cell {
    padding: 0.6rem 0;
    min-width: 0;
    border-bottom: 1px solid var(--border);
  }
  .cell.empty { color: var(--muted); }
  .summary {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    text-align: left;
  }
  .summary:hover .campaign { color: var(--muted); }

  /* The week's time: a bar in the front's colour, then the number. */
  .time {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    margin-bottom: 0.2rem;
  }
  .bar {
    height: 0.45rem;
    min-width: 2px;
    max-width: 70%;
    background: var(--c);
  }
  .num { font-size: 0.75rem; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; }

  .campaign { font-size: 0.85rem; line-height: 1.3; overflow-wrap: anywhere; }
  .finished { font-size: 0.75rem; color: var(--muted); }

  /* A cell's full log, under it in the same column. */
  .detail {
    list-style: none;
    margin: 0;
    padding: 0.4rem 0 0.6rem 0.5rem;
    border-left: 2px solid var(--border-strong);
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
    font-size: 0.8rem;
  }
  .entry {
    display: flex;
    gap: 0.5rem;
    text-align: left;
    line-height: 1.3;
  }
  .day { color: var(--muted); width: 2rem; flex: none; }
  .title { overflow-wrap: anywhere; }
  .sub { color: var(--muted); overflow-wrap: anywhere; }
  button.entry:hover .title { color: var(--muted); }
  .faded { opacity: 0.55; }

  .more { padding: 1.5rem 0; color: var(--muted); font-size: 0.85rem; }
</style>
