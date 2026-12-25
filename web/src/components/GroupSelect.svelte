<script lang="ts">
  import { groupsState } from '../lib/groups.svelte'

  /** A sheet cell's group: — or one of the campaign's front's groups. New groups are made in the edit window. */
  let { frontId, value, label, onChange }: {
    frontId: string
    value: string | null
    label: string
    onChange: (groupId: string | null) => void
  } = $props()

  const groups = $derived(groupsState.inFront(frontId))
</script>

{#if groups.length > 0}
  <select value={value ?? ''} onchange={(e) => onChange(e.currentTarget.value || null)} aria-label={label}>
    <option value="">—</option>
    {#each groups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
  </select>
{:else}
  <span class="muted">—</span>
{/if}
