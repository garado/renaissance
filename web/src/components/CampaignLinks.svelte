<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import type { Task } from '../lib/api'
  import { store } from '../lib/store.svelte'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'

  let { campaignId, blockedBy = $bindable(), adding = $bindable(), onOpen }: {
    campaignId: string
    blockedBy: string[]
    adding: boolean
    onOpen: (t: Task) => void
  } = $props()

  let query = $state('')
  let highlighted = $state(0)

  const blockers = $derived(blockedBy.map((id) => store.task(id)).filter((t): t is Task => t !== undefined))
  const campaignName = (t: Task) => store.campaign(t.campaign_id)?.name ?? 'inbox'
  const isOpen = (t: Task) => t.status === 'todo' || t.status === 'started'

  const matches = $derived.by(() => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    return store.tasks
      .filter((t) => !blockedBy.includes(t.id) && t.title.toLowerCase().includes(q))
      .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || Number(a.campaign_id === campaignId) - Number(b.campaign_id === campaignId) || a.title.localeCompare(b.title))
      .slice(0, 8)
  })

  function pick(t: Task) {
    blockedBy = [...blockedBy, t.id]
    query = ''
    highlighted = 0
    adding = false
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (matches.length) highlighted = (highlighted + (e.key === 'ArrowDown' ? 1 : -1) + matches.length) % matches.length
    } else if (e.key === 'Enter') {
      e.preventDefault()
      if (matches[highlighted]) pick(matches[highlighted])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      adding = false
      query = ''
    }
  }
</script>

<div class="links">
  {#if adding}
    <div class="add">
      <input
        bind:value={query}
        placeholder="blocked by task"
        aria-label="Find a task"
        oninput={() => (highlighted = 0)}
        onkeydown={onKeydown}
        onblur={() => { if (!query.trim()) adding = false }}
        {@attach (el) => el.focus()}
      />
      {#if matches.length}
        <ul class="matches">
          {#each matches as t, i (t.id)}
            <li>
              <button
                type="button"
                class={['match', { highlighted: i === highlighted, done: !isOpen(t) }]}
                onmousedown={(e) => { e.preventDefault(); pick(t) }}
                onmousemove={() => (highlighted = i)}
              ><span class={{ sensitive: t.sensitive }}>{t.title}</span> <span class="sub">{campaignName(t)}</span></button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  {#if blockers.length}
    <section>
      <h3 class="label">blocked by ({blockers.length})</h3>
      <ul>
        {#each blockers as t (t.id)}
          <li>
            <span class="mark">
              {#if t.status === 'done'}<CheckCircleIcon size="0.95rem" weight="fill" />{:else if t.status === 'started'}<CircleHalfIcon size="0.95rem" weight="fill" />{:else}<CircleIcon size="0.95rem" weight="bold" />{/if}
            </span>
            <button type="button" class={['body', { done: !isOpen(t) }]} onclick={() => onOpen(t)}>
              <span class="line"><span class={['name', { sensitive: t.sensitive }]}>{t.title}</span><BlockedMark item={t} /></span>
              <span class="sub">{campaignName(t)}</span>
            </button>
            <button type="button" class="remove" onclick={() => (blockedBy = blockedBy.filter((id) => id !== t.id))} aria-label="Remove link"><XIcon size="0.8rem" /></button>
          </li>
        {/each}
      </ul>
    </section>
  {:else if !adding}
    <p class="muted empty">No links added</p>
  {/if}
</div>

<style>
  .links { display: flex; flex-direction: column; gap: 0.8rem; }
  section { display: flex; flex-direction: column; gap: 0.3rem; }
  h3 { margin: 0; font-size: 0.75rem; font-weight: 400; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
  li { display: flex; align-items: flex-start; gap: 0.5rem; }
  .mark { display: flex; margin-top: 0.2rem; color: var(--muted); }
  .body { flex: 1; min-width: 0; text-align: left; display: flex; flex-direction: column; padding: 0; }
  .body:hover .name { color: var(--muted); }
  .body.done .name { color: var(--muted); text-decoration: line-through; }
  .name { overflow-wrap: anywhere; }
  .sub { font-size: 0.72rem; color: var(--muted); }
  .remove { display: flex; margin-top: 0.22rem; color: var(--muted); opacity: 0; }
  li:hover .remove, .remove:focus-visible { opacity: 1; }
  .add { display: flex; flex-direction: column; gap: 0.4rem; }
  .add input { padding: 0.2rem 0; border-bottom: 1px solid var(--fg); }
  .matches { border: 1px solid var(--fg); gap: 0; }
  .match { width: 100%; text-align: left; padding: 0.3rem 0.6rem; font-size: 0.9rem; }
  .match.done { color: var(--muted); }
  .match.highlighted { background: var(--fg); color: var(--bg); }
  .match.highlighted .sub { color: var(--bg); }
  .empty { margin: 0; }
</style>
