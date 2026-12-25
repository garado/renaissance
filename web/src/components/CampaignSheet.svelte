<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import CheckSquareOffsetIcon from 'phosphor-svelte/lib/CheckSquareOffsetIcon'
  import type { Board, Campaign, Task } from '../lib/api'
  import { boardState, type ColumnId } from '../lib/board.svelte'
  import type { CampaignEditor } from '../lib/campaign-editor'
  import { sheetCollapsed as collapsed } from '../lib/collapsed.svelte'
  import { timeAgo } from '../lib/dates'
  import { priorityRank, type Priority } from '../lib/priority'
  import { SheetSort, type SortKey } from '../lib/sheet.svelte'
  import DateCell from './DateCell.svelte'
  import GroupSelect from './GroupSelect.svelte'
  import { groupsState } from '../lib/groups.svelte'
  import PrioritySelect from './PrioritySelect.svelte'
  import Sheet from './Sheet.svelte'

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

  const openCount = (c: BoardCampaign) => c.tasks.filter((t) => t.status !== 'done').length
  const rankOf = (p: Priority | null) => (p ? priorityRank(p) : null)

  /**
   * What each column sorts by. Ascending is the natural order: a-z, status in
   * workflow order, high priority first, soonest due first, fewest tasks first,
   * least recently updated first. Tasks sort inside their campaign by the same column.
   */
  const campaignKeys: Record<string, (c: BoardCampaign) => SortKey> = {
    name: (c) => c.name,
    status: (c) => CAMPAIGN_STATUSES.indexOf(c.status),
    priority: (c) => rankOf(c.priority),
    front: (c) => boardState.frontName(c.front_id),
    group: (c) => groupsState.name(c.group_id) || null,
    due: (c) => c.due_on,
    tasks: openCount,
    updated: (c) => lastActivity(c),
  }
  const taskKeys: Record<string, (t: Task) => SortKey> = {
    name: (t) => t.title,
    status: (t) => TASK_STATUSES.indexOf(t.status),
    priority: (t) => rankOf(t.priority),
    due: (t) => t.due_on,
    tasks: (t) => (t.checklist.length ? t.checklist.filter((i) => !i.done).length : null),
    updated: (t) => t.updated_at,
  }
  const columns = Object.keys(campaignKeys)
  const sort = new SheetSort('sheet.sort', columns)

  const shownCampaigns = $derived(sort.sorted(campaigns, (col) => campaignKeys[col]))
  const tasksIn = (tasks: Task[]) => sort.sorted(orderTasks(tasks), (col) => taskKeys[col])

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

  const progress = (c: BoardCampaign) => {
    const done = c.tasks.filter((t) => t.status === 'done').length
    return boardState.includeDone ? `${done}/${c.tasks.length}` : `${c.tasks.length - done} open`
  }
</script>

<Sheet {columns} {sort} minWidth="52rem">
  {#each shownCampaigns as c (c.id)}
    {@render group(c.id, c)}
  {/each}
  {#if showInbox}
    {@render group(null, null)}
  {/if}
</Sheet>

{#snippet group(column: ColumnId, c: BoardCampaign | null)}
  <tbody>
    <tr class="head">
      <td class="name">
        <button class="caret" onclick={() => collapsed.toggle(column ?? 'inbox')} aria-label={collapsed.has(column ?? 'inbox') ? 'show tasks' : 'hide tasks'}>
          {#if collapsed.has(column ?? 'inbox')}<CaretRightIcon size="0.8rem" />{:else}<CaretDownIcon size="0.8rem" />{/if}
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
          <PrioritySelect value={c.priority} label="priority of {c.name}" onChange={(p) => setCampaign(c, { priority: p })} />
        </td>
        <td class="front">
          <span class="swatch" style:--c={boardState.front(c.front_id)?.color ?? 'transparent'}></span>
          <select value={c.front_id} onchange={(e) => setCampaign(c, { front_id: e.currentTarget.value })} aria-label="front of {c.name}">
            {#each boardState.fronts as f (f.id)}<option value={f.id}>{f.name}</option>{/each}
          </select>
        </td>
        <td class="group">
          <GroupSelect frontId={c.front_id} value={c.group_id} label="group of {c.name}" onChange={(g) => setCampaign(c, { group_id: g })} />
        </td>
        <td class="due">
          <DateCell value={c.due_on} label="due date" warnPast onChange={(d) => setCampaign(c, { due_on: d })} />
        </td>
        <td class="tasks muted">{progress(c)}</td>
        <td class="updated muted">{timeAgo(lastActivity(c))}</td>
      {:else}
        <td colspan="5"></td>
        <td class="tasks muted">{inbox.length} open</td>
        <td></td>
      {/if}
    </tr>

    {#if !collapsed.has(column ?? 'inbox')}
      {#each tasksIn(c ? c.tasks : inbox) as t (t.id)}
        <tr class={['child', { done: t.status === 'done' }]}>
          <td class="name">
            <button class="title" onclick={() => onOpenTask(t)}>{t.title}</button>
          </td>
          <td class="status">
            <select value={t.status} onchange={(e) => setTask(t, { status: e.currentTarget.value as Task['status'] })} aria-label="status of {t.title}">
              {#each TASK_STATUSES as s (s)}<option value={s}>{s}</option>{/each}
            </select>
          </td>
          <td class="priority">
            <PrioritySelect value={t.priority} label="priority of {t.title}" onChange={(p) => setTask(t, { priority: p })} />
          </td>
          <td class="front"></td>
          <td class="group"></td>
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
        <td colspan={columns.length}>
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
