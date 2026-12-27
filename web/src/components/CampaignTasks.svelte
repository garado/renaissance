<script lang="ts">
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import { api, call, type Task } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import { errorMessage } from '../lib/session.svelte'

  let { campaignId, onOpen, version = 0 }: {
    campaignId: string
    onOpen: (task: Task) => void
    version?: number
  } = $props()

  let tasks = $state<Task[] | null>(null)
  let error = $state<string | null>(null)
  let draft = $state('')

  async function load() {
    try {
      const all = await call(api.GET('/tasks', { params: { query: { campaign_id: campaignId } } }))
      tasks = all.filter((t) => t.status !== 'dropped')
    } catch (err) {
      error = errorMessage(err)
    }
  }

  $effect(() => {
    void version
    void load()
  })

  const done = $derived((tasks ?? []).filter((t) => t.status === 'done').length)
  const next = { todo: 'started', started: 'done', done: 'todo', dropped: 'todo' } as const

  async function cycle(t: Task) {
    if (await boardState.updateTask(t, { status: next[t.status] })) await load()
    else error = boardState.error
  }

  async function add(e: KeyboardEvent) {
    if (e.key !== 'Enter') return
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    draft = ''
    if (await boardState.createTask(campaignId, text)) await load()
    else {
      draft = text
      error = boardState.error
    }
  }
</script>

<section>
  <h3>tasks {#if tasks?.length}<span class="muted">{done}/{tasks.length}</span>{/if}</h3>
  {#if error}<p class="error">{error}</p>{/if}
  {#if tasks}
    <ul>
      {#each tasks as t (t.id)}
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
          <button type="button" class="name" onclick={() => onOpen(t)}>{t.title}</button>
        </li>
      {/each}
    </ul>
    <input class="add" bind:value={draft} onkeydown={add} placeholder="+ add task" aria-label="Add a task" />
  {:else if !error}
    <p class="muted">loading…</p>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 0.5rem; min-width: 0; }
  h3 { font-weight: 400; font-size: 1rem; margin: 0; }
  h3 .muted { margin-left: 0.4rem; }
  p { margin: 0; }
  .error { color: var(--danger); }
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.25rem; }
  li { display: flex; align-items: baseline; gap: 0.5rem; }
  .mark { display: flex; flex: none; align-self: center; }
  .name { text-align: left; overflow-wrap: anywhere; }
  .name:hover { color: var(--muted); }
  .done .name { color: var(--muted); text-decoration: line-through; }
  .add { padding: 0.2rem 0 0.2rem 1.5rem; border-bottom: 1px solid transparent; }
  .add:focus { border-bottom-color: var(--fg); }
</style>
