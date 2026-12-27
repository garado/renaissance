<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call } from '../lib/api'
  import { formatDuration, shortDate } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'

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

  const total = $derived((logs ?? []).reduce((sum, l) => sum + (l.minutes ?? 0), 0))
  const running = (l: WorkLog) => l.started_at !== null && l.ended_at === null
</script>

<section>
  <h3>logs {#if total}<span class="muted">{formatDuration(total)}</span>{/if}</h3>
  {#if error}
    <p class="error">{error}</p>
  {:else if logs === null}
    <p class="muted">loading…</p>
  {:else if logs.length === 0}
    <p class="muted">nothing logged yet</p>
  {:else}
    <ul>
      {#each logs as log (log.id)}
        <li>
          <button type="button" onclick={() => onOpen(log)}>
            <span class="head">
              <span class="day muted">{shortDate(log.worked_on)}</span>
              <span class="name">{taskId ? '' : (log.task_title ?? 'campaign')}{#if running(log)}<span class="running">running</span>{:else if log.minutes}<span class="muted dur">({formatDuration(log.minutes)})</span>{/if}</span>
            </span>
            {#if log.note}<span class="note">{log.note}</span>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {/if}
</section>

<style>
  section { display: flex; flex-direction: column; gap: 0.6rem; min-width: 0; }
  h3 { font-weight: 400; font-size: 1rem; margin: 0; }
  h3 .muted { margin-left: 0.4rem; }
  p { margin: 0; }
  .error { color: var(--danger); }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0.6rem;
    overflow-y: auto;
    max-height: 70vh;
  }
  button { display: flex; flex-direction: column; text-align: left; width: 100%; }
  .head { display: flex; gap: 0.6rem; align-items: baseline; }
  .day { font-size: 0.75rem; flex: 0 0 4rem; }
  .name { overflow-wrap: anywhere; }
  .dur, .running { margin-left: 0.3em; }
  .running { color: var(--danger); }
  .note { padding-left: 4.6rem; overflow-wrap: anywhere; white-space: pre-line; }
  button:hover .name { color: var(--muted); }
</style>
