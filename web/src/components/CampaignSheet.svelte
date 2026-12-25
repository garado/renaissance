<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import CheckSquareOffsetIcon from 'phosphor-svelte/lib/CheckSquareOffsetIcon'
  import type { Board, Campaign, Task } from '../lib/api'
  import { boardState, type ColumnId } from '../lib/board.svelte'
  import type { CampaignEditor } from '../lib/campaign-editor'
  import { timeAgo } from '../lib/dates'
  import { PRIORITIES, priorityRank, type Priority } from '../lib/priority'
  import { load, save } from '../lib/storage'
  import DateCell from './DateCell.svelte'

  type BoardCampaign = Board['campaigns'][number]
  type CampaignChanges = Parameters<CampaignEditor['updateCampaign']>[1]

  /**
   * Campaigns as a spreadsheet: one row per campaign, its tasks indented under
   * it, the inbox last. Status, priority, front and dates are edited in the
   * cell and saved at once; the name opens the full edit window.
   */
  let { campaigns, inbox, showInbox = true, orderTasks, lastActivity, onOpenTask, onOpenCampaign }: {
    /** In their default order; the sheet sorts them by the clicked column header. */
    campaigns: BoardCampaign[]
    inbox: Task[]
    showInbox?: boolean
    /** Task order when no column sort is on (manual or priority). */
    orderTasks: (tasks: Task[]) => Task[]
    lastActivity: (c: BoardCampaign) => string
    onOpenTask: (task: Task) => void
    onOpenCampaign: (campaign: BoardCampaign) => void
  } = $props()

  const CAMPAIGN_STATUSES = ['active', 'next', 'someday', 'done', 'dropped'] as const
  const TASK_STATUSES = ['todo', 'started', 'done', 'dropped'] as const

  type Key = string | number | null
  type Column = { id: string; campaign: (c: BoardCampaign) => Key; task: (t: Task) => Key }

  const openCount = (c: BoardCampaign) => c.tasks.filter((t) => t.status !== 'done').length
  const rankOf = (p: Priority | null) => (p ? priorityRank(p) : null)

  /**
   * The columns, and what each sorts by. Ascending is the natural order:
   * a-z, status in workflow order, high priority first, soonest due first,
   * fewest tasks first, least recently updated first. Empty values always go last.
   * Tasks are sorted inside their campaign by the same column.
   */
  const columns: Column[] = [
    { id: 'name', campaign: (c) => c.name, task: (t) => t.title },
    { id: 'status', campaign: (c) => CAMPAIGN_STATUSES.indexOf(c.status), task: (t) => TASK_STATUSES.indexOf(t.status) },
    { id: 'priority', campaign: (c) => rankOf(c.priority), task: (t) => rankOf(t.priority) },
    { id: 'front', campaign: (c) => boardState.frontName(c.front_id), task: () => null },
    { id: 'due', campaign: (c) => c.due_on, task: (t) => t.due_on },
    { id: 'tasks', campaign: openCount, task: (t) => (t.checklist.length ? t.checklist.filter((i) => !i.done).length : null) },
    { id: 'updated', campaign: (c) => lastActivity(c), task: (t) => t.updated_at },
  ]

  // Column sort: click a header for ascending, again for descending, again for none.
  type SortBy = { col: string; dir: 'asc' | 'desc' } | null
  const SORT_KEY = 'renaissance.sheet.sort'
  let sortBy = $state<SortBy>(parseSort(load(SORT_KEY)))
  function parseSort(text: string | null): SortBy {
    const [col, dir] = (text ?? '').split(':')
    return columns.some((c) => c.id === col) && (dir === 'asc' || dir === 'desc') ? { col, dir } : null
  }
  function cycleSort(col: string) {
    sortBy = sortBy?.col !== col ? { col, dir: 'asc' } : sortBy.dir === 'asc' ? { col, dir: 'desc' } : null
    save(SORT_KEY, sortBy && `${sortBy.col}:${sortBy.dir}`)
  }

  function compareKeys(a: Key, b: Key, dir: 'asc' | 'desc'): number {
    if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1 // empty last, either way
    const n = typeof a === 'string' && typeof b === 'string'
      ? a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
      : (a as number) - (b as number)
    return dir === 'asc' ? n : -n
  }
  function sorted<T>(items: T[], key: (item: T) => Key): T[] {
    const by = sortBy
    return by ? [...items].sort((a, b) => compareKeys(key(a), key(b), by.dir)) : items
  }
  const activeColumn = $derived(columns.find((c) => c.id === sortBy?.col))
  const shownCampaigns = $derived(activeColumn ? sorted(campaigns, activeColumn.campaign) : campaigns)
  const tasksIn = (tasks: Task[]) => (activeColumn ? sorted(orderTasks(tasks), activeColumn.task) : orderTasks(tasks))

  // Collapsed groups (campaign ids, 'inbox'), remembered in this browser.
  const COLLAPSED_KEY = 'renaissance.sheet.collapsed'
  let collapsed = $state<string[]>(parse(load(COLLAPSED_KEY)))
  function parse(text: string | null): string[] {
    try {
      const value: unknown = JSON.parse(text ?? '[]')
      return Array.isArray(value) ? value.filter((v) => typeof v === 'string') : []
    } catch {
      return []
    }
  }
  function toggle(key: string) {
    collapsed = collapsed.includes(key) ? collapsed.filter((k) => k !== key) : [...collapsed, key]
    save(COLLAPSED_KEY, JSON.stringify(collapsed))
  }

  const drafts = $state<Record<string, string>>({})

  async function add(e: SubmitEvent, column: ColumnId) {
    e.preventDefault()
    const key = column ?? 'inbox'
    const text = (drafts[key] ?? '').trim()
    if (!text) return
    drafts[key] = ''
    if (!(await boardState.createTask(column, text))) drafts[key] = text // keep what was typed
  }

  const setCampaign = (c: BoardCampaign, changes: CampaignChanges) =>
    void boardState.updateCampaign(c as Campaign, changes)
  const setTask = (t: Task, changes: Parameters<typeof boardState.updateTask>[1]) =>
    void boardState.updateTask(t, changes)

  const priorityOf = (value: string) => (value === '' ? null : (value as Priority))

  const progress = (c: BoardCampaign) => {
    const done = c.tasks.filter((t) => t.status === 'done').length
    return boardState.includeDone ? `${done}/${c.tasks.length}` : `${c.tasks.length - done} open`
  }
