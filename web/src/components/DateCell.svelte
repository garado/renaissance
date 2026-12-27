<script lang="ts">
  import FuzzyDateInput from './FuzzyDateInput.svelte'

  let { value, label, warnPast = false, onChange }: {
    value: string | null
    label: string
    warnPast?: boolean
    onChange: (date: string | null) => void
  } = $props()
</script>

<FuzzyDateInput {value} {label} {warnPast} {onChange} compact />
