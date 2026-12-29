<script lang="ts">
  import FuzzyDateInput from './FuzzyDateInput.svelte'

  let { value, label, warnPast = false, empty = '-', onChange }: {
    value: string | null
    label: string
    empty?: string
    warnPast?: boolean
    onChange: (date: string | null) => void
  } = $props()
</script>

<FuzzyDateInput {value} {label} {warnPast} {onChange} {empty} compact />
