<script lang="ts" module>
  export interface SelectOption {
    value: string
    label: string
    group?: string
  }
</script>

<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'

  let { options, value = $bindable(), label, onchange }: {
    options: SelectOption[]
    value: string
    label: string
    onchange?: (value: string) => void
  } = $props()

  const listId = `select-${Math.random().toString(36).slice(2, 8)}`
  let open = $state(false)
  let highlighted = $state(0)
  let list = $state<HTMLElement>()

  const selected = $derived(options.find((o) => o.value === value))

  function show() {
    open = true
    highlighted = Math.max(0, options.findIndex((o) => o.value === value))
  }

  function pick(o: SelectOption) {
    open = false
    if (o.value === value) return
    value = o.value
    onchange?.(o.value)
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      const step = e.key === 'ArrowDown' ? 1 : -1
      highlighted = (highlighted + step + options.length) % options.length
      list?.querySelector(`[data-i="${highlighted}"]`)?.scrollIntoView({ block: 'nearest' })
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault()
      pick(options[highlighted])
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      open = false
    }
  }
</script>

<div class="select">
  <button
    type="button"
    class="shown"
    role="combobox"
    aria-label={label}
    aria-expanded={open}
    aria-controls={listId}
    onclick={() => (open ? (open = false) : show())}
    onkeydown={onKeydown}
    onblur={() => (open = false)}
  >
    <span class="text">{selected?.label ?? ''}</span>
    <CaretDownIcon size="0.8rem" />
  </button>
  {#if open}
    <ul id={listId} role="listbox" bind:this={list}>
      {#each options as o, i (o.value)}
        {#if o.group && o.group !== options[i - 1]?.group}
          <li class="group" role="presentation">{o.group}</li>
        {/if}
        <li
          role="option"
          data-i={i}
          aria-selected={o.value === value}
          class={{ highlighted: i === highlighted, chosen: o.value === value, grouped: !!o.group }}
          onmousedown={(e) => {
            e.preventDefault()
            pick(o)
          }}
          onmousemove={() => (highlighted = i)}
        >{o.label}</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .select { position: relative; flex: 1; min-width: 0; }
  .shown {
    width: 100%;
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.5rem;
    padding: 0.2rem 0;
    border-bottom: 1px solid var(--fg);
    text-align: left;
  }
  .shown:hover { color: var(--fg); }
  .text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  ul {
    position: absolute;
    z-index: 10;
    top: calc(100% + 0.25rem);
    left: 0;
    right: 0;
    max-height: 16rem;
    overflow-y: auto;
    margin: 0;
    padding: 0;
    list-style: none;
    background: var(--bg);
    border: 1px solid var(--fg);
  }
  li {
    padding: 0.3rem 0.6rem;
    cursor: pointer;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  li.grouped { padding-left: 1.2rem; }
  li.group { color: var(--muted); font-size: 0.75rem; cursor: default; padding-top: 0.5rem; }
  .chosen { text-decoration: underline; text-underline-offset: 0.2em; }
  li.highlighted { background: var(--fg); color: var(--bg); }
</style>
