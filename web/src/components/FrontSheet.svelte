<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import Select from './Select.svelte'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import type { Campaign, CampaignGroup, Front } from '../lib/api'
  import { frontSheetCollapsed as collapsed } from '../lib/collapsed.svelte'
  import { timeAgo } from '../lib/dates'
  import { frontsState, LANES } from '../lib/fronts.svelte'
  import { groupsState } from '../lib/groups.svelte'
  import { priorityRank, type Priority } from '../lib/priority'
  import { refreshAll } from '../lib/refresh'
  import { errorMessage } from '../lib/session.svelte'
  import { SheetSort, type SortKey } from '../lib/sheet.svelte'
  import { sortKey } from '../lib/fuzzy'
  import { tip } from '../lib/tooltip.svelte'
  import { undoState } from '../lib/undo.svelte'
  import DateCell from './DateCell.svelte'
  import GroupSelect from './GroupSelect.svelte'
  import PrioritySelect from './PrioritySelect.svelte'
  import Sheet from './Sheet.svelte'

  let { fronts, onEditFront, onEditCampaign }: {
    fronts: Front[]
    onEditFront: (front: Front) => void
    onEditCampaign: (campaign: Campaign) => void
  } = $props()

  const STATUSES = ['active', 'next', 'someday', 'done', 'dropped'] as const
  const rankOf = (p: Priority | null) => (p ? priorityRank(p) : null)

  const frontKeys: Record<string, (f: Front) => SortKey> = {
    name: (f) => f.name,
    updated: (f) => f.last_touched_at,
  }
  const groupKeys: Record<string, (g: CampaignGroup) => SortKey> = {
    name: (g) => g.name,
  }
  const campaignKeys: Record<string, (c: Campaign) => SortKey> = {
    name: (c) => c.name,
    status: (c) => STATUSES.indexOf(c.status),
    priority: (c) => rankOf(c.priority),
    group: (c) => groupsState.name(c.group_id) || null,
    due: (c) => (c.due_on ? sortKey(c.due_on) : null),
    updated: (c) => c.updated_at,
  }
  const columns = Object.keys(campaignKeys)
  const sort = new SheetSort('sheet.fronts.sort', columns)

  const campaignsOf = (front: Front) =>
    sort.sorted(LANES.filter((s) => frontsState.laneShown(s)).flatMap((s) => frontsState.lane(front.id, s)).filter((c) => frontsState.showDormant.on || !c.dormant), (col) => campaignKeys[col])

  const rows = $derived(sort.sorted(fronts, (col) => frontKeys[col]).map((front) => {
    const list = campaignsOf(front)
    const groups = sort.sorted(groupsState.inFront(front.id), (col) => groupKeys[col])
    const grouped = new Set(groups.map((g) => g.id))
    return {
      front,
      count: list.length,
      ungrouped: list.filter((c) => !c.group_id || !grouped.has(c.group_id)),
      groups: groups.map((group) => ({ group, list: list.filter((c) => c.group_id === group.id) })),
    }
  }))

  const setCampaign = (c: Campaign, changes: Parameters<typeof frontsState.updateCampaign>[1]) =>
    void frontsState.updateCampaign(c, changes)


  const drafts = $state<Record<string, string>>({})

  async function add(e: SubmitEvent, front: Front) {
    e.preventDefault()
    const text = (drafts[front.id] ?? '').trim()
    if (!text) return
    drafts[front.id] = ''
    if (!(await frontsState.createCampaign(front.id, 'active', text))) drafts[front.id] = text
  }

  let renaming = $state<string | null>(null)
  let renameText = $state('')

  function startRename(g: CampaignGroup) {
    renaming = g.id
    renameText = g.name
  }

  async function finishRename(g: CampaignGroup) {
    if (renaming !== g.id) return
    renaming = null
    const name = renameText.trim()
    if (!name || name === g.name) return
    try {
      await groupsState.rename(g, name)
    } catch (err) {
      frontsState.error = errorMessage(err)
    }
  }

  async function removeGroup(g: CampaignGroup) {
    try {
      const gone = await groupsState.remove(g)
      refreshAll()
      undoState.offer(`Deleted group "${gone.name}"`, async () => {
        await groupsState.restore(gone)
        refreshAll()
      })
    } catch (err) {
      frontsState.error = errorMessage(err)
    }
  }
</script>

