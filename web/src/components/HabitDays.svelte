<script lang="ts">
  import { lastDays, toggleDay, weekday, type Habit } from '../lib/habits'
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

  async function toggle(day: string) {
    if (busy) return
    busy = true
    try {
      onChange(await toggleDay(habit, day))
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Could not save.')
    } finally {
      busy = false
    }
  }
</script>

<span class="days">
  {#each days as d (d)}
    <button
      type="button"
      class={['day', { on: habit.checks.includes(d), today: d === now }]}
      onclick={() => toggle(d)}
      aria-label="{weekday(d)}: {habit.checks.includes(d) ? 'done' : 'not done'}"
      aria-pressed={habit.checks.includes(d)}
      {@attach tip(weekday(d))}
    ></button>
  {/each}
</span>

<style>
  .days { display: inline-flex; gap: 0.3rem; align-items: center; }
  .day {
    width: 0.7rem;
    height: 0.7rem;
    border-radius: 50%;
    border: 1.5px solid var(--muted);
    padding: 0;
  }
  .day.today { border-color: var(--fg); }
  .day.on { background: var(--fg); border-color: var(--fg); }
  .day:hover { border-color: var(--fg); }
</style>
