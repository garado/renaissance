<script lang="ts">
  import type { Choice } from '../lib/choice.svelte'

  /** "label  a / b / c", the active option underlined. */
  let { label, choice }: { label: string; choice: Choice<any> } = $props()
</script>

<div class="choice" role="group" aria-label={label}>
  <span class="muted">{label}</span>
  {#each choice.options as option, i (option.id)}
    {#if i > 0}<span aria-hidden="true">/</span>{/if}
    <button
      class={{ active: choice.current === option.id }}
      aria-pressed={choice.current === option.id}
      onclick={() => choice.set(option.id)}
    >{option.label}</button>
  {/each}
</div>

<style>
  .choice {
    display: flex;
    align-items: baseline;
    gap: 0.4rem;
    white-space: nowrap;
  }
  .muted { margin-right: 0.2rem; }
</style>
