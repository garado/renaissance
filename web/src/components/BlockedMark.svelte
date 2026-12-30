<script lang="ts">
  import ProhibitIcon from 'phosphor-svelte/lib/ProhibitIcon'
  import type { Campaign, Task } from '../lib/api'
  import { blockersTip } from '../lib/links'
  import { store } from '../lib/store.svelte'
  import { tip } from '../lib/tooltip.svelte'

  let { item, id, size = '0.8em' }: { item?: Task | Campaign | null; id?: string | null; size?: string } = $props()

  const target = $derived.by(() => {
    const key = item?.id ?? id
    return (key ? store.task(key) ?? store.campaign(key) : undefined) ?? item ?? undefined
  })
  const text = $derived(target ? blockersTip(target) : null)
</script>

{#if text}
  <span class="blocked" aria-label="blocked" {@attach tip(text)}><ProhibitIcon {size} /></span>
{/if}

<style>
  .blocked { display: inline-flex; vertical-align: -0.05em; margin-left: 0.35rem; color: var(--danger); }
</style>
