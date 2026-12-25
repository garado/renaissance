<script lang="ts">
  import { PRIORITIES, type Priority } from '../lib/priority'

  /** A sheet cell's priority: — / high / med / low. */
  let { value, label, onChange }: {
    value: Priority | null
    label: string
    onChange: (priority: Priority | null) => void
  } = $props()
</script>

<select value={value ?? ''} onchange={(e) => onChange(e.currentTarget.value === '' ? null : (e.currentTarget.value as Priority))} aria-label={label}>
  <option value="">—</option>
  {#each PRIORITIES as p (p)}<option value={p}>{p}</option>{/each}
</select>
