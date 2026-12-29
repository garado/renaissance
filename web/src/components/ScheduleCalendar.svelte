<script lang="ts">
  import { cubicOut } from 'svelte/easing'
  import { calendar, calendarZoom } from '../lib/calendar.svelte'
  import CalendarMonths from './CalendarMonths.svelte'
  import CalendarYears from './CalendarYears.svelte'
  import CalendarDay from './CalendarDay.svelte'

  const YEAR_SCALE = 1.06
  const MONTH_SCALE = 0.94
  const DAY_SCALE = 0.9

  function guessOrigin(): string {
    const m = Number(calendar.focus.slice(5, 7)) - 1
    const cols = matchMedia('(max-width: 60rem)').matches ? 4 : 6
    const x = ((m % cols) + 0.5) / cols
    const y = 0.18 + Math.floor(m / cols) * 0.22
    return `${x * 100}% ${y * 100}%`
  }

  let origin = $state('50% 30%')
  let current = $state(calendarZoom.current)

  $effect.pre(() => {
    const next = calendarZoom.current
    if (next === current) return
    origin = next === 'month' && calendar.origin ? calendar.origin : guessOrigin()
    calendar.origin = null
    current = next
  })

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
    <div class="zoom" style:transform-origin={origin} transition:zoom={{ scale: current === 'year' ? YEAR_SCALE : current === 'day' ? DAY_SCALE : MONTH_SCALE }}>
      {#if current === 'year'}
        <CalendarYears />
      {:else if current === 'day'}
        <CalendarDay />
      {:else}
        <CalendarMonths />
      {/if}
    </div>
  {/key}
</div>

<style>
  .frame { display: grid; overflow: hidden; }
  .zoom { grid-area: 1 / 1; min-width: 0; }
</style>
