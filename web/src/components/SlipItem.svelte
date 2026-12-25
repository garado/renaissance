<script lang="ts">
  import ArrowCounterClockwiseIcon from 'phosphor-svelte/lib/ArrowCounterClockwiseIcon'
  import CheckCircleIcon from 'phosphor-svelte/lib/CheckCircleIcon'
  import CircleHalfIcon from 'phosphor-svelte/lib/CircleHalfIcon'
  import CircleIcon from 'phosphor-svelte/lib/CircleIcon'
  import FlagIcon from 'phosphor-svelte/lib/FlagIcon'
  import PlusIcon from 'phosphor-svelte/lib/PlusIcon'
  import XCircleIcon from 'phosphor-svelte/lib/XCircleIcon'
  import { clockTime } from '../lib/dates'
  import { slipstreamState, type SlipItem } from '../lib/slipstream.svelte'

  let { item }: { item: SlipItem } = $props()

  /** What to show for one timeline item: icon, title, small line under it, front. */
  const view = $derived.by(() => {
    if (item.kind === 'scheduled_task') {
      return { icon: 'scheduled', title: item.task.title, sub: 'scheduled', frontId: item.front_id }
    }
    if (item.kind === 'campaign_due') {
      return { icon: 'due', title: item.campaign.name, sub: 'campaign due', frontId: item.campaign.front_id }
    }
    const e = item.event
    const status = (e.data as { status?: [string, string] }).status?.[1]
    const time = clockTime(e.at)
    if (e.entity_type === 'campaign') {
      const sub = e.action === 'created' ? 'new campaign' : `campaign → ${status}`
      return { icon: e.action === 'created' ? 'created' : 'campaign', title: item.entity_name, sub: `${time} · ${sub}`, frontId: e.front_id }
    }
    if (e.action === 'created') return { icon: 'created', title: item.entity_name, sub: `${time} · added`, frontId: e.front_id }
    const verb = { started: 'started', done: 'finished', dropped: 'dropped', todo: 'reopened' }[status ?? ''] ?? 'changed'
    return { icon: status ?? 'changed', title: item.entity_name, sub: `${time} · ${verb}`, frontId: e.front_id }
  })

  const color = $derived(slipstreamState.front(view.frontId)?.color ?? 'var(--border-strong)')
</script>

<div class="item" style:--c={color}>
  <span class="icon" aria-hidden="true">
    {#if view.icon === 'done'}<CheckCircleIcon size="0.95rem" weight="fill" />
    {:else if view.icon === 'started'}<CircleHalfIcon size="0.95rem" weight="fill" />
    {:else if view.icon === 'dropped'}<XCircleIcon size="0.95rem" />
    {:else if view.icon === 'todo'}<ArrowCounterClockwiseIcon size="0.95rem" />
    {:else if view.icon === 'created'}<PlusIcon size="0.95rem" />
    {:else if view.icon === 'due' || view.icon === 'campaign'}<FlagIcon size="0.95rem" />
    {:else}<CircleIcon size="0.95rem" />{/if}
  </span>
  <span class="text">
    <span class="title">{view.title}</span>
    <span class="sub">{view.sub}</span>
  </span>
</div>

<style>
  /* The left edge is the front's colour. */
  .item {
    display: flex;
    gap: 0.45rem;
    padding: 0.2rem 0 0.2rem 0.5rem;
    border-left: 2px solid var(--c);
    line-height: 1.3;
  }
  .icon { display: flex; margin-top: 0.15rem; flex: none; }
  .text { display: flex; flex-direction: column; min-width: 0; }
  .title { overflow-wrap: anywhere; }
  .sub { font-size: 0.72rem; color: var(--muted); }
</style>
