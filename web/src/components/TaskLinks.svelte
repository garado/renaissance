<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import type { Campaign, Task } from '../lib/api'
  import { store } from '../lib/store.svelte'
  import { boardState } from '../lib/board.svelte'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'

  let { taskId, blockedBy = $bindable(), related = $bindable(), adding = $bindable(), onOpen, onOpenCampaign }: {
    taskId: string
    blockedBy: string[]
    related: string[]
    adding: boolean
    onOpen: (t: Task) => void
    onOpenCampaign: (c: Campaign) => void
  } = $props()

  type Kind = 'waits' | 'blocks' | 'related'
  let kind = $state<Kind>('waits')
  let query = $state('')
  let highlighted = $state(0)
  let error = $state<string | null>(null)

  async function editOther(t: Task, patch: { blocked_by?: string[]; related?: string[] }) {
    error = (await boardState.updateTask(t, patch)) ? null : boardState.error ?? 'could not save'
  }

  const byId = (ids: string[]) => ids.map((id) => store.task(id)).filter((t): t is Task => t !== undefined)
  const waits = $derived(byId(blockedBy))
  const blocks = $derived(store.tasks.filter((t) => t.blocked_by.includes(taskId)))
  const blocksCampaigns = $derived(store.campaigns.filter((c) => c.blocked_by.includes(taskId)))
  const incoming = $derived(store.tasks.filter((t) => t.related.includes(taskId) && !related.includes(t.id)))
  const relatedAll = $derived([...byId(related), ...incoming])

  const campaignName = (t: Task) => store.campaign(t.campaign_id)?.name ?? 'inbox'
  const isOpen = (t: Task) => t.status === 'todo' || t.status === 'started'

  const linked = $derived(new Set([taskId, ...blockedBy, ...related, ...incoming.map((t) => t.id), ...blocks.map((t) => t.id), ...blocksCampaigns.map((c) => c.id)]))
  type Match = { id: string; title: string; sub: string; done: boolean; sensitive: boolean; task?: Task; campaign?: Campaign }
  const matches = $derived.by((): Match[] => {
    const q = query.trim().toLowerCase()
    if (!q) return []
    const tasks: Match[] = store.tasks
      .filter((t) => !linked.has(t.id) && t.title.toLowerCase().includes(q))
      .map((t) => ({ id: t.id, title: t.title, sub: campaignName(t), done: !isOpen(t), sensitive: t.sensitive, task: t }))
    const campaigns: Match[] = kind !== 'blocks' ? [] : store.campaigns
      .filter((c) => !linked.has(c.id) && c.name.toLowerCase().includes(q))
      .map((c) => ({ id: c.id, title: c.name, sub: 'campaign', done: c.status === 'done' || c.status === 'dropped', sensitive: false, campaign: c }))
    return [...campaigns, ...tasks]
      .sort((a, b) => Number(a.done) - Number(b.done) || a.title.localeCompare(b.title))
      .slice(0, 8)
  })

  async function blockCampaign(c: Campaign, blockedBy: string[]) {
    error = (await boardState.updateCampaign(c, { blocked_by: blockedBy })) ? null : boardState.error ?? 'could not save'
  }

  function pick(m: Match) {
    if (m.campaign) void blockCampaign(m.campaign, [...m.campaign.blocked_by, taskId])
    else if (kind === 'waits') blockedBy = [...blockedBy, m.id]
    else if (kind === 'blocks') void editOther(m.task!, { blocked_by: [...m.task!.blocked_by, taskId] })
    else related = [...related, m.id]
    query = ''
    highlighted = 0
    adding = false
  }

  function unlinkIncoming(t: Task, field: 'blocked_by' | 'related') {
    void editOther(t, { [field]: t[field].filter((id) => id !== taskId) })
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

{#snippet row(t: Task, remove: () => void)}
  <li>
    <span class="mark">
      {#if t.status === 'done'}<CheckCircleIcon size="0.95rem" weight="fill" />{:else if t.status === 'started'}<CircleHalfIcon size="0.95rem" weight="fill" />{:else}<CircleIcon size="0.95rem" weight="bold" />{/if}
    </span>
    <button type="button" class={['body', { done: !isOpen(t) }]} onclick={() => onOpen(t)}>
      <span class="line"><span class={['name', { sensitive: t.sensitive }]}>{t.title}</span><BlockedMark item={t} /></span>
      <span class="sub">{campaignName(t)}</span>
    </button>
    <button type="button" class="remove" onclick={remove} aria-label="Remove link"><XIcon size="0.8rem" /></button>
  </li>
{/snippet}

<div class="links">
  {#if error}<p class="error">{error}</p>{/if}
  {#if adding}
    <div class="add">
      <div class="options">
        <button type="button" class={{ active: kind === 'waits' }} onclick={() => (kind = 'waits')}>blocked by</button>
        <button type="button" class={{ active: kind === 'blocks' }} onclick={() => (kind = 'blocks')}>blocks</button>
        <button type="button" class={{ active: kind === 'related' }} onclick={() => (kind = 'related')}>related</button>
      </div>
      <input
        bind:value={query}
        placeholder="task"
        aria-label="Find a task"
        oninput={() => (highlighted = 0)}
        onkeydown={onKeydown}
        onblur={() => { if (!query.trim()) adding = false }}
        {@attach (el) => el.focus()}
      />
      {#if matches.length}
        <ul class="matches">
          {#each matches as m, i (m.id)}
            <li>
              <button
                type="button"
                class={['match', { highlighted: i === highlighted, done: m.done }]}
                onmousedown={(e) => { e.preventDefault(); pick(m) }}
                onmousemove={() => (highlighted = i)}
              ><span class={{ sensitive: m.sensitive }}>{m.title}</span> <span class="sub">{m.sub}</span></button>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  {/if}

  {#if waits.length}
    <section>
      <h3 class="label">blocked by ({waits.length})</h3>
      <ul>
        {#each waits as t (t.id)}
          {@render row(t, () => (blockedBy = blockedBy.filter((id) => id !== t.id)))}
        {/each}
      </ul>
    </section>
  {/if}
  {#if blocks.length || blocksCampaigns.length}
    <section>
      <h3 class="label">blocks ({blocks.length + blocksCampaigns.length})</h3>
      <ul>
        {#each blocksCampaigns as c (c.id)}
          <li>
            <span class="mark"></span>
            <button type="button" class={['body', { done: c.status === 'done' || c.status === 'dropped' }]} onclick={() => onOpenCampaign(c)}>
              <span class="line"><span class="name">{c.name}</span><BlockedMark item={c} /></span>
              <span class="sub">campaign</span>
            </button>
            <button type="button" class="remove" onclick={() => blockCampaign(c, c.blocked_by.filter((id) => id !== taskId))} aria-label="Remove link"><XIcon size="0.8rem" /></button>
          </li>
        {/each}
        {#each blocks as t (t.id)}
          {@render row(t, () => unlinkIncoming(t, 'blocked_by'))}
        {/each}
      </ul>
    </section>
  {/if}
  {#if relatedAll.length}
    <section>
      <h3 class="label">related ({relatedAll.length})</h3>
      <ul>
        {#each relatedAll as t (t.id)}
          {@render row(t, () => (related.includes(t.id) ? (related = related.filter((id) => id !== t.id)) : unlinkIncoming(t, 'related')))}
        {/each}
      </ul>
    </section>
  {/if}
  {#if !adding && !waits.length && !blocks.length && !blocksCampaigns.length && !relatedAll.length}
    <p class="muted empty">No links added</p>
  {/if}
</div>

<style>
  .links { display: flex; flex-direction: column; gap: 0.8rem; }
  section { display: flex; flex-direction: column; gap: 0.3rem; }
  h3 { margin: 0; font-size: 0.75rem; font-weight: 400; }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
  li { display: flex; align-items: flex-start; gap: 0.5rem; }
  .mark { display: flex; margin-top: 0.2rem; color: var(--muted); min-width: 0.95rem; }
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
  .error { margin: 0; color: var(--danger); font-size: 0.85rem; }
</style>
