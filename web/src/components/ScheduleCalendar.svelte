<script lang="ts">
  import { cubicOut } from 'svelte/easing'
  import { calendar, calendarZoom } from '../lib/calendar.svelte'
  import CalendarMonths from './CalendarMonths.svelte'
  import CalendarYears from './CalendarYears.svelte'

  // the year view sits "above" the month view: it is big when the month view is shown, and the month view is small when the year view is
  const YEAR_SCALE = 1.06
  const MONTH_SCALE = 0.94

  // where the focused month sits in the year view, roughly: its column, and its half-year row near the top
  function guessOrigin(): string {
    const m = Number(calendar.focus.slice(5, 7)) - 1
    const cols = matchMedia('(max-width: 60rem)').matches ? 4 : 6
    const x = ((m % cols) + 0.5) / cols
    const y = 0.18 + Math.floor(m / cols) * 0.22
    return `${x * 100}% ${y * 100}%`
  }

  let origin = $state('50% 30%')
  let current = $state(calendarZoom.current)

  // pick the origin before the views swap so both sides of the swap use it
  $effect.pre(() => {
    const next = calendarZoom.current
    if (next === current) return
    origin = next === 'month' && calendar.origin ? calendar.origin : guessOrigin()
    calendar.origin = null
    current = next
  })

  // scales from `scale` to 1 on the way in, and from 1 to `scale` on the way out, fading with it
  function zoom(_node: Element, { scale }: { scale: number }) {
    return {
      duration: 220,
      easing: cubicOut,
      css: (t: number) => `transform: scale(${scale + (1 - scale) * t}); opacity: ${t};`,
    }
  }
</script>

<div class="frame" data-zoom-frame>
  {#key current}
    <div class="zoom" style:transform-origin={origin} transition:zoom={{ scale: current === 'year' ? YEAR_SCALE : MONTH_SCALE }}>
      {#if current === 'year'}
        <CalendarYears />
      {:else}
        <CalendarMonths />
      {/if}
    </div>
  {/key}
</div>

<style>
  /* old and new views share one cell while they cross */
  .frame { display: grid; overflow: hidden; }
  .zoom { grid-area: 1 / 1; min-width: 0; }
</style>
