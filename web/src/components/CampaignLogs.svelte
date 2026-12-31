<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call } from '../lib/api'
  import { formatDuration, shortDate } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import Markdown from './Markdown.svelte'
  import { amountText } from '../lib/counters'
  import { store } from '../lib/store.svelte'

  type WorkLog = components['schemas']['WorkLog']

  let { campaignId, taskId, onOpen, version = 0 }: {
    campaignId?: string
    taskId?: string
    onOpen: (log: WorkLog) => void
    version?: number
  } = $props()

  let logs = $state<WorkLog[] | null>(null)
  let error = $state<string | null>(null)

  $effect(() => {
    void version
    void (async () => {
      try {
        logs = await call(api.GET('/work-logs', { params: { query: taskId ? { task_id: taskId } : { campaign_id: campaignId } } }))
      } catch (err) {
        error = errorMessage(err)
      }
    })()
  })

  const running = (l: WorkLog) => l.started_at !== null && l.ended_at === null
  const taskNames = (l: WorkLog) => {
    const names = l.task_ids.map((id) => store.task(id)?.title).filter((t) => t !== undefined)
    return names.length > 0 ? names.join(', ') : (l.task_title ?? 'campaign')
  }
</script>

<section>
  {#if error}
    <p class="error">{error}</p>
  {:else if logs === null}
    <p class="muted">loading…</p>
  {:else if logs.length === 0}
    <p class="muted">No logs added</p>
  {:else}
    <ul>
      {#each logs as log (log.id)}
        <li>
          <div
            class="entry"
            role="button"
            tabindex="0"
            onclick={(e) => !(e.target as HTMLElement).closest('a') && onOpen(log)}
            onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), onOpen(log))}
          >
            <span class="day muted">{shortDate(log.worked_on)}</span>
            {#if !taskId || running(log) || log.minutes || (log.amount && log.counter_name)}
            <span class={['name', { bare: taskId }]}>{taskId ? '' : taskNames(log)}{#if running(log)}<span class="running">running</span>{:else if log.minutes}<span class="muted dur">({formatDuration(log.minutes)})</span>{/if}{#if log.amount && log.counter_name}<span class="muted dur">{amountText(log.amount, log.counter_name)}</span>{/if}</span>
            {/if}
            {#if log.note}<div class="note"><Markdown text={log.note} /></div>{/if}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 0.6rem; min-width: 0; }
  p { margin: 0; }
  .error { color: var(--danger); }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
  }
  .entry { display: grid; grid-template-columns: 4rem minmax(0, 1fr); column-gap: 0.6rem; align-items: baseline; cursor: pointer; }
  .day { font-size: 0.75rem; white-space: nowrap; text-transform: capitalize; }
  .name { overflow-wrap: anywhere; font-weight: 700; }
  .name.bare .dur, .name.bare .running { margin-left: 0; }
  .name .dur, .name .running { font-weight: 400; }
  .dur { font-size: 0.75rem; }
  .dur, .running { margin-left: 0.3em; }
  .running { color: var(--danger); }
  .note { grid-column: 2; font-size: 0.9rem; }
  .entry:hover .name { color: var(--muted); }
</style>
