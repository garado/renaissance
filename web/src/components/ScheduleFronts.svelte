<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import type { components } from '../lib/api-types'
  import { addDays, formatDuration, localDateOf } from '../lib/dates'
  import { isoWeekOf } from '../lib/fuzzy'
  import { pastEntries, scheduleState, type Entry } from '../lib/schedule.svelte'
  import WorkLogModal from './WorkLogModal.svelte'

  type WorkLog = components['schemas']['WorkLog']

  type Cell = {
    minutes: number
    campaigns: string[]
    finished: number
    entries: { date: string; entry: Entry }[]
  }

  let sentinel = $state<HTMLElement>()
  let editing = $state<WorkLog | null>(null)
  let open = $state<string[]>([])

  const weekOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7))

  const weeks = $derived.by(() => {
    const out: string[] = []
    const { from, today } = scheduleState
    if (!from || !today) return out
    for (let w = weekOf(today); w >= weekOf(from); w = addDays(w, -7)) out.push(w)
    return out
  })

  const byDay = $derived(pastEntries(scheduleState.items, localDateOf, { notes: scheduleState.showNotes.on }))

  const key = (week: string, frontId: string | null) => `${week}|${frontId ?? ''}`

  const cells = $derived.by(() => {
    const out = new Map<string, Cell>()
    const cell = (week: string, frontId: string | null) => {
      const k = key(week, frontId)
      if (!out.has(k)) out.set(k, { minutes: 0, campaigns: [], finished: 0, entries: [] })
      return out.get(k)!
    }
    for (const item of scheduleState.items) {
      if (item.kind !== 'work_log') continue
      const w = item.work_log
      if (!scheduleState.showNotes.on && w.minutes === null && !(w.started_at && !w.ended_at)) continue
      const c = cell(weekOf(item.on), item.front_id)
      const name = item.campaign_name ?? 'journal'
      if (!c.campaigns.includes(name)) c.campaigns.push(name)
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

  const most = $derived(Math.max(1, ...[...cells.values()].map((c) => c.minutes)))

  const columns = $derived.by(() => {
    const list = scheduleState.fronts.map((f) => ({ id: f.id as string | null, name: f.name, color: f.color }))
    if ([...cells.keys()].some((k) => k.endsWith('|'))) list.push({ id: null, name: 'no front', color: 'var(--border-strong)' })
    return list
  })

  const totals = $derived.by(() => {
    const out = new Map<string, number>()
    for (const [k, c] of cells) {
      const front = k.slice(k.indexOf('|') + 1)
      out.set(front, (out.get(front) ?? 0) + c.minutes)
    }
    return out
  })

  const logs = $derived(new Map<string, WorkLog>(
    scheduleState.items.flatMap((i) => (i.kind === 'work_log' ? [[`w:${i.work_log.id}`, i.work_log as WorkLog] as [string, WorkLog]] : [])),
  ))

  const short = (date: string, withMonth = true) =>
    new Date(`${date}T00:00:00Z`)
      .toLocaleDateString('en-GB', { day: 'numeric', month: withMonth ? 'short' : undefined, timeZone: 'UTC' })
      .toLowerCase()

  const weekRange = (monday: string) => `${short(monday, false)}–${short(addDays(monday, 6), false)}`

  function weekTag(monday: string): string {
    const current = weekOf(scheduleState.today)
    if (monday === current) return 'This week'
    if (monday === addDays(current, -7)) return 'Last week'
    return `W${isoWeekOf(monday).week}`
  }

  // month name above the first week of each month (weeks run newest first)
  const monthOf = (monday: string) =>
    new Date(`${monday}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  const monthAbove = (i: number) => (i === 0 || monthOf(weeks[i]) !== monthOf(weeks[i - 1]) ? monthOf(weeks[i]) : null)

  const dayName = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }).toLowerCase()

  function toggle(k: string) {
    open = open.includes(k) ? open.filter((x) => x !== k) : [...open, k]
  }

  $effect(() => {
    if (!sentinel) return
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void scheduleState.loadPast()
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
      <span class="total">{totals.get(col.id ?? '') ? formatDuration(totals.get(col.id ?? '')!) : ''}</span>
    </div>
  {/each}

  {#each weeks as week, i (week)}
    {#if monthAbove(i)}<div class="month">{monthAbove(i)}</div>{/if}
    <div class={['week', { current: week === weekOf(scheduleState.today) }]}>
      <span class="range">{weekRange(week)}</span>
      <span class="tag">{weekTag(week)}</span>
    </div>
    {#each columns as col (col.id)}
      {#if cells.get(key(week, col.id))}
        <div class={['cell', { current: week === weekOf(scheduleState.today) }]}>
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
                    <span><span class="title">{entry.title}</span><BlockedMark id={entry.refId} /> <span class="sub">{entry.sub}</span></span>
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
        <div class={['cell', 'empty', { current: week === weekOf(scheduleState.today) }]}></div>
      {/if}
    {/each}
  {/each}
</div>

<div class="more" bind:this={sentinel}>
  {#if scheduleState.loadingPast}loading older…{:else}<button class="muted" onclick={() => scheduleState.loadPast()}>load older</button>{/if}
</div>

{#if editing}
  <WorkLogModal log={editing} onClose={() => (editing = null)} onSaved={() => scheduleState.reload()} />
{/if}

<style>
  .grid {
    display: grid;
    grid-template-columns: 7.5rem repeat(var(--cols), minmax(0, 1fr));
    column-gap: 1rem;
  }

  .head {
    position: sticky;
    top: 0;
    z-index: 2;
    background: var(--bg);
    padding: 0.3rem 0 0.4rem;
    box-shadow: 0.5rem 0 0 var(--bg), -0.5rem 0 0 var(--bg);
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
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    padding: 0.6rem 0;
    white-space: nowrap;
  }
  .range { font-variant-numeric: tabular-nums; }
  .tag { font-size: 0.75rem; color: var(--muted); }
  .week.current .range { font-weight: 700; }
  .week.current .tag { color: var(--fg); }
  .month { grid-column: 1 / -1; padding: 0.3rem 0 0; font-weight: 700; border-top: 1px solid var(--border); }
  .head + .month { border-top: none; }

  /* this week's row tinted like today in the timeline; opaque so the gap-filling shadows can overlap */
  .current {
    --tint: color-mix(in srgb, var(--accent) 14%, var(--bg));
    background: var(--tint);
    box-shadow: 0.5rem 0 0 var(--tint), -0.5rem 0 0 var(--tint);
  }

  .cell {
    padding: 0.6rem 0;
    min-width: 0;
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
