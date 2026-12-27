<script lang="ts">
  import { timerState } from '../lib/timer.svelte'
  import { tip } from '../lib/tooltip.svelte'

</script>

{#if timerState.running}
  <div class="timer">
    <span class="dot" aria-hidden="true"></span>
    <span class="name" {@attach tip(timerState.running.log.task_title ? timerState.running.campaign_name : undefined)}>{timerState.label}</span>
    <span class="elapsed">{timerState.elapsed}</span>
    <button class="stop" onclick={() => timerState.stop()} disabled={timerState.busy} aria-label="Stop the timer" {@attach tip('stop and add a note')}><span class="square"></span></button>
  </div>
{:else if timerState.error}
  <span class="error" {@attach tip(timerState.error)}>timer error</span>
{/if}

<style>
  .timer {
    display: flex;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }
  .dot {
    width: 0.5rem;
    height: 0.5rem;
    border-radius: 50%;
    background: var(--danger);
    align-self: center;
    animation: pulse 2s ease-in-out infinite;
  }
  @keyframes pulse { 50% { opacity: 0.3; } }
  .name {
    max-width: 14rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .elapsed { color: var(--muted); font-variant-numeric: tabular-nums; }
  .stop { line-height: 1; }
  .square { display: inline-block; width: 0.6rem; height: 0.6rem; background: currentColor; vertical-align: middle; position: relative; top: -0.15em; }
  .error { color: var(--danger); font-size: 0.85rem; }
</style>
