<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { dueText, isPast } from '../lib/dates'
  import { dropIndexAt } from '../lib/drag'
  import { frontsState, laneKey, type Lane } from '../lib/fronts.svelte'
  import PriorityMark from './PriorityMark.svelte'

  let { front, status, onOpen }: { front: Front; status: Lane; onOpen: (c: Campaign) => void } = $props()

  /** Done can grow long: show the latest few unless expanded. */
  const DONE_SHOWN = 5

  let list: HTMLElement
  let draft = $state('')
  let expanded = $state(false)

  const key = $derived(laneKey(front.id, status))
  const campaigns = $derived(frontsState.lane(front.id, status))
  const shown = $derived(status === 'done' && !expanded ? campaigns.slice(0, DONE_SHOWN) : campaigns)
  const isTarget = $derived(frontsState.dragging !== null && frontsState.dropLane === key)
  const others = $derived(shown.filter((c) => c.id !== frontsState.dragging?.id))

  const tagNames = (c: Campaign) =>
    c.tag_front_ids.map((id) => frontsState.front(id)?.name).filter(Boolean)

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
    if (!(await frontsState.createCampaign(front.id, status, name))) draft = name // keep what was typed
  }
</script>

<div class={['lane', { target: isTarget }]}>
  <div class="label head">{status} <span class="count">{campaigns.length}</span></div>

  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <ul
    bind:this={list}
    ondragover={onDragOver}
    ondrop={onDrop}
    ondragleave={(e) => {
      if (!list.contains(e.relatedTarget as Node)) frontsState.dropLane = undefined
    }}
  >
    {#each shown as c (c.id)}
      <li class={{ line: isTarget && others.indexOf(c) === frontsState.dropIndex }}>
        <button
          class={['item', { dragging: frontsState.dragging?.id === c.id }]}
          data-campaign={c.id}
          draggable="true"
          ondragstart={(e) => onDragStart(e, c)}
          ondragend={onDragEnd}
          onclick={() => onOpen(c)}
        >
          <span class="name"><PriorityMark priority={c.priority} />{c.name}</span>
          {#if (c.due_on && status !== 'done') || c.tag_front_ids.length > 0}
            <span class="meta">
              {#if c.due_on && status !== 'done'}
                <span class={['part', { overdue: isPast(c.due_on) }]}>{dueText(c.due_on)}</span>
              {/if}
              {#if c.tag_front_ids.length > 0}<span class="part">+ {tagNames(c).join(', ')}</span>{/if}
            </span>
          {/if}
        </button>
      </li>
    {/each}
    {#if status === 'done' && campaigns.length > DONE_SHOWN}
      <li>
        <button class="more muted" onclick={() => (expanded = !expanded)}>
          {expanded ? 'show fewer' : `${campaigns.length - DONE_SHOWN} more`}
        </button>
      </li>
    {/if}
    <li class={['end', { line: isTarget && frontsState.dropIndex >= others.length }]}>
      {#if status !== 'done'}
        <form onsubmit={add}>
          <input
            bind:value={draft}
            placeholder="+ add"
            aria-label="Add a campaign to {front.name}, {status}"
            onkeydown={(e) => e.key === 'Escape' && (e.currentTarget as HTMLInputElement).blur()}
          />
        </form>
      {/if}
    </li>
  </ul>
</div>

<style>
  .lane { min-width: 0; }
  .head { margin-bottom: 0.35rem; }
  .count { margin-left: 0.35rem; font-variant-numeric: tabular-nums; }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    min-height: 2.5rem;
  }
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
  .name { overflow-wrap: anywhere; }
  .item:hover .name { color: var(--muted); }

  .meta {
    display: flex;
    flex-wrap: wrap;
    font-size: 0.72rem;
    color: var(--muted);
  }
  .part + .part::before { content: '|'; margin: 0 0.4rem; }
  .overdue { color: var(--danger); }

  .more { font-size: 0.85rem; padding: 0.35rem 0.1rem; }

  .end input {
    width: 100%;
    padding: 0.35rem 0.1rem;
    border-bottom: 1px solid transparent;
  }
  .end input:focus { border-bottom-color: var(--fg); }
</style>
