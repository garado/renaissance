<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { timeAgo } from '../lib/dates'
  import { tip } from '../lib/tooltip.svelte'
  import { frontsState, LANES } from '../lib/fronts.svelte'
  import CampaignLane from './CampaignLane.svelte'

  let {
    front, onEditFront, onEditCampaign,
  }: { front: Front; onEditFront: () => void; onEditCampaign: (c: Campaign) => void } = $props()

  const QUIET_DAYS = 14
  // only worth showing once a front has gone quiet
  const quiet = $derived.by(() => {
    if (!front.last_touched_at) return 'no progress yet'
    const days = Math.floor((Date.now() - Date.parse(front.last_touched_at)) / 86_400_000)
    if (days < QUIET_DAYS) return null
    if (days < 60) return `quiet ${Math.floor(days / 7)} weeks`
    if (days < 730) return `quiet ${Math.floor(days / 30)} months`
    return `quiet ${Math.floor(days / 365)} years`
  })
</script>

<section class="front">
  <header>
    <button class="name" onclick={onEditFront}>
      <span class="swatch" style:--c={front.color} aria-hidden="true"></span>
      <h2>{front.name}</h2>
    </button>
    {#if quiet}
      <span class="meta" {@attach tip(front.last_touched_at ? `last progress ${timeAgo(front.last_touched_at)}` : undefined)}>{quiet}</span>
    {/if}
  </header>

  <div class="lanes">
    {#each LANES.filter((s) => frontsState.laneShown(s)) as status (status)}
      <CampaignLane {front} {status} onOpen={onEditCampaign} />
    {/each}
  </div>
</section>

<style>
  header {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    margin-bottom: 0.6rem;
  }
  .name {
    display: flex;
    align-items: baseline;
    gap: 0.6rem;
  }
  .swatch {
    width: 0.75rem;
    height: 0.75rem;
    background: var(--c);
    border: 1px solid var(--c);
    flex: none;
  }
  h2 {
    font-size: 1.25rem;
    font-weight: 400;
    line-height: 1.2;
    margin: 0;
  }
  .name:hover h2 { color: var(--muted); }
  .meta { color: var(--muted); font-size: 0.85rem; }

  .lanes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0.75rem;
  }
</style>
