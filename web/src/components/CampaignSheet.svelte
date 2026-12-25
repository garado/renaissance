<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import CheckSquareOffsetIcon from 'phosphor-svelte/lib/CheckSquareOffsetIcon'
  import type { Board, Campaign, Task } from '../lib/api'
  import { boardState, type ColumnId } from '../lib/board.svelte'
  import type { CampaignEditor } from '../lib/campaign-editor'
  import { timeAgo } from '../lib/dates'
  import { PRIORITIES, type Priority } from '../lib/priority'
  import type { Sort } from '../lib/sort.svelte'
  import { load, save } from '../lib/storage'
  import DateCell from './DateCell.svelte'

  type BoardCampaign = Board['campaigns'][number]
  type CampaignChanges = Parameters<CampaignEditor['updateCampaign']>[1]

  /**
   * Campaigns as a spreadsheet: one row per campaign, its tasks indented under
   * it, the inbox last. Status, priority, front and dates are edited in the
   * cell and saved at once; the name opens the full edit window.
   */
  let { campaigns, inbox, showInbox = true, sort, orderTasks, lastActivity, onOpenTask, onOpenCampaign }: {
    campaigns: BoardCampaign[]
    inbox: Task[]
    showInbox?: boolean
    /** The page's campaign sort; clicking a column header picks it. */
    sort: Sort<BoardCampaign>
    orderTasks: (tasks: Task[]) => Task[]
    lastActivity: (c: BoardCampaign) => string
    onOpenTask: (task: Task) => void
    onOpenCampaign: (campaign: BoardCampaign) => void
  } = $props()

  const CAMPAIGN_STATUSES = ['active', 'next', 'someday', 'done', 'dropped'] as const
  const TASK_STATUSES = ['todo', 'started', 'done', 'dropped'] as const

  /** Column headers; `sortId` makes the header a sort button. */
  const columns: { label: string; sortId?: string; cls: string }[] = [
    { label: 'name', sortId: 'az', cls: 'name' },
    { label: 'status', cls: 'status' },
    { label: 'priority', sortId: 'priority', cls: 'priority' },
    { label: 'front', sortId: 'front', cls: 'front' },
    { label: 'due', sortId: 'due', cls: 'due' },
    { label: 'tasks', cls: 'tasks' },
    { label: 'updated', sortId: 'updated', cls: 'updated' },
  ]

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
        {#each columns as col (col.label)}
          <th class={col.cls} aria-sort={col.sortId && sort.current === col.sortId ? 'ascending' : undefined}>
            {#if col.sortId}
              <button class={{ active: sort.current === col.sortId }} onclick={() => sort.set(col.sortId!)}>{col.label}</button>
            {:else}
              {col.label}
            {/if}
          </th>
        {/each}
      </tr>
    </thead>

    {#each campaigns as c (c.id)}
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
      {#each orderTasks(c ? c.tasks : inbox) as t (t.id)}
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
  th button.active { text-decoration: underline; text-underline-offset: 0.25em; }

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
