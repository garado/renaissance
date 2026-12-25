<script lang="ts">
  import { tick } from 'svelte'
  import { addDays, formatDuration, localDateOf } from '../lib/dates'
  import { centreOn, loadAtEdges } from '../lib/edge-scroll'
  import { pastEntries, slipstreamState, type Entry } from '../lib/slipstream.svelte'
  import { tip } from '../lib/tooltip.svelte'

  /**
   * Slipstream by front: one row per front, one column per day, from the
   * oldest loaded day up to today. A filled square means work that day,
   * darker for more time. Scheduled and due items aren't shown here.
   */

  /** How much a work log without a duration, or a finished task, counts (minutes). */
  const UNTIMED_LOG = 30
  const FINISHED_ITEM = 15
  /** This many minutes in a day gives a fully dark square. */
  const FULL = 120

  type Cell = { past: Entry[]; weight: number }

  let scroller = $state<HTMLElement>()

  const days = $derived.by(() => {
    const out: string[] = []
    const { from, today } = slipstreamState // past only: ends at today
    if (!from || !today) return out
    for (let d = from; d <= today; d = addDays(d, 1)) out.push(d)
    return out
  })

  /** Cells keyed by "frontId|date" (frontId '' = no front, e.g. inbox tasks). */
  const cells = $derived.by(() => {
    const out = new Map<string, Cell>()
    const cell = (front: string | null, date: string) => {
      const key = `${front ?? ''}|${date}`
      if (!out.has(key)) out.set(key, { past: [], weight: 0 })
      return out.get(key)!
    }
    for (const [date, entries] of pastEntries(slipstreamState.items, localDateOf)) {
      for (const e of entries) {
        const c = cell(e.frontId, date)
        c.past.push(e)
        c.weight += e.icon === 'work' ? (e.minutes ?? UNTIMED_LOG) : FINISHED_ITEM
      }
    }
    return out
  })

  /** Fronts in their usual order, plus a "no front" row if anything needs it. */
  const rows = $derived.by(() => {
    const list = slipstreamState.fronts.map((f) => ({ id: f.id as string, name: f.name, color: f.color }))
    const orphan = [...cells.keys()].some((k) => k.startsWith('|'))
    if (orphan) list.push({ id: '', name: 'no front', color: 'var(--muted)' })
    return list
  })

  const EMPTY: Cell = { past: [], weight: 0 }
  const cellAt = (frontId: string, date: string): Cell => cells.get(`${frontId}|${date}`) ?? EMPTY

  const intensity = (weight: number) => Math.min(1, 0.3 + (0.7 * weight) / FULL)

  function tooltip(date: string, c: Cell): string | undefined {
    if (c.past.length === 0) return undefined
    const minutes = c.past.reduce((sum, e) => sum + (e.minutes ?? 0), 0)
    const head = `${dayName(date)}${minutes ? ` · ${formatDuration(minutes)} logged` : ''}`
    return [head, ...c.past.map((e) => `${e.title}: ${e.sub}`)].join('\n')
  }

  const dayName = (date: string) =>
    new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).toLowerCase()

  function monthLabel(date: string): string | null {
    if (!date.endsWith('-01') && date !== slipstreamState.from) return null
    return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })
  }

  /** A vertical mouse wheel scrolls the grid sideways. */
  $effect(() => {
    const el = scroller
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })

  // Open centred on today (once the days are there).
  let centred = false
  $effect(() => {
    if (!slipstreamState.loaded || centred) return
    centred = true
    void tick().then(() => centreOn(scroller, scroller?.querySelector<HTMLElement>('[data-today]'), 'x'))
  })
</script>

<div class="scroller" bind:this={scroller} onscroll={() => scroller && loadAtEdges(scroller, 'x', { future: false })}>
  <div class="grid" style:--days={days.length}>
    <!-- header: month names, then day numbers -->
    <div class="corner"></div>
    {#each days as date (date)}
      <div class="month label">{#if monthLabel(date)}<span>{monthLabel(date)}</span>{/if}</div>
    {/each}

    <div class="corner"></div>
    {#each days as date (date)}
      <div
        class={['daynum', { today: date === slipstreamState.today, weekend: [0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay()) }]}
        data-today={date === slipstreamState.today ? '' : undefined}
      >{Number(date.slice(8))}</div>
    {/each}

    {#each rows as front (front.id)}
      <div class="front">
        <span class="swatch" style:--c={front.color}></span>
        <span class="name">{front.name}</span>
      </div>
      {#each days as date (date)}
        <div class={['cell', { today: date === slipstreamState.today }]} {@attach tip(tooltip(date, cellAt(front.id, date)))}>
          {#if cellAt(front.id, date).past.length > 0}
            <span class="square done" style:--c={front.color} style:opacity={intensity(cellAt(front.id, date).weight)}></span>
          {/if}
        </div>
      {/each}
    {/each}
  </div>
</div>

<p class="legend muted">
  <span class="square done key"></span> worked on (darker = more time)
</p>

<style>
  .scroller {
    overflow-x: auto;
    padding-bottom: 0.75rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }

  .grid {
    --cell: 1.45rem;
    position: relative; /* offsetLeft of today is measured from here */
    display: grid;
    grid-template-columns: 9rem repeat(var(--days), var(--cell));
    width: max-content;
  }

  /* The front names stay put while the days scroll. */
  .corner, .front {
    position: sticky;
    left: 0;
    z-index: 2;
    background: var(--bg);
  }
  .front {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    padding-right: 0.75rem;
    height: 2rem;
    white-space: nowrap;
    overflow: hidden;
  }
  .front .name { overflow: hidden; text-overflow: ellipsis; }
  .swatch {
    flex: none;
    width: 0.7rem;
    height: 0.7rem;
    background: var(--c);
  }

  /* Month names run across the following days instead of widening their column. */
  .month { position: relative; height: 1.4em; }
  .month span {
    position: absolute;
    left: 0.15rem;
    white-space: nowrap;
    z-index: 1;
    background: var(--bg);
    padding-right: 0.5rem;
  }

  .daynum {
    text-align: center;
    font-size: 0.72rem;
    color: var(--muted);
    padding-bottom: 0.3rem;
    border-bottom: 1px solid var(--border);
  }
  .daynum.weekend { color: var(--fg); opacity: 0.5; }
  .daynum.today { color: var(--fg); opacity: 1; text-decoration: underline; text-underline-offset: 0.2em; }

  .cell {
    height: 2rem;
    display: flex;
    align-items: center;
    justify-content: center;
    border-bottom: 1px solid var(--border);
  }
  /* The now line: the right edge of today. */
  .cell.today { box-shadow: inset -1px 0 0 var(--fg); }

  .square {
    display: inline-block;
    width: 0.95rem;
    height: 0.95rem;
  }
  .square.done { background: var(--c); }

  .legend {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    font-size: 0.8rem;
    margin: 0.5rem 0 0;
  }
  .key { --c: var(--muted); width: 0.7rem; height: 0.7rem; }
</style>
