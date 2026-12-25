<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import type { Campaign, Front } from '../lib/api'
  import { frontSheetCollapsed as collapsed } from '../lib/collapsed.svelte'
  import { timeAgo } from '../lib/dates'
  import { frontsState, LANES } from '../lib/fronts.svelte'
  import { priorityRank, type Priority } from '../lib/priority'
  import { SheetSort, type SortKey } from '../lib/sheet.svelte'
  import DateCell from './DateCell.svelte'
  import PrioritySelect from './PrioritySelect.svelte'
  import Sheet from './Sheet.svelte'

  /**
   * Fronts as a spreadsheet: one row per front, its campaigns (active, next,
   * someday, done) indented under it. Cells save at once; names open the edit windows.
   */
  let { fronts, onEditFront, onEditCampaign }: {
    /** In their default order; the sheet sorts them by the clicked column header. */
    fronts: Front[]
    onEditFront: (front: Front) => void
    onEditCampaign: (campaign: Campaign) => void
  } = $props()

  const STATUSES = ['active', 'next', 'someday', 'done', 'dropped'] as const
  const rankOf = (p: Priority | null) => (p ? priorityRank(p) : null)

  /**
   * What each column sorts by; ascending is the natural order (see CampaignSheet).
   * Fronts sort by name and last touched; their campaigns by every column.
   */
  const frontKeys: Record<string, (f: Front) => SortKey> = {
    name: (f) => f.name,
    updated: (f) => f.last_touched_at,
  }
  const campaignKeys: Record<string, (c: Campaign) => SortKey> = {
    name: (c) => c.name,
    status: (c) => STATUSES.indexOf(c.status),
    priority: (c) => rankOf(c.priority),
    due: (c) => c.due_on,
    updated: (c) => c.updated_at,
  }
  const columns = Object.keys(campaignKeys)
  const sort = new SheetSort('sheet.fronts.sort', columns)

  const shownFronts = $derived(sort.sorted(fronts, (col) => frontKeys[col]).map((front) => ({ front, list: campaignsOf(front) })))
  /** A front's campaigns: board lane order (active, next, someday, done), unless a column is sorted. */
  const campaignsOf = (front: Front) =>
    sort.sorted(LANES.flatMap((s) => frontsState.lane(front.id, s)), (col) => campaignKeys[col])

  const setCampaign = (c: Campaign, changes: Parameters<typeof frontsState.updateCampaign>[1]) =>
    void frontsState.updateCampaign(c, changes)

  const drafts = $state<Record<string, string>>({})

  async function add(e: SubmitEvent, front: Front) {
    e.preventDefault()
    const text = (drafts[front.id] ?? '').trim()
    if (!text) return
    drafts[front.id] = ''
    if (!(await frontsState.createCampaign(front.id, 'active', text))) drafts[front.id] = text // keep what was typed
  }
</script>

<Sheet {columns} {sort}>
  {#each shownFronts as { front: f, list } (f.id)}
    <tbody>
      <tr class="group">
        <td class="name">
          <button class="caret" onclick={() => collapsed.toggle(f.id)} aria-label={collapsed.has(f.id) ? 'show campaigns' : 'hide campaigns'}>
            {#if collapsed.has(f.id)}<CaretRightIcon size="0.8rem" />{:else}<CaretDownIcon size="0.8rem" />{/if}
          </button>
          <button class="title" onclick={() => onEditFront(f)}><span class="swatch" style:--c={f.color}></span>{f.name}</button>
        </td>
        <td class="status muted" colspan="3">{list.length} {list.length === 1 ? 'campaign' : 'campaigns'}</td>
        <td class="updated muted">{f.last_touched_at ? timeAgo(f.last_touched_at) : 'never'}</td>
      </tr>

      {#if !collapsed.has(f.id)}
        {#each list as c (c.id)}
          <tr class={['child', { done: c.status === 'done' }]}>
            <td class="name">
              <button class="title" onclick={() => onEditCampaign(c)}>{c.name}</button>
            </td>
            <td class="status">
              <select value={c.status} onchange={(e) => setCampaign(c, { status: e.currentTarget.value as Campaign['status'] })} aria-label="status of {c.name}">
                {#each STATUSES as s (s)}<option value={s}>{s}</option>{/each}
              </select>
            </td>
            <td class="priority">
              <PrioritySelect value={c.priority} label="priority of {c.name}" onChange={(p) => setCampaign(c, { priority: p })} />
            </td>
            <td class="due">
              <DateCell value={c.due_on} label="due date" warnPast={c.status !== 'done'} onChange={(d) => setCampaign(c, { due_on: d })} />
            </td>
            <td class="updated muted">{timeAgo(c.updated_at)}</td>
          </tr>
        {/each}
        <tr class="add">
          <td colspan={columns.length}>
            <form onsubmit={(e) => add(e, f)}>
              <input
                bind:value={drafts[f.id]}
                placeholder="+ add campaign"
                aria-label="Add a campaign to {f.name}"
                onkeydown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
              />
            </form>
          </td>
        </tr>
      {/if}
    </tbody>
  {/each}
</Sheet>
