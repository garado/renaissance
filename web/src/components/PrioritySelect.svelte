<script lang="ts">
  import { PRIORITIES, type Priority } from '../lib/priority'

  let { value, label, empty = '-', inherited, onChange }: {
    value: Priority | null | 'inherit'
    label: string
    empty?: string
    inherited?: Priority | null
    onChange: (priority: Priority | null | 'inherit') => void
  } = $props()
</script>

<select value={value ?? ''} onchange={(e) => onChange(e.currentTarget.value === '' ? null : (e.currentTarget.value as Priority | 'inherit'))} aria-label={label}>
  <option value="">{empty}</option>
  {#each PRIORITIES as p (p)}<option value={p}>{p}</option>{/each}
  {#if inherited !== undefined}<option value="inherit">inherit ({inherited ?? '-'})</option>{/if}
</select>
