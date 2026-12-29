<script lang="ts">
  import { timerState } from '../lib/timer.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import { refreshAll } from '../lib/refresh'
  import PlayIcon from 'phosphor-svelte/lib/PlayIcon'

</script>

{#if timerState.running}
  <div class="timer">
    <span class="dot" aria-hidden="true"></span>
    <span class="name" {@attach tip(timerState.running.log.task_title ? timerState.running.campaign_name : undefined)}>{timerState.label}</span>
    <span class="elapsed">{timerState.elapsed}</span>
    {#if timerState.running.log.ticked.length > 0}
      <span class="ticked" {@attach tip(timerState.running.log.ticked.join(' · '))}>{timerState.running.log.ticked.length}✓</span>
    {/if}
    <button class="stop" onclick={() => timerState.stop()} disabled={timerState.busy} aria-label="Stop the timer" {@attach tip('stop and add a note')}><span class="square"></span></button>
  </div>
{:else if timerState.resumable}
  <button
    class="resume"
    onclick={async () => { await timerState.resume(); refreshAll() }}
    disabled={timerState.busy}
    aria-label="Resume the last timer"
    {@attach tip(`resume ${timerState.resumable.task_title ?? 'last timer'}`)}
  ><PlayIcon size="1rem" /></button>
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
  .ticked { color: var(--muted); font-size: 0.85rem; font-variant-numeric: tabular-nums; }
  .stop { line-height: 1; }
  .square { display: inline-block; width: 0.6rem; height: 0.6rem; background: currentColor; vertical-align: middle; position: relative; top: calc(-0.08em - 1px); }
  .error { color: var(--danger); font-size: 0.85rem; }
  .resume { display: inline-flex; align-self: center; color: var(--muted); position: relative; top: 2px; }
  .resume:hover { color: var(--fg); }
</style>
