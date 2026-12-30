<script lang="ts">
  import CalendarBlankIcon from 'phosphor-svelte/lib/CalendarBlankIcon'
  import { isPast, shortDate, today } from '../lib/dates'
  import { fuzzyLabel, parseFuzzy, period } from '../lib/fuzzy'
  import { tip } from '../lib/tooltip.svelte'
  import DayPicker from './DayPicker.svelte'

  let { value, label, onChange, warnPast = false, compact = false, empty = '-' }: {
    value: string | null
    label: string
    empty?: string
    onChange: (value: string | null) => void
    warnPast?: boolean
    compact?: boolean
  } = $props()

  const now = today()
  let focused = $state(false)
  let text = $state('')
  let invalid = $state(false)
  let picking = $state(false)
  let root = $state<HTMLElement>()

  // a label that parses back to the same value
  function editable(v: string | null): string {
    if (!v) return ''
    if (period(v)?.precision !== 'day') return fuzzyLabel(v, now)
    const d = new Date(`${v}T00:00:00Z`)
    return d.toLocaleDateString('en-GB', {
      day: 'numeric', month: 'short', year: v.slice(0, 4) === now.slice(0, 4) ? undefined : 'numeric', timeZone: 'UTC',
    }).toLowerCase()
  }

  $effect(() => {
    if (!focused && !invalid) text = value ? shortDate(value, now) : ''
  })

  function commit() {
    const parsed = parseFuzzy(text, now)
    if (parsed === undefined) {
      invalid = true
      return false
    }
    invalid = false
    if (parsed !== value) onChange(parsed)
    return true
  }

</script>

<span class={['fuzzy', { compact, picking }]} bind:this={root}>
  <input
    class={{ invalid, past: !focused && warnPast && value !== null && isPast(value, now) }}
    bind:value={text}
    placeholder={empty}
    aria-label={label}
    onfocus={() => {
      focused = true
      if (!invalid) text = editable(value)
    }}
    onblur={() => {
      commit()
      focused = false
    }}
    onkeydown={(e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        if (commit()) e.currentTarget.blur()
      } else if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        text = editable(value)
        invalid = false
        e.currentTarget.blur()
      }
    }}
    {@attach tip(invalid ? 'try 15 apr, april 2027, q2, week 4 or 2027' : undefined)}
  />
  <button type="button" class="cal" onclick={() => (picking = !picking)} aria-label="pick a day for {label}"><CalendarBlankIcon size="0.9rem" /></button>
  {#if value && !compact}
    <button type="button" class="clear muted" onclick={() => { invalid = false; onChange(null) }}>clear</button>
  {/if}
  {#if picking && root}
    <DayPicker
      value={period(value ?? '')?.precision === 'day' ? value : null}
      anchor={root}
      onPick={(d) => { picking = false; invalid = false; if (d !== value) onChange(d) }}
      onClose={() => (picking = false)}
    />
  {/if}
</span>

<style>
  .fuzzy {
    position: relative;
    display: inline-flex;
    align-items: baseline;
    gap: 0.5rem;
    min-width: 0;
  }
  input {
    width: 14rem;
    max-width: 100%;
    padding: 0.2rem 0;
    border-bottom: 1px solid var(--fg);
  }
  .compact input { width: 6.5rem; padding: 0; border-bottom-color: transparent; font-size: 0.9rem; }
  .compact input:focus { border-bottom-color: var(--fg); }
  input.invalid { border-bottom-color: var(--danger) !important; }
  input.past { color: var(--danger); }
  .cal { display: inline-flex; align-self: center; color: var(--muted); }
  .cal:hover { color: var(--fg); }
  .compact .cal { visibility: hidden; }
  .compact:hover .cal, .compact:focus-within .cal, .compact.picking .cal { visibility: visible; }
</style>
