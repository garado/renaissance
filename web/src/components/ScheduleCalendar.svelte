<script lang="ts">
  import { tick } from 'svelte'
  import { fade, fly } from 'svelte/transition'
  import { cubicOut } from 'svelte/easing'
  import { addDays, today } from '../lib/dates'
  import { isoWeekOf } from '../lib/fuzzy'
  import { mondayOf } from '../lib/habits'

  const now = today()
  const thisMonday = mondayOf(now)
  const DOW = ['M', 'T', 'W', 'T', 'F', 'S', 'S']
  const CHUNK = 26 // weeks added at an edge
  const EDGE_PX = 500

  let first = $state(addDays(thisMonday, -CHUNK * 7))
  let count = $state(CHUNK * 3)
  let scroller = $state<HTMLDivElement>()
  let rowHeight = 0

  const weeks = $derived(
    Array.from({ length: count }, (_, i) => {
      const start = addDays(first, i * 7)
      return { start, week: isoWeekOf(start).week, days: Array.from({ length: 7 }, (_, d) => addDays(start, d)) }
    }),
  )

  // the month in focus: thursday of the week a third of the way down
  let focus = $state(now.slice(0, 7))
  let dir = $state(1)
  let todayVisible = $state(true)

  const monthName = (ym: string) =>
    new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).toLowerCase()
  const shortMonth = (day: string) =>
    new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }).toLowerCase()

  function measure() {
    const el = scroller
    if (!el) return
    rowHeight = el.querySelector<HTMLElement>('.week')?.offsetHeight ?? 0
    if (!rowHeight) return
    const head = el.querySelector<HTMLElement>('.head')?.offsetHeight ?? 0
    const idx = Math.max(0, Math.min(count - 1, Math.floor((el.scrollTop + el.clientHeight / 3 - head) / rowHeight)))
    const next = addDays(weeks[idx].start, 3).slice(0, 7)
    if (next !== focus) {
      dir = next > focus ? 1 : -1
      focus = next
    }
    const todayIdx = Math.round((Date.parse(thisMonday) - Date.parse(first)) / (7 * 86_400_000))
    const top = head + todayIdx * rowHeight
    todayVisible = top + rowHeight > el.scrollTop + head && top < el.scrollTop + el.clientHeight
  }

  async function extend() {
    const el = scroller
    if (!el) return
    if (el.scrollTop < EDGE_PX) {
      const fromEnd = el.scrollHeight - el.scrollTop
      first = addDays(first, -CHUNK * 7)
      count += CHUNK
      await tick()
      el.scrollTop = el.scrollHeight - fromEnd
    } else if (el.scrollTop + el.clientHeight > el.scrollHeight - EDGE_PX) {
      count += CHUNK
    }
  }

  let frame = 0
  function onScroll() {
    if (frame) return
    frame = requestAnimationFrame(() => {
      frame = 0
      measure()
      void extend()
    })
  }

  function toToday(behavior: ScrollBehavior) {
    const el = scroller
    const row = el?.querySelector<HTMLElement>(`[data-week="${thisMonday}"]`)
    const head = el?.querySelector<HTMLElement>('.head')?.offsetHeight ?? 0
    if (el && row) el.scrollTo({ top: row.offsetTop - head - row.offsetHeight, behavior })
  }

  $effect(() => {
    if (!scroller) return
    void tick().then(() => {
      toToday('instant')
      measure()
    })
  })
</script>

<div class="nav">
  <span class="title">
    {#key focus}
      <h1 in:fly={{ y: dir * 14, duration: 260, easing: cubicOut }} out:fly={{ y: dir * -14, duration: 200, easing: cubicOut }}>{monthName(focus)}</h1>
    {/key}
  </span>
  {#if !todayVisible}
    <button class="today" transition:fade={{ duration: 150 }} onclick={() => toToday('smooth')}>today</button>
  {/if}
</div>

<div class="scroller" bind:this={scroller} onscroll={onScroll}>
  <div class="head" aria-hidden="true">
    <span class="wk"></span>
    {#each DOW as d, i (i)}<span class="dow">{d}</span>{/each}
  </div>
  {#each weeks as w (w.start)}
    <div class={['week', { snap: w.days.some((d) => d.endsWith('-01')) }]} data-week={w.start}>
      <span class="wk">W{String(w.week).padStart(2, '0')}</span>
      {#each w.days as d (d)}
        <div class={['day', { out: d.slice(0, 7) !== focus, now: d === now, past: d < now }]}>
          <span class="num">{#if d.endsWith('-01')}{shortMonth(d)} {/if}{Number(d.slice(8))}</span>
        </div>
      {/each}
    </div>
  {/each}
</div>

<style>
  .nav { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; margin-bottom: 0.25rem; }
  /* stack old and new titles in one cell while they cross */
  .title { display: grid; overflow: hidden; }
  .title h1 { grid-area: 1 / 1; font-size: 2rem; font-weight: 400; margin: 0; white-space: nowrap; }
  .today { color: var(--muted); }
  .today:hover { color: var(--fg); }

  .scroller {
    height: calc(100vh - 12rem);
    overflow-y: auto;
    overflow-anchor: none;
    border-top: 1px solid var(--border);
    /* settle on the week holding a month's 1st, just under the sticky day row */
    scroll-snap-type: y proximity;
    scroll-padding-top: var(--head-h);
    --head-h: 1.6rem;
  }
  .week.snap { scroll-snap-align: start; }
  .head, .week {
    display: grid;
    grid-template-columns: 3rem repeat(7, minmax(0, 1fr));
  }
  .head { position: sticky; top: 0; z-index: 1; height: var(--head-h); box-sizing: border-box; align-items: center; background: var(--bg); border-bottom: 1px solid var(--border); }
  .dow, .wk { font-size: 0.75rem; color: var(--muted); padding: 0.2rem 0.4rem; }
  .wk { font-variant-numeric: tabular-nums; }
  .week .wk { padding-top: 0.3rem; }
  .day {
    height: 6rem;
    padding: 0.3rem 0.4rem;
    border-left: 1px solid var(--border);
    border-bottom: 1px solid var(--border);
    min-width: 0;
    transition: background-color 0.3s ease;
  }
  .num { font-size: 0.85rem; font-variant-numeric: tabular-nums; transition: color 0.3s ease; }
  .day.past .num { color: var(--muted); }
  .day.out { background: var(--bg-sunken); }
  .day.out .num { color: var(--muted); }
  .day.now .num { background: var(--fg); color: var(--bg); padding: 0 0.3rem; }
</style>
