<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import ClockIcon from 'phosphor-svelte/lib/ClockIcon'
  import FlagIcon from 'phosphor-svelte/lib/FlagIcon'
  import SealCheckIcon from 'phosphor-svelte/lib/SealCheckIcon'
  import { scheduleState, type Entry } from '../lib/schedule.svelte'

  let { entry }: { entry: Entry } = $props()

  const color = $derived(scheduleState.front(entry.frontId)?.color ?? 'var(--border-strong)')
</script>

<div class={['item', { faded: entry.faded }]} style:--c={color}>
  <span class="icon" aria-hidden="true">
    {#if entry.icon === 'work'}<ClockIcon size="0.95rem" weight="bold" />
    {:else if entry.icon === 'done'}<CheckCircleIcon size="0.95rem" weight="fill" />
    {:else if entry.icon === 'campaign-done'}<SealCheckIcon size="0.95rem" weight="fill" />
    {:else if entry.icon === 'due'}<FlagIcon size="0.95rem" />
    {:else}<CircleIcon size="0.95rem" />{/if}
  </span>
  <span class="text">
    <span class={['title', { sensitive: entry.sensitive && entry.icon !== 'work' }]}>{entry.title}</span><BlockedMark id={entry.refId} />
    <span class={['sub', { sensitive: entry.sensitive && entry.icon === 'work' }]}>{entry.sub}</span>
  </span>
</div>

<style>
  .item {
    display: flex;
    gap: 0.45rem;
    padding: 0.2rem 0 0.2rem 0.5rem;
    border-left: 2px solid var(--c);
    line-height: 1.3;
  }
  .item.faded { opacity: 0.55; }
  .icon { display: flex; margin-top: 0.15rem; flex: none; }
  .text { display: flex; flex-direction: column; min-width: 0; }
  .title { overflow-wrap: anywhere; }
  .sub { font-size: 0.72rem; color: var(--muted); overflow-wrap: anywhere; }
</style>
