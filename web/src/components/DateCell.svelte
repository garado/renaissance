<script lang="ts">
  import { isPast, shortDate } from '../lib/dates'

  /**
   * A date in a sheet cell: shows "28 dec" (or —); click opens the browser's
   * date picker, × clears it. onChange gets YYYY-MM-DD or null.
   */
  let { value, label, warnPast = false, onChange }: {
    value: string | null
    label: string
    /** Shows past dates in red (for due dates of unfinished things). */
    warnPast?: boolean
    onChange: (date: string | null) => void
  } = $props()

  let input: HTMLInputElement

  function open() {
    try {
      input.showPicker()
    } catch {
      input.focus() // older browsers: typing in the field still works
    }
  }
</script>

<span class="date">
  <button class={['shown', { past: warnPast && value !== null && isPast(value), empty: !value }]} onclick={open} aria-label="{label}: {value ?? 'none'}">
    {value ? shortDate(value) : '—'}
  </button>
  {#if value}
    <button class="clear" onclick={() => onChange(null)} aria-label="clear {label}">×</button>
  {/if}
  <input
    bind:this={input}
    type="date"
    value={value ?? ''}
    tabindex="-1"
    aria-hidden="true"
    onchange={(e) => onChange(e.currentTarget.value || null)}
  />
</span>

<style>
  .date {
    position: relative;
    display: inline-flex;
    align-items: baseline;
    gap: 0.3rem;
    white-space: nowrap;
  }
  .empty { color: var(--muted); }
  .past { color: var(--danger); }
  .clear { color: var(--muted); visibility: hidden; }
  .date:hover .clear, .clear:focus-visible { visibility: visible; }
  /* Invisible; only there so the picker opens under the cell. */
  input {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 1px;
    opacity: 0;
    pointer-events: none;
  }
</style>
