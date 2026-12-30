<script lang="ts">
  import CaretLeftIcon from 'phosphor-svelte/lib/CaretLeftIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import { addDays, today } from '../lib/dates'

  let { value, anchor, min, max, onPick, onClose }: {
    value: string | null
    anchor: HTMLElement
    min?: string
    max?: string
    onPick: (day: string) => void
    onClose: () => void
  } = $props()

  const now = today()
  // svelte-ignore state_referenced_locally
  let cursor = $state(value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : now)
  let box = $state<HTMLElement>()
  let place = $state({ top: 0, left: 0 })

  const month = $derived(cursor.slice(0, 7))
  const title = $derived(new Date(`${month}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).toLowerCase())
  const days = $derived.by(() => {
    const first = `${month}-01`
    const start = addDays(first, -new Date(`${first}T00:00:00Z`).getUTCDay())
    return Array.from({ length: 42 }, (_, i) => addDays(start, i))
  })
  const allowed = (d: string) => (!min || d >= min) && (!max || d <= max)

  const shiftMonth = (n: number) => {
    const [y, m, d] = cursor.split('-').map(Number)
    const last = new Date(Date.UTC(y, m + n, 0)).getUTCDate()
    cursor = new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10)
  }

  $effect(() => {
    const r = anchor.getBoundingClientRect()
    const h = box?.offsetHeight ?? 300
    const w = box?.offsetWidth ?? 260
    const top = window.innerHeight - r.bottom < h + 8 ? Math.max(8, r.top - 4 - h) : r.bottom + 4
    place = { top, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) }
    box?.focus()
  })

  $effect(() => {
    const away = (e: PointerEvent) => {
      if (!box?.contains(e.target as Node) && !anchor.contains(e.target as Node)) onClose()
    }
    window.addEventListener('pointerdown', away, true)
    const scrolled = (e: Event) => { if (!box?.contains(e.target as Node)) onClose() }
    window.addEventListener('resize', onClose)
    window.addEventListener('scroll', scrolled, true)
    return () => {
      window.removeEventListener('pointerdown', away, true)
      window.removeEventListener('resize', onClose)
      window.removeEventListener('scroll', scrolled, true)
    }
  })

  function pick(d: string) {
    if (allowed(d)) onPick(d)
  }

  function onKeydown(e: KeyboardEvent) {
    const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, h: -1, l: 1, k: -7, j: 7 }
    if (e.key in moves) cursor = addDays(cursor, moves[e.key])
    else if (e.key === 'PageUp') shiftMonth(-1)
    else if (e.key === 'PageDown') shiftMonth(1)
    else if (e.key === 't') cursor = now
    else if (e.key === 'Enter' || e.key === ' ') pick(cursor)
    else if (e.key === 'Escape') onClose()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="picker"
  role="dialog"
  aria-label="pick a day"
  tabindex="0"
  bind:this={box}
  style:top="{place.top}px"
  style:left="{place.left}px"
  onkeydown={onKeydown}
>
  <div class="head">
    <button type="button" onclick={() => shiftMonth(-1)} aria-label="previous month"><CaretLeftIcon size="0.8rem" /></button>
    <span>{title}</span>
    <button type="button" onclick={() => shiftMonth(1)} aria-label="next month"><CaretRightIcon size="0.8rem" /></button>
  </div>
  <div class="grid">
    {#each ['s', 'm', 't', 'w', 't', 'f', 's'] as d, i (i)}<span class="dow">{d}</span>{/each}
    {#each days as d (d)}
      <button
        type="button"
        tabindex="-1"
        class={{ out: d.slice(0, 7) !== month, now: d === now, chosen: d === value, cursor: d === cursor }}
        disabled={!allowed(d)}
        onclick={() => pick(d)}
        onmousemove={() => (cursor = d)}
      >{Number(d.slice(8))}</button>
    {/each}
  </div>
  <div class="foot">
    <button type="button" disabled={!allowed(now)} onclick={() => pick(now)}>today</button>
  </div>
</div>

<style>
  .picker {
    position: fixed;
    z-index: 100;
    background: var(--bg);
    border: 1px solid var(--fg);
    padding: 0.5rem;
    font-size: 0.85rem;
    font-weight: 400;
    line-height: 1.2;
    outline: none;
  }
  .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.4rem; }
  .head button { display: inline-flex; padding: 0.2rem; color: var(--muted); }
  .head button:hover { color: var(--fg); }
  .grid { display: grid; grid-template-columns: repeat(7, 2rem); }
  .dow { text-align: center; color: var(--muted); font-size: 0.7rem; padding-bottom: 0.2rem; }
  .grid button { height: 1.8rem; text-align: center; font-variant-numeric: tabular-nums; }
  .grid button.out { color: var(--muted); }
  .grid button.now { font-weight: 700; }
  .grid button.chosen { text-decoration: underline; text-underline-offset: 0.2em; }
  .grid button.cursor { background: var(--fg); color: var(--bg); }
  .grid button:disabled { opacity: 0.3; cursor: default; }
  .foot { display: flex; justify-content: flex-end; margin-top: 0.3rem; }
  .foot button { color: var(--muted); }
  .foot button:hover { color: var(--fg); }
</style>
