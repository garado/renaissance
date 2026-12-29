<script lang="ts">
  import { groupsState } from '../lib/groups.svelte'
  import Select from './Select.svelte'

  let { frontId, value, label, onChange }: {
    frontId: string
    value: string | null
    label: string
    onChange: (groupId: string | null) => void
  } = $props()

  const groups = $derived(groupsState.inFront(frontId))
  const options = $derived([{ value: '', label: '-' }, ...groups.map((g) => ({ value: g.id, label: g.name }))])
</script>

{#if groups.length > 0}
  <Select compact {options} {label} value={value ?? ''} tone={value ? undefined : 'muted'} onchange={(v) => onChange(v || null)} />
{:else}
  <span class="muted">-</span>
{/if}
