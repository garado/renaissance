<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { dormantTip } from '../lib/dormant'
  import { dueText, isPast, shortDate } from '../lib/dates'
  import { store } from '../lib/store.svelte'
  import { sortKey } from '../lib/fuzzy'
  import type { Task } from '../lib/api'
  import CheckSquareOffsetIcon from 'phosphor-svelte/lib/CheckSquareOffsetIcon'
  import BlockedMark from './BlockedMark.svelte'
  import { dropIndexAt } from '../lib/drag'
  import { frontsState, laneKey, type Lane } from '../lib/fronts.svelte'
  import { byDueThenPriority } from '../lib/priority'
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import { groupsState } from '../lib/groups.svelte'
  import BellSimpleZIcon from 'phosphor-svelte/lib/BellSimpleZIcon'
  import { tip } from '../lib/tooltip.svelte'
  import { boardGroupsOpen as groupsOpen } from '../lib/collapsed.svelte'

  let { front, status, onOpen }: { front: Front; status: Lane; onOpen: (c: Campaign) => void } = $props()

  const DONE_SHOWN = 5

  let list: HTMLElement
  let draft = $state('')
  let expanded = $state(false)
  let adding = $state(false)


  const key = $derived(laneKey(front.id, status))
  const progress = $derived.by(() => {
    const map = new Map<string, { done: number; all: number }>()
    for (const t of store.tasks) {
      if (!t.campaign_id || t.status === 'dropped') continue
      const p = map.get(t.campaign_id) ?? { done: 0, all: 0 }
      p.all++
      if (t.status === 'done') p.done++
      map.set(t.campaign_id, p)
    }
    return map
  })
  const nextDue = $derived.by(() => {
    const map = new Map<string, Task>()
    for (const t of store.tasks) {
      if (!t.campaign_id || !t.due_on || (t.status !== 'todo' && t.status !== 'started')) continue
      const seen = map.get(t.campaign_id)
      if (!seen || sortKey(t.due_on) < sortKey(seen.due_on!)) map.set(t.campaign_id, t)
    }
    return map
  })
  const nextOf = (c: Campaign) => {
    const t = nextDue.get(c.id)
    return t && (!c.due_on || sortKey(t.due_on!) < sortKey(c.due_on)) ? t : null
  }
  const campaigns = $derived(
    (status === 'done' ? frontsState.lane(front.id, status) : frontsState.lane(front.id, status).sort(byDueThenPriority))
      .filter((c) => frontsState.showDormant.on || !c.dormant),
  )
  const shown = $derived(status === 'done' && !expanded ? campaigns.slice(0, DONE_SHOWN) : campaigns)
  const isTarget = $derived(frontsState.dragging !== null && frontsState.dropLane === key)
  const others = $derived(shown.filter((c) => c.id !== frontsState.dragging?.id))

  const inFront = $derived(groupsState.inFront(front.id))
  const ungrouped = $derived(shown.filter((c) => !c.group_id || !inFront.some((g) => g.id === c.group_id)))
  const grouped = $derived(
    inFront
      .map((group) => ({ group, list: shown.filter((c) => c.group_id === group.id) }))
      .filter((g) => g.list.length > 0),
  )

  function onDragOver(e: DragEvent) {
    if (!frontsState.dragging) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    frontsState.dropLane = key
    frontsState.dropIndex = dropIndexAt(list, e.clientY, frontsState.dragging.id, 'campaign')
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    const campaign = frontsState.dragging
    const index = frontsState.dropIndex
    frontsState.dragging = null
    frontsState.dropLane = undefined
    if (campaign) void frontsState.moveCampaign(campaign, front.id, status, index)
  }

  function onDragStart(e: DragEvent, c: Campaign) {
    frontsState.dragging = c
    e.dataTransfer?.setData('text/plain', c.id)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }

  function onDragEnd() {
    frontsState.dragging = null
    frontsState.dropLane = undefined
  }

  async function add(e: SubmitEvent) {
    e.preventDefault()
    const name = draft.trim()
    if (!name) return
    draft = ''
    if (!(await frontsState.createCampaign(front.id, status, name))) draft = name
  }
</script>

