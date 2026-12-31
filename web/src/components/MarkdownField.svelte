<script lang="ts">
  import { untrack } from 'svelte'
  import { autogrow } from '../lib/autogrow'
  import Markdown from './Markdown.svelte'

  // a textarea that shows rendered markdown until it's clicked or tabbed into
  let {
    value = $bindable(),
    placeholder = '',
    rows = 1,
    disabled = false,
    label,
  }: { value: string; placeholder?: string; rows?: number; disabled?: boolean; label?: string } = $props()

  let editing = $state(false)
  const rendered = $derived(!editing && value.trim() !== '')

  function edit(e: MouseEvent) {
    // links open; anything else starts editing
    if (disabled || (e.target as HTMLElement).closest('a')) return
    e.preventDefault()
    editing = true
  }

  // only on mount: clicking into an open textarea must keep its caret
  function focus(el: HTMLTextAreaElement) {
    if (!untrack(() => editing)) return
    el.focus()
    el.setSelectionRange(el.value.length, el.value.length)
  }
</script>

{#if rendered}
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <div
    class={['rendered', { disabled }]}
    role="textbox"
    aria-readonly={disabled}
    aria-label={label}
    tabindex={disabled ? -1 : 0}
    onmousedown={edit}
    onfocus={() => !disabled && (editing = true)}
  >
    <Markdown text={value} />
  </div>
{:else}
  <textarea
    bind:value
    {rows}
    {placeholder}
    {disabled}
    aria-label={label}
    onblur={() => (editing = false)}
    onfocus={() => (editing = true)}
    {@attach autogrow}
    {@attach focus}
  ></textarea>
{/if}

<style>
  .rendered {
    line-height: 1.45;
    cursor: text;
    min-height: 1.45em;
  }
  .rendered.disabled { cursor: default; }
</style>
