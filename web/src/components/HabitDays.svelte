<script lang="ts">
  import { cycleDay, dayState, lastDays, weekday, type Habit } from '../lib/habits'
  import { today } from '../lib/dates'
  import { tip } from '../lib/tooltip.svelte'

  let { habit, onChange, onError }: {
    habit: Habit
    onChange: (h: Habit) => void
    onError: (message: string) => void
  } = $props()

  const now = today()
  const days = lastDays(now)
  let busy = $state(false)

  async function cycle(day: string) {
    if (busy) return
    busy = true
    try {
      onChange(await cycleDay(habit, day))
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save.')
    } finally {
      busy = false
    }
  }

  const label = (d: string) => {
    const s = dayState(habit, d)
    return s === 'empty' ? 'not done' : s
  }
</script>

<span class="days">
  {#each days as d (d)}
    <button
      type="button"
      class={['day', dayState(habit, d), { today: d === now }]}
      onclick={() => cycle(d)}
      aria-label="{weekday(d)}: {label(d)}"
      {@attach tip(`${weekday(d)}: ${label(d)}`)}
    ></button>
  {/each}
</span>

<style>
  .days { display: inline-flex; gap: 0.3rem; align-items: center; }
  .day {
    width: 0.9rem;
    height: 0.9rem;
    border-radius: 0;
    border: 1.5px solid var(--muted);
    padding: 0;
  }
  .day.today { border-color: var(--fg); }
  .day.done { background: var(--fg); border-color: var(--fg); }
  .day.skipped {
    background: linear-gradient(to top right, transparent calc(50% - 0.75px), var(--muted) calc(50% - 0.75px), var(--muted) calc(50% + 0.75px), transparent calc(50% + 0.75px));
  }
  .day:hover { border-color: var(--fg); }
</style>
