<script lang="ts">
  import ChoiceControl from '../components/ChoiceControl.svelte'
  import ToggleControl from '../components/ToggleControl.svelte'
  import SlipFronts from '../components/SlipFronts.svelte'
  import SlipTimeline from '../components/SlipTimeline.svelte'
  import SlipCalendar from '../components/SlipCalendar.svelte'
  import { Choice } from '../lib/choice.svelte'
  import { slipstreamState } from '../lib/slipstream.svelte'

  const view = new Choice('view.slipstream', [
    { id: 'timeline', label: 'timeline' },
    { id: 'front', label: 'front' },
    { id: 'calendar', label: 'calendar' },
  ])

  $effect(() => {
    void slipstreamState.init()
    slipstreamState.live.start()
    return () => slipstreamState.live.stop()
  })
</script>

<div class="bar">
  <ChoiceControl label="view" choice={view} />
  {#if view.current !== 'calendar'}
    <ToggleControl label="show" toggles={[slipstreamState.showNotes]} />
  {/if}
</div>

{#if slipstreamState.error}
  <p class="error">
    {slipstreamState.error}
    <button onclick={() => (slipstreamState.error = null)} aria-label="dismiss">×</button>
  </p>
{/if}

{#if !slipstreamState.loaded && !slipstreamState.error}
  <p class="muted">loading…</p>
{:else if view.current === 'front'}
  <SlipFronts />
{:else if view.current === 'calendar'}
  <SlipCalendar />
{:else}
  <SlipTimeline />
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
