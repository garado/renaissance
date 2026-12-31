<script lang="ts">
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import { store } from '../lib/store.svelte'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import RepeatIcon from 'phosphor-svelte/lib/RepeatIcon'
  import { repeatLabel } from '../lib/repeat'
  import { tip } from '../lib/tooltip.svelte'
  import BlockedMark from './BlockedMark.svelte'
  import CheckSquareOffsetIcon from 'phosphor-svelte/lib/CheckSquareOffsetIcon'
  import { dueText, isPast, shortDate } from '../lib/dates'
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import type { Task } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import { byStatusDuePriorityName } from '../lib/priority'
  import { useModalToggleAll } from '../lib/page-keys.svelte'

  let { campaignId, onOpen, version = 0, adding = $bindable(false), count = $bindable() }: {
    count?: number
    adding?: boolean
    campaignId: string
    onOpen: (task: Task) => void
    version?: number
  } = $props()

  const tasks = $derived(store.loaded ? store.tasks.filter((t) => t.campaign_id === campaignId && t.status !== 'dropped') : null)
  let error = $state<string | null>(null)
  let draft = $state('')

  $effect(() => {
    void version
    void (store.loaded ? store.sync() : store.load())
  })

  const next = { todo: 'started', started: 'done', done: 'todo', dropped: 'todo' } as const

  async function cycle(t: Task) {
    if (!(await boardState.updateTask(t, { status: next[t.status] }))) error = boardState.error
  }

  async function add(e: KeyboardEvent) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    draft = ''
    if (!(await boardState.createTask(campaignId, text))) {
      draft = text
      error = boardState.error
    }
  }

  let showLater = $state(true)
  let showDone = $state(false)
  const sorted = $derived([...(tasks ?? [])].sort(byStatusDuePriorityName))
  const open = $derived(sorted.filter((t) => t.status !== 'done'))
  const done = $derived(sorted.filter((t) => t.status === 'done'))
  const current = $derived(open.filter((t) => t.deferred_until === null && !t.blocked))
  const later = $derived(open.filter((t) => t.deferred_until !== null || t.blocked))

  useModalToggleAll(() => {
    const expand = (later.length > 0 && !showLater) || (done.length > 0 && !showDone)
    showLater = expand
    showDone = expand
  })

  $effect(() => {
    if (tasks) count = tasks.filter((t) => t.status === 'todo' || t.status === 'started').length
  })
</script>

{#snippet row(t: Task)}
    <li class={{ done: t.status === 'done' }}>
      <button type="button" class="mark" onclick={() => cycle(t)} aria-label="Status: {t.status}. Click to advance.">
        {#if t.status === 'done'}
          <CheckCircleIcon size="1rem" weight="fill" />
        {:else if t.status === 'started'}
          <CircleHalfIcon size="1rem" weight="fill" />
        {:else}
          <CircleIcon size="1rem" weight="bold" />
        {/if}
      </button>
      <button type="button" class="body" onclick={() => onOpen(t)}>
        <span class="line"><span class={['name', { sensitive: t.sensitive }]}>{t.title}</span><BlockedMark item={t} /></span>
        {#if t.checklist.length > 0 || t.due_on || t.repeat || t.deferred_until}
          <span class="meta">
            {#if t.checklist.length > 0}
              <span class="part"><CheckSquareOffsetIcon size="0.85rem" />{t.checklist.filter((i) => i.done).length}/{t.checklist.length}</span>
            {/if}
            {#if t.due_on}<span class={['part', { overdue: t.status !== 'done' && isPast(t.due_on) }]}>{dueText(t.due_on)}</span>{/if}
          {#if t.deferred_until}<span class="part">from {shortDate(t.deferred_until)}</span>{/if}
            {#if t.repeat}<span class="part" {@attach tip(repeatLabel(t.repeat))}><RepeatIcon size="0.85rem" /></span>{/if}
          </span>
        {/if}
      </button>
    </li>
{/snippet}

<section>
  {#if error}<p class="error">{error}</p>{/if}
  {#if tasks}
    {#if tasks.length === 0 && !adding}<p class="muted">No tasks added</p>{/if}
    <ul>
      {#each current as t (t.id)}
        {@render row(t)}
      {/each}
    </ul>
    {#if later.length > 0}
      <button type="button" class="later" onclick={() => (showLater = !showLater)}>
        later ({later.length}){#if showLater}<CaretDownIcon size="0.7rem" />{:else}<CaretRightIcon size="0.7rem" />{/if}
      </button>
      {#if showLater}
        <ul class="deferred">
          {#each later as t (t.id)}
            {@render row(t)}
          {/each}
        </ul>
      {/if}
    {/if}
    {#if done.length > 0}
      <button type="button" class="later" onclick={() => (showDone = !showDone)}>
        done ({done.length}){#if showDone}<CaretDownIcon size="0.7rem" />{:else}<CaretRightIcon size="0.7rem" />{/if}
      </button>
      {#if showDone}
        <ul>
          {#each done as t (t.id)}
            {@render row(t)}
          {/each}
        </ul>
      {/if}
    {/if}
    {#if adding}
      <input
        class="add"
        bind:value={draft}
        onkeydown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            e.currentTarget.blur()
          } else void add(e)
        }}
        onblur={() => {
          if (!draft.trim()) adding = false
        }}
        placeholder="task name"
        aria-label="New task"
        {@attach (el) => el.focus()}
      />
    {/if}
  {:else if !error}
    <p class="muted">loading…</p>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; }
  p { margin: 0; }
  .error { color: var(--danger); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
  li { display: flex; align-items: baseline; gap: 0.5rem; }
  .mark { display: flex; flex: none; align-self: flex-start; margin-top: 0.22rem; }
  .body { display: flex; flex-direction: column; text-align: left; min-width: 0; }
  .name { overflow-wrap: anywhere; }
  .body:hover .name { color: var(--muted); }
  .meta { display: flex; flex-wrap: wrap; align-items: center; font-size: 0.72rem; }
  .part { display: inline-flex; align-items: center; gap: 0.25rem; }
  .part + .part::before { content: '·'; margin: 0 0.1rem 0 0.35rem; }
  .overdue { color: var(--danger); }
  .done .name { color: var(--muted); text-decoration: line-through; }
  .later { display: inline-flex; align-items: center; gap: 0.3rem; align-self: flex-start; font-size: 0.8rem; color: var(--muted); }
  .later:hover { color: var(--fg); }
  .deferred { opacity: 0.6; }
  .add { padding: 0.2rem 0 0.2rem 1.5rem; border-bottom: 1px solid transparent; }
  .add:focus { border-bottom-color: var(--fg); }
</style>
