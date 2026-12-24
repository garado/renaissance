<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { timeAgo } from '../lib/dates'
  import { LANES } from '../lib/fronts.svelte'
  import CampaignLane from './CampaignLane.svelte'

  let {
    front, onEditFront, onEditCampaign, layout = 'board',
  }: { front: Front; onEditFront: () => void; onEditCampaign: (c: Campaign) => void; layout?: string } = $props()
</script>

<section class={['front', { paused: front.status === 'paused' }]}>
  <header>
    <button class="name" onclick={onEditFront}>
      <span class="swatch" style:--c={front.color} aria-hidden="true"></span>
      <h2>{front.name}</h2>
    </button>
    <span class="meta">
      {front.last_touched_at ? `touched ${timeAgo(front.last_touched_at)}` : 'never touched'}
      {#if front.status === 'paused'} · paused{/if}
    </span>
  </header>

  <div class={['lanes', layout]}>
    {#each LANES as status (status)}
      <CampaignLane {front} {status} onOpen={onEditCampaign} />
    {/each}
  </div>
</section>

<style>
  .front {
    padding-top: 1.25rem;
    border-top: 1px solid var(--border);
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 1.25rem;
    flex-wrap: wrap;
    margin-bottom: 0.9rem;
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
  .paused h2 { color: var(--muted); }

  .lanes {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 2rem;
  }
  @media (max-width: 48rem) {
    .lanes { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  /* List view: lanes stacked, at a readable width. */
  .lanes.list {
    grid-template-columns: minmax(0, 40rem);
    gap: 0.75rem;
  }
</style>
