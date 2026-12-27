<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, call } from '../lib/api'
  import { formatDuration, shortDate } from '../lib/dates'
  import { errorMessage } from '../lib/session.svelte'
  import Markdown from './Markdown.svelte'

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
</script>

<section>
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
          <div
            class="row"
            role="button"
            tabindex="0"
            onclick={(e) => !(e.target as HTMLElement).closest('a') && onOpen(log)}
            onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), onOpen(log))}
          >
            <span class="head">
              <span class="day muted">{shortDate(log.worked_on)}</span>
              <span class="name">{taskId ? '' : (log.task_title ?? 'campaign')}{#if running(log)}<span class="running">running</span>{:else if log.minutes}<span class="muted dur">({formatDuration(log.minutes)})</span>{/if}</span>
            </span>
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
    overflow-y: auto;
    max-height: 70vh;
  }
  .row { display: flex; flex-direction: column; cursor: pointer; }
  .head { display: flex; gap: 0.6rem; align-items: baseline; }
  .day { font-size: 0.75rem; flex: 0 0 4rem; }
  .name { overflow-wrap: anywhere; font-weight: 700; }
  .name .dur, .name .running { font-weight: 400; }
  .dur, .running { margin-left: 0.3em; }
  .running { color: var(--danger); }
  .note { padding-left: 4.6rem; }
  .row:hover .name { color: var(--muted); }
</style>
