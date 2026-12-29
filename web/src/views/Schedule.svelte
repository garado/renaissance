<script lang="ts">
  import ChoiceControl from '../components/ChoiceControl.svelte'
  import ToggleControl from '../components/ToggleControl.svelte'
  import ScheduleFronts from '../components/ScheduleFronts.svelte'
  import ScheduleTimeline from '../components/ScheduleTimeline.svelte'
  import ScheduleCalendar from '../components/ScheduleCalendar.svelte'
  import { calendarZoom } from '../lib/calendar.svelte'
  import { Choice, usePageView } from '../lib/choice.svelte'
  import { scheduleState } from '../lib/schedule.svelte'

  const view = new Choice('view.schedule', [
    { id: 'timeline', label: 'timeline' },
    { id: 'front', label: 'front' },
    { id: 'calendar', label: 'calendar' },
  ])
  usePageView(view)

  $effect(() => {
    void scheduleState.init()
    scheduleState.live.start()
    return () => scheduleState.live.stop()
  })
</script>

<div class="bar">
  <ChoiceControl label="view" choice={view} />
  {#if view.current === 'calendar'}
    <ChoiceControl label="zoom" choice={calendarZoom} />
  {:else}
    <ToggleControl label="show" toggles={[scheduleState.showNotes]} />
  {/if}
</div>

{#if scheduleState.error}
  <p class="error">
    {scheduleState.error}
    <button onclick={() => (scheduleState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if !scheduleState.loaded && !scheduleState.error}
  <p class="muted">loading…</p>
{:else if view.current === 'front'}
  <ScheduleFronts />
{:else if view.current === 'calendar'}
  <ScheduleCalendar />
{:else}
  <ScheduleTimeline />
{/if}

<style>
  .bar { display: flex; align-items: baseline; gap: 2rem; flex-wrap: wrap; margin-bottom: 1rem; }

  .error {
    color: var(--danger);
    margin: 0 0 1rem;
    display: flex;
    gap: 0.75rem;
  }
</style>