<Sheet {columns} {sort}>
  {#each rows as { front: f, count, ungrouped, groups } (f.id)}
    <tbody>
      <tr class="head" data-jump>
        <td class="name">
          <button class="title" onclick={() => onEditFront(f)}><span class="swatch" style:--c={f.color}></span>{f.name}</button><span class="count">({count})</span>
          <button class="caret" onclick={() => collapsed.toggle(f.id)} aria-label={collapsed.has(f.id) ? 'show campaigns' : 'hide campaigns'}>
            {#if collapsed.has(f.id)}<CaretRightIcon size="0.8rem" />{:else}<CaretDownIcon size="0.8rem" />{/if}
          </button>
        </td>
        <td colspan="4"></td>
        <td class="updated muted">{f.last_touched_at ? timeAgo(f.last_touched_at) : 'never'}</td>
      </tr>

      {#if !collapsed.has(f.id)}
        {#each ungrouped as c (c.id)}
          {@render campaignRow(c, false)}
        {/each}

        {#each groups as { group: g, list } (g.id)}
          <tr class="sub">
            <td class="name">
              {#if renaming === g.id}
                <input
                  class="rename"
                  bind:value={renameText}
                  aria-label="Group name"
                  {@attach (el) => el.focus()}
                  onkeydown={(e) => {
                    if (e.key === 'Enter') void finishRename(g)
                    if (e.key === 'Escape') renaming = null
                  }}
                  onblur={() => finishRename(g)}
                />
              {:else}
                <button class="title" onclick={() => startRename(g)} {@attach tip('rename')}>{g.name}</button><span class="count">({list.length})</span>
                <button class="caret" onclick={() => collapsed.toggle(`group:${g.id}`)} aria-label={collapsed.has(`group:${g.id}`) ? 'show campaigns' : 'hide campaigns'}>
                  {#if collapsed.has(`group:${g.id}`)}<CaretRightIcon size="0.8rem" />{:else}<CaretDownIcon size="0.8rem" />{/if}
                </button>
                <button class="remove" onclick={() => removeGroup(g)} aria-label="delete group {g.name}" {@attach tip('delete group (does not delete campaigns)')}>×</button>
              {/if}
            </td>
            <td colspan="4"></td>
            <td></td>
          </tr>
          {#if !collapsed.has(`group:${g.id}`)}
            {#each list as c (c.id)}
              {@render campaignRow(c, true)}
            {/each}
          {/if}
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

{#snippet campaignRow(c: Campaign, nested: boolean)}
  <tr class={['child', { done: c.status === 'done', nested }]}>
    <td class="name">
      <button class="title" onclick={() => onEditCampaign(c)}>{c.name}</button><BlockedMark item={c} />
    </td>
    <td class="status">
      <Select compact options={STATUSES.map((s) => ({ value: s, label: s }))} value={c.status} label="status of {c.name}" onchange={(v) => setCampaign(c, { status: v as Campaign['status'] })} />
    </td>
    <td class="priority">
      <PrioritySelect value={c.priority} label="priority of {c.name}" onChange={(p) => p !== 'inherit' && setCampaign(c, { priority: p })} />
    </td>
    <td class="group">
      <GroupSelect frontId={c.front_id} value={c.group_id} label="group of {c.name}" onChange={(g) => setCampaign(c, { group_id: g })} />
    </td>
    <td class="due">
      <DateCell value={c.due_on} label="due date" warnPast={c.status !== 'done'} onChange={(d) => setCampaign(c, { due_on: d })} />
    </td>
    <td class="updated muted">{timeAgo(c.updated_at)}</td>
  </tr>
{/snippet}

<style>
  .count { margin-left: 0.3rem; color: var(--muted); font-size: 0.9rem; font-variant-numeric: tabular-nums; }
  .sub td.name { padding-left: 1.1rem; padding-top: 0.5rem; }
  .sub td { padding-top: 0.5rem; }
  tr.child.nested td.name { padding-left: 2.2rem; }

  .remove {
    margin-left: 0.6rem;
    color: var(--muted);
    visibility: hidden;
  }
  .sub:hover .remove, .remove:focus-visible { visibility: visible; }
  .remove:hover { color: var(--danger); }

  .rename {
    border-bottom: 1px solid var(--fg);
    padding: 0;
    width: min(20rem, 70%);
  }
</style>