</script>

<div class="scroll">
  <table>
    <thead>
      <tr>
        {#each columns as col (col.id)}
          <th class={col.id} aria-sort={sortBy?.col === col.id ? (sortBy.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
            <button class={{ active: sortBy?.col === col.id }} onclick={() => cycleSort(col.id)}>
              {col.id}{#if sortBy?.col === col.id}<span class="arrow">{sortBy.dir === 'asc' ? '↑' : '↓'}</span>{/if}
            </button>
          </th>
        {/each}
      </tr>
    </thead>

    {#each shownCampaigns as c (c.id)}
      {@render group(c.id, c)}
    {/each}
    {#if showInbox}
      {@render group(null, null)}
    {/if}
  </table>
</div>

{#snippet group(column: ColumnId, c: BoardCampaign | null)}
  <tbody>
    <tr class="campaign">
      <td class="name">
        <button class="caret" onclick={() => toggle(column ?? 'inbox')} aria-label={collapsed.includes(column ?? 'inbox') ? 'show tasks' : 'hide tasks'}>
          {#if collapsed.includes(column ?? 'inbox')}<CaretRightIcon size="0.8rem" />{:else}<CaretDownIcon size="0.8rem" />{/if}
        </button>
        {#if c}
          <button class="title" onclick={() => onOpenCampaign(c)}>{c.name}</button>
        {:else}
          <span class="title muted">inbox</span>
        {/if}
      </td>
      {#if c}
        <td class="status">
          <select value={c.status} onchange={(e) => setCampaign(c, { status: e.currentTarget.value as BoardCampaign['status'] })} aria-label="status of {c.name}">
            {#each CAMPAIGN_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
          </select>
        </td>
        <td class="priority">
          <select value={c.priority ?? ''} onchange={(e) => setCampaign(c, { priority: priorityOf(e.currentTarget.value) })} aria-label="priority of {c.name}">
            <option value="">—</option>
            {#each PRIORITIES as p (p)}<option value={p}>{p}</option>{/each}
          </select>
        </td>
        <td class="front">
          <span class="swatch" style:--c={boardState.front(c.front_id)?.color ?? 'transparent'}></span>
          <select value={c.front_id} onchange={(e) => setCampaign(c, { front_id: e.currentTarget.value })} aria-label="front of {c.name}">
            {#each boardState.fronts as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
          </select>
        </td>
        <td class="due">
          <DateCell value={c.due_on} label="due date" warnPast onChange={(d) => setCampaign(c, { due_on: d })} />
        </td>
        <td class="tasks muted">{progress(c)}</td>
        <td class="updated muted">{timeAgo(lastActivity(c))}</td>
      {:else}
        <td colspan="4"></td>
        <td class="tasks muted">{inbox.length} open</td>
        <td></td>
      {/if}
    </tr>

    {#if !collapsed.includes(column ?? 'inbox')}
      {#each tasksIn(c ? c.tasks : inbox) as t (t.id)}
        <tr class={['task', t.status]}>
          <td class="name">
            <button class="title" onclick={() => onOpenTask(t)}>{t.title}</button>
          </td>
          <td class="status">
            <select value={t.status} onchange={(e) => setTask(t, { status: e.currentTarget.value as Task['status'] })} aria-label="status of {t.title}">
              {#each TASK_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
            </select>
          </td>
          <td class="priority">
            <select value={t.priority ?? ''} onchange={(e) => setTask(t, { priority: priorityOf(e.currentTarget.value) })} aria-label="priority of {t.title}">
              <option value="">—</option>
              {#each PRIORITIES as p (p)}<option value={p}>{p}</option>{/each}
            </select>
          </td>
          <td class="front"></td>
          <td class="due">
            <DateCell value={t.due_on} label="due date" warnPast={t.status !== 'done'} onChange={(d) => setTask(t, { due_on: d })} />
          </td>
          <td class="tasks muted">
            {#if t.checklist.length > 0}
              <span class="check"><CheckSquareOffsetIcon size="0.85rem" />{t.checklist.filter((i) => i.done).length}/{t.checklist.length}</span>
            {/if}
          </td>
          <td class="updated muted">{timeAgo(t.updated_at)}</td>
        </tr>
      {/each}
      <tr class="add">
        <td class="name" colspan="7">
          <form onsubmit={(e) => add(e, column)}>
            <input
              bind:value={drafts[column ?? 'inbox']}
              placeholder="+ add task"
              aria-label="Add a task to {c?.name ?? 'inbox'}"
              onkeydown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
            />
          </form>
        </td>
      </tr>
    {/if}
  </tbody>
{/snippet}

<style>
  .scroll {
    overflow-x: auto;
    padding-bottom: 1.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  table {
    width: 100%;
    min-width: 52rem;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th {
    text-align: left;
    font-weight: 400;
    font-size: 0.8rem;
    color: var(--muted);
    padding: 0 0.75rem 0.3rem 0;
    border-bottom: 1px solid var(--border-strong);
    white-space: nowrap;
  }
  th button { color: var(--muted); }
  th button:hover, th button.active { color: var(--fg); }
  /* inline-block stops the header's underline from running under the arrow. */
  .arrow { display: inline-block; margin-left: 0.2rem; font-weight: 700; text-decoration: none; }

  td {
    padding: 0.2rem 0.75rem 0.2rem 0;
    border-bottom: 1px solid var(--border);
    vertical-align: baseline;
    white-space: nowrap;
  }
  /* Only the name column grows and wraps. */
  td.name { width: 100%; white-space: normal; }

  /* A gap above each campaign, a firmer line under it. */
  tbody + tbody tr.campaign td { padding-top: 1rem; }
  tr.campaign td { border-bottom-color: var(--border-strong); }
  tr.campaign .title { font-size: 1.05rem; }

  .caret {
    display: inline-flex;
    width: 1.1rem;
    color: var(--muted);
    vertical-align: baseline;
  }
  .title { text-align: left; overflow-wrap: anywhere; }
  button.title:hover { color: var(--muted); }

  /* Tasks sit under their campaign's name. */
  tr.task td.name { padding-left: 1.1rem; }
  tr.task.done .title { color: var(--muted); text-decoration: line-through; }

  /* Selects look like plain text until hovered. */
  select {
    appearance: none;
    padding: 0;
    cursor: pointer;
    font-size: 0.9rem;
  }
  select:hover, select:focus-visible { text-decoration: underline; text-underline-offset: 0.25em; }
  option { background: var(--bg); color: var(--fg); }
  .priority select { color: var(--muted); }
  .priority select:has(option[value='high']:checked) { color: var(--fg); font-weight: 700; }

  .swatch {
    display: inline-block;
    width: 0.6rem;
    height: 0.6rem;
    margin-right: 0.4rem;
    background: var(--c);
  }

  .due, .tasks, .updated { font-size: 0.9rem; }
  .check { display: inline-flex; align-items: center; gap: 0.25rem; }

  tr.add td { border-bottom: none; padding-left: 1.1rem; }
  tr.add input {
    width: 100%;
    max-width: 30rem;
    padding: 0.15rem 0;
    font-size: 0.9rem;
    border-bottom: 1px solid transparent;
  }
  tr.add input:focus { border-bottom-color: var(--fg); }
</style>
