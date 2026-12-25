<script lang="ts">
  import type { Campaign, Front } from '../lib/api'
  import { timeAgo } from '../lib/dates'
  import { LANES } from '../lib/fronts.svelte'
  import CampaignLane from './CampaignLane.svelte'

  let {
    front, onEditFront, onEditCampaign,
  }: { front: Front; onEditFront: () => void; onEditCampaign: (c: Campaign) => void } = $props()
</script>

<section class="front">
  <header>
    <button class="name" onclick={onEditFront}>
      <span class="swatch" style:--c={front.color} aria-hidden="true"></span>
      <h2>{front.name}</h2>
    </button>
    <span class="meta">
      {front.last_touched_at ? `touched ${timeAgo(front.last_touched_at)}` : 'never touched'}
    </span>
  </header>

  <div class="lanes">
    {#each LANES as status (status)}
      <CampaignLane {front} {status} onOpen={onEditCampaign} />
    {/each}
  </div>
</section>

<style>
  /* One kanban column per front; its lanes stack inside it. */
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
