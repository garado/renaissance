<script lang="ts">
  import DayPicker from './DayPicker.svelte'

  let { value = $bindable(), label, min, max, disabled = false, onchange }: {
    value: string
    label: string
    min?: string
    max?: string
    disabled?: boolean
    onchange?: () => void
  } = $props()

  let open = $state(false)
  let button = $state<HTMLElement>()

  const text = $derived(
    value ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).toLowerCase() : '-',
  )
</script>

<button type="button" class="date" bind:this={button} aria-label={label} {disabled} onclick={() => (open = !open)}>{text}</button>
{#if open && button}
  <DayPicker
    {value}
    anchor={button}
    {min}
    {max}
    onPick={(d) => {
      open = false
      if (d === value) return
      value = d
      onchange?.()
    }}
    onClose={() => (open = false)}
  />
{/if}

<style>
  .date {
    padding: 0.2rem 0;
    border-bottom: 1px solid var(--fg);
    text-align: left;
    min-width: 7rem;
  }
  .date:disabled { cursor: default; border-bottom-color: transparent; }
</style>
