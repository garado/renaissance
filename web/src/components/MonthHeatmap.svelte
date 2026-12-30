<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import { addDays, clockTime, localDateOf, shortDate, today } from '../lib/dates'
  import { calendarEvents, type CalendarEvent } from '../lib/calendar-events.svelte'
  import { calendarItems, type DatedItem } from '../lib/calendar-items.svelte'
  import { modals } from '../lib/modals.svelte'
  import { tip } from '../lib/tooltip.svelte'

  const FULL = 5
  const DOW = ['S', 'M', 'T', 'W', 'T', 'F', 'S']

  const now = today()
  const [y, m] = now.split('-').map(Number)
  const first = `${now.slice(0, 7)}-01`
  const length = new Date(Date.UTC(y, m, 0)).getUTCDate()
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay()
  const days = Array.from({ length }, (_, i) => addDays(first, i))

  let selected = $state<string | null>(null)

  $effect(() => {
    if (!calendarItems.loaded) void calendarItems.load()
    void calendarEvents.load(first, addDays(first, length - 1))
  })

  const openItems = (d: string) => calendarItems.byDay.get(d)?.filter((i) => !i.done) ?? []
  const count = (d: string) => (calendarEvents.byDay.get(d)?.length ?? 0) + openItems(d).length
  const fill = (n: number) => (n === 0 ? 0 : Math.round(25 + (75 * (Math.min(n, FULL) - 1)) / (FULL - 1)))

  const events = $derived(selected ? calendarEvents.byDay.get(selected) ?? [] : [])
  const items = $derived(selected ? openItems(selected) : [])

  const startsOn = (e: CalendarEvent, d: string) => (e.all_day ? e.start : localDateOf(e.start)) === d
  const openItem = (i: DatedItem) =>
    i.task ? modals.show({ kind: 'task', task: i.task }) : i.campaign && modals.show({ kind: 'campaign', campaign: i.campaign })
</script>

<div class="heat">
  {#each DOW as d, i (i)}<span class="dow">{d}</span>{/each}
  {#each { length: lead }, i (i)}<span></span>{/each}
  {#each days as d (d)}
    <button
      class={['day', { now: d === now, past: d < now, selected: d === selected }]}
      style:--fill="{fill(count(d))}%"
      onclick={() => (selected = selected === d ? null : d)}
      aria-pressed={d === selected}
    >{Number(d.slice(8))}</button>
  {/each}
</div>

{#if selected}
  <div class="list">
    <span class="label">{shortDate(selected, now)} ({events.length + items.length})</span>
    {#each events as e (e.id)}
      <button class="entry" onclick={() => modals.show({ kind: 'calendar-event', event: e })}>
        {#if !e.all_day && startsOn(e, selected)}<span class="t">{clockTime(e.start)}</span>{/if}{e.title || '-'}
      </button>
    {/each}
    {#each items as i (i.key)}
      <button class="entry item" style:--c={i.color} onclick={() => openItem(i)} {@attach tip(i.sub)}>
        {#if i.due}<span class="t">due</span>{/if}<span class={{ sensitive: i.sensitive }}>{i.title}</span><BlockedMark item={i.subtask === undefined ? i.task ?? i.campaign : null} />
      </button>
    {/each}
    {#if events.length + items.length === 0}<span class="muted none">-</span>{/if}
  </div>
{/if}

<style>
  .heat {
    display: grid;
    grid-template-columns: repeat(7, 2rem);
    gap: 0.25rem;
    justify-content: start;
  }
  .dow { font-size: 0.7rem; color: var(--muted); text-align: center; }
  .day {
    width: 2rem;
    height: 2rem;
    border-radius: 50%;
    font-size: 0.75rem;
    font-variant-numeric: tabular-nums;
    display: grid;
    place-items: center;
    padding: 0;
    background: color-mix(in srgb, var(--accent) var(--fill), transparent);
  }
  .day.past { color: var(--muted); }
  .day.now { box-shadow: inset 0 0 0 1.5px var(--fg); color: var(--fg); }
  .day.selected { text-decoration: underline; text-underline-offset: 0.2em; color: var(--fg); }
  .list { display: flex; flex-direction: column; gap: 0.2rem; margin-top: 0.75rem; max-width: 15.5rem; }
  .list .label { margin-bottom: 0.1rem; }
  .entry { text-align: left; font-size: 0.85rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .entry:hover { color: var(--muted); }
  .entry.item { border-left: 2px solid var(--c); padding-left: 0.4rem; }
  .t { color: var(--muted); margin-right: 0.35rem; font-variant-numeric: tabular-nums; }
  .none { font-size: 0.85rem; }
</style>