<div class={['lane', { target: isTarget }]}>
  <div class="head">
    <span class="label">{status} <span class="count">({campaigns.length})</span></span>
    {#if status !== 'done'}
      <button class="plus" onclick={() => (adding = true)} aria-label="Add a campaign to {front.name}, {status}">+</button>
    {/if}
  </div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <ul
    bind:this={list}
    class={{ droppable: frontsState.dragging !== null }}
    ondragover={onDragOver}
    ondrop={onDrop}
    ondragleave={(e) => {
      if (!list.contains(e.relatedTarget as Node)) frontsState.dropLane = undefined
    }}
  >
    {#each ungrouped as c (c.id)}
      {@render item(c, false)}
    {/each}
    {#each grouped as { group, list: members } (group.id)}
      <li>
        <button class="group" onclick={() => groupsOpen.toggle(group.id)} aria-expanded={groupsOpen.has(group.id)}>
          <span class="group-name">{group.name}<span class="muted count">({members.length})</span></span>
          <span class="chevron">{#if groupsOpen.has(group.id)}<CaretDownIcon size="0.75rem" />{:else}<CaretRightIcon size="0.75rem" />{/if}</span>
        </button>
      </li>
      {#if groupsOpen.has(group.id)}
        {#each members as c (c.id)}
          {@render item(c, true)}
        {/each}
      {/if}
    {/each}
    {#if status === 'done' && campaigns.length > DONE_SHOWN}
      <li>
        <button class="more muted" onclick={() => (expanded = !expanded)}>
          {expanded ? 'show fewer' : `${campaigns.length - DONE_SHOWN} more`}
        </button>
      </li>
    {/if}
    <li class={['end', { line: isTarget && frontsState.dropIndex >= others.length }]}>
      {#if adding}
        <form onsubmit={add}>
          <input
            bind:value={draft}
            placeholder="campaign name"
            aria-label="New campaign name"
            {@attach (el) => el.focus()}
            onkeydown={(e) => e.key === 'Escape' && (e.currentTarget as HTMLInputElement).blur()}
            onblur={() => {
              if (!draft.trim()) adding = false
            }}
          />
        </form>
      {/if}
    </li>
  </ul>
</div>

{#snippet item(c: Campaign, nested: boolean)}
  <li class={{ line: isTarget && others.indexOf(c) === frontsState.dropIndex }}>
    <button
      class={['item', { dragging: frontsState.dragging?.id === c.id, nested }]}
      data-campaign={c.id}
      draggable="true"
      ondragstart={(e) => onDragStart(e, c)}
      ondragend={onDragEnd}
      onclick={() => onOpen(c)}
    >
      <span class={['name', { dormant: c.dormant }]}>{c.name}<BlockedMark item={c} size="0.9em" />{#if c.dormant}<span class="zz" aria-label="dormant" {@attach tip(dormantTip(c))}><BellSimpleZIcon size="0.9em" /></span>{/if}</span>
      {#if status !== 'done' && (progress.has(c.id) || c.scheduled_on || c.due_on || nextOf(c))}
        <span class="meta">
          {#if progress.has(c.id)}
            <span class="part"><CheckSquareOffsetIcon size="0.85rem" />{progress.get(c.id)!.done}/{progress.get(c.id)!.all}</span>
          {/if}
          {#if c.scheduled_on}<span class="part">{shortDate(c.scheduled_on)}</span>{/if}
          {#if nextOf(c)}
            <span class={['part', { overdue: isPast(nextOf(c)!.due_on!) }]} {@attach tip(nextOf(c)!.sensitive ? 'a task' : nextOf(c)!.title)}>next {dueText(nextOf(c)!.due_on!)}</span>
          {/if}
          {#if c.due_on}<span class={['part', { overdue: isPast(c.due_on) }]}>{dueText(c.due_on)}</span>{/if}
        </span>
      {/if}
    </button>
  </li>
{/snippet}

<style>
  .lane { min-width: 0; }
  .head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    margin-bottom: -0.2rem;
  }
  .count { margin-left: 0.2rem; font-variant-numeric: tabular-nums; }
  .plus { color: var(--muted); font-size: 1.1rem; line-height: 1; padding: 0 0.1rem; }
  .plus:hover { color: var(--fg); }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  ul.droppable { min-height: 2.5rem; }
  li { border-top: 1px solid transparent; }
  li.line { border-top-color: var(--fg); }

  .item {
    width: 100%;
    text-align: left;
    display: flex;
    flex-direction: column;
    gap: 0.1rem;
    padding: 0.35rem 0.1rem;
    line-height: 1.35;
    cursor: grab;
  }
  .item.dragging { opacity: 0.35; }
  .name { font-size: 1.05rem; overflow-wrap: anywhere; }
  .name.dormant { color: var(--muted); }
  .zz { display: inline-flex; vertical-align: -0.2em; margin-left: 0.35rem; }
  .item.nested { padding-left: 1.1rem; }
  /* on the li so the line runs through the drop-line border too */
  li:has(> .item.nested) {
    --t: 0rem;
    --b: 0rem;
    background: linear-gradient(var(--border-strong), var(--border-strong)) no-repeat 0.4rem var(--t) / 1px calc(100% - var(--t) - var(--b));
  }
  li:has(> .group) + li:has(> .item.nested) { --t: 0.4rem; }
  li:has(> .item.nested):not(:has(+ li > .item.nested)) { --b: 0.4rem; }
  .group {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.35rem 0.1rem;
    text-align: left;
  }
  .group-name { overflow-wrap: anywhere; }
  .group .count { margin-left: 0.3rem; font-size: 0.8rem; }
  .chevron { margin-left: auto; display: inline-flex; color: var(--muted); }
  .item:hover .name { color: var(--muted); }

  .meta {
    display: flex;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: var(--muted);
  }
  .part { display: inline-flex; align-items: center; gap: 0.25rem; }
  .part + .part::before {
    content: '·';
    margin: 0 0.1rem 0 0.35rem;
  }
  .overdue { color: var(--danger); }

  .more { font-size: 0.85rem; padding: 0.35rem 0.1rem; }

  .end input {
    width: 100%;
    padding: 0.35rem 0.1rem;
    border-bottom: 1px solid transparent;
  }
  .end input:focus { border-bottom-color: var(--fg); }
</style>
