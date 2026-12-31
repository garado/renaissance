<script lang="ts">
  import { api, call } from '../lib/api'
  import { formatDuration } from '../lib/dates'
  import { timerState } from '../lib/timer.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'
  import PauseIcon from 'phosphor-svelte/lib/PauseIcon'

  // a task's time, or a campaign's (its own logs and its tasks')
  let { taskId = null, campaignId = null }: { taskId?: string | null; campaignId?: string | null } = $props()

  // minutes logged; refetched when the timer starts or stops
  let total = $state(0)
  $effect(() => {
    void timerState.running?.log.id
    const query = taskId ? { task_id: taskId } : campaignId ? { campaign_id: campaignId } : null
    if (!query) return
    let stale = false
    call(api.GET('/work-logs', { params: { query } }))
      .then((logs) => { if (!stale) total = logs.reduce((sum, l) => sum + (l.minutes ?? 0), 0) })
      .catch(() => {})
    return () => { stale = true }
  })

  const running = $derived(taskId ? timerState.isRunningOnTask(taskId) : timerState.running?.log.campaign_id === campaignId)
  const start = () => (taskId ? timerState.startTask(taskId) : timerState.startCampaign(campaignId!))
</script>

<div class="row">
  <span class="label">time</span>
  <span class="time">
    <span>{total ? `${formatDuration(total)} total` : 'none logged'}</span>
    {#if running}
      <span class="muted elapsed">+ {timerState.elapsed}</span>
      <button type="button" class="btn" onclick={() => timerState.stop()} disabled={timerState.busy} aria-label="Stop the timer" {@attach tip('stop')}><PauseIcon size="1rem" weight="fill" /></button>
    {:else if !campaignId}
      <span class="muted small">move this task into a campaign to time it</span>
    {:else}
      <button
        type="button"
        class="btn"
        onclick={start}
        disabled={timerState.busy}
        aria-label="Start the timer"
        {@attach tip(timerState.running ? `start (stops ${timerState.label})` : 'start')}
      ><PlayIcon size="1rem" weight="fill" /></button>
    {/if}
  </span>
</div>

<style>
  .time { flex: 1; display: flex; align-items: baseline; gap: 0.6rem; font-variant-numeric: tabular-nums; }
  .elapsed { margin-left: auto; }
  .btn { display: inline-flex; align-self: center; color: var(--muted); }
  .btn:hover { color: var(--fg); }
  .small { font-size: 0.8rem; }
</style>
