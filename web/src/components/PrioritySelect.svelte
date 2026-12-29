<script lang="ts">
  import { PRIORITIES, type Priority } from '../lib/priority'
  import Select from './Select.svelte'

  let { value, label, empty = '-', inherited, onChange }: {
    value: Priority | null | 'inherit'
    label: string
    empty?: string
    inherited?: Priority | null
    onChange: (priority: Priority | null | 'inherit') => void
  } = $props()

  const options = $derived([
    { value: '', label: empty },
    ...PRIORITIES.map((p) => ({ value: p, label: p })),
    ...(inherited !== undefined ? [{ value: 'inherit', label: `inherit (${inherited ?? '-'})` }] : []),
  ])
</script>

<Select
  compact
  {options}
  {label}
  value={value ?? ''}
  tone={value === 'high' ? 'strong' : 'muted'}
  onchange={(v) => onChange(v === '' ? null : (v as Priority | 'inherit'))}
/>
