<script lang="ts" module>
  import type { Campaign, Front, Task } from '../lib/api'
  import type { CalendarEvent } from '../lib/calendar-events.svelte'

  export interface Command {
    label: string
    run: () => void
  }

  export type Picked =
    | { kind: 'campaign'; campaign: Campaign }
    | { kind: 'task'; task: Task }
    | { kind: 'front'; front: Front }
    | { kind: 'calendar-event'; event: CalendarEvent; day: string }
</script>

<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import { api, call } from '../lib/api'
  import { errorMessage } from '../lib/session.svelte'
  import { addDays, localDateOf, shortDate, today } from '../lib/dates'

  let { commands, onPick, onClose }: {
    commands: Command[]
    onPick: (picked: Picked) => void
    onClose: () => void
  } = $props()

  type Result = {
    key: string
    title: string
    hint: string
    closed: boolean
    rank: number
    run: () => void
  }

  let dialog: HTMLDialogElement
  let list = $state<HTMLElement>()
  let query = $state('')
  let highlighted = $state(0)
  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let tasks = $state<Task[]>([])
  let events = $state<CalendarEvent[]>([])
  let loading = $state(true)
  let error = $state<string | null>(null)

  $effect(() => {
    dialog.showModal()
    void (async () => {
      try {
        ;[fronts, campaigns, tasks] = await Promise.all([
          call(api.GET('/fronts')), call(api.GET('/campaigns')), call(api.GET('/tasks')),
        ])
      } catch (err) {
        error = errorMessage(err)
      } finally {
        loading = false
      }
    })()
    // fetch calendar events from one year ago to one year from now.
    // this runs separately from the fetch above, so the other results show even if the calendar server is slow

    const now = today()
    void call(api.GET('/calendar-events', { params: { query: { from: addDays(now, -365), to: addDays(now, 365) } } }))
      .then((res) => (events = oneEach(res.events, now)))
      .catch(() => {})
  })

  const dayOf = (e: CalendarEvent) => (e.all_day ? e.start : localDateOf(e.start))

  // show each repeating event once: its next occurrence, or its most recent if none are upcoming
  function oneEach(list: CalendarEvent[], now: string): CalendarEvent[] {
    const byBase = new Map<string, CalendarEvent>()
    for (const e of list) {
      const base = e.id.split('~')[0]
      const had = byBase.get(base)
      const better = !had || (dayOf(had) < now ? dayOf(e) > dayOf(had) : dayOf(e) >= now && dayOf(e) < dayOf(had))
      if (better) byBase.set(base, e)
    }
    return [...byBase.values()]
  }

  const frontName = (id: string | null | undefined) => fronts.find((f) => f.id === id)?.name ?? ''
  const campaignOf = (id: string | null) => campaigns.find((c) => c.id === id)

  function pick(picked: Picked) {
    dialog.close()
    onPick(picked)
  }
  function runCommand(command: Command) {
    dialog.close()
    command.run()
  }

  const everything = $derived.by((): Result[] => [
    ...commands.map((command, i) => ({
      key: `command:${i}`, title: command.label, hint: 'command', closed: false, rank: 0,
      run: () => runCommand(command),
    })),
    ...campaigns.map((campaign) => ({
      key: campaign.id, title: campaign.name, hint: `campaign · ${frontName(campaign.front_id)}`,
      closed: campaign.status === 'done' || campaign.status === 'dropped', rank: 1,
      run: () => pick({ kind: 'campaign', campaign }),
    })),
    ...fronts.map((front) => ({
      key: front.id, title: front.name, hint: 'front', closed: false, rank: 2,
      run: () => pick({ kind: 'front', front }),
    })),
    ...tasks.map((task) => ({
      key: task.id, title: task.title, hint: `task · ${campaignOf(task.campaign_id)?.name ?? 'inbox'}`,
      closed: task.status === 'done' || task.status === 'dropped', rank: 3,
      run: () => pick({ kind: 'task', task }),
    })),
    ...events.map((event) => ({
      key: `event:${event.id}`, title: event.title, hint: `event · ${shortDate(dayOf(event))}`,
      closed: dayOf(event) < today(), rank: 4,
      run: () => pick({ kind: 'calendar-event', event, day: dayOf(event) }),
    })),
  ])

  const results = $derived.by(() => {
    const q = query.trim().toLowerCase()
    if (!q) return everything.filter((r) => r.rank === 0)
    const words = q.split(/\s+/)
    const score = (r: Result) => {
      const title = r.title.toLowerCase()
      if (title.startsWith(q)) return 0
      if (words.every((w) => title.includes(w))) return 1
      return 2
    }
    return everything
      .filter((r) => words.every((w) => `${r.title} ${r.hint}`.toLowerCase().includes(w)))
      .map((r) => ({ r, s: score(r) }))
      .sort((a, b) => a.s - b.s || Number(a.r.closed) - Number(b.r.closed) || a.r.rank - b.r.rank)
      .slice(0, 50)
      .map(({ r }) => r)
  })

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      dialog.close()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      highlighted = (highlighted + step + results.length) % Math.max(results.length, 1)
      list?.children[highlighted]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter') {
      e.preventDefault()
      results[highlighted]?.run()
    }
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  onclose={onClose}
  onclick={(e) => e.target === dialog && dialog.close()}
  aria-label="Search"
>
  <input
    bind:value={query}
    placeholder="search campaigns, tasks, fronts, events, commands"
    aria-label="Search"
    role="combobox"
    aria-expanded="true"
    aria-controls="palette-results"
    autocomplete="off"
    spellcheck="false"
    oninput={() => (highlighted = 0)}
    onkeydown={onKeydown}
  />

  {#if error}
    <p class="note error">{error}</p>
  {:else if results.length === 0}
    <p class="note">{loading ? 'loading…' : 'nothing found'}</p>
  {:else}
    <ul id="palette-results" role="listbox" bind:this={list}>
      {#each results as r, i (r.key)}
        <li
          role="option"
          aria-selected={i === highlighted}
          class={{ highlighted: i === highlighted, closed: r.closed }}
          onmousedown={(e) => {
            e.preventDefault()
            r.run()
          }}
          onmousemove={() => (highlighted = i)}
        >
          <span class="title">{r.title}<BlockedMark id={r.key} /></span>
          <span class="hint">{r.hint}</span>
        </li>
      {/each}
    </ul>
  {/if}
</dialog>

<style>
  dialog {
    position: fixed;
    top: 18vh;
    margin: 0 auto;
    width: min(40rem, calc(100vw - 2rem));
    max-height: 64vh;
    padding: 0;
    border: 1px solid var(--fg);
    background: var(--bg);
    color: var(--fg);
    flex-direction: column;
  }
  dialog[open] { display: flex; }
  dialog::backdrop { background: var(--scrim); }

  input {
    width: 100%;
    padding: 0.9rem 1rem;
    font-size: 1.2rem;
    border-bottom: 1px solid var(--border-strong);
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0.3rem 0;
    overflow-y: auto;
  }
  li {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 1rem;
    padding: 0.35rem 1rem;
    cursor: pointer;
    line-height: 1.3;
  }
  .title { overflow-wrap: anywhere; }
  .hint {
    color: var(--muted);
    font-size: 0.8rem;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 45%;
  }
  .closed .title { color: var(--muted); text-decoration: line-through; }
  li.highlighted { background: var(--fg); color: var(--bg); }
  li.highlighted .hint, li.highlighted.closed .title { color: var(--bg); opacity: 0.7; }

  .note { margin: 0; padding: 0.8rem 1rem; color: var(--muted); }
  .error { color: var(--danger); }
</style>
