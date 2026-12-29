<script lang="ts" module>
  export interface SelectOption {
    value: string
    label: string
    group?: string
  }
</script>

<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'

  let { options, value = $bindable(), label, onchange, compact = false, tone }: {
    options: SelectOption[]
    value: string
    label: string
    onchange?: (value: string) => void
    compact?: boolean
    tone?: 'muted' | 'strong' | 'danger'
  } = $props()

  const listId = `select-${Math.random().toString(36).slice(2, 8)}`
  let open = $state(false)
  let highlighted = $state(0)
  let list = $state<HTMLElement>()
  let button = $state<HTMLElement>()
  // fixed to the window so scrolling boxes (sheets) don't clip it
  let place = $state({ top: 0, left: 0, width: 0 })

  const selected = $derived(options.find((o) => o.value === value))

  function show() {
    if (button) {
      const r = button.getBoundingClientRect()
      const below = window.innerHeight - r.bottom
      place = { top: below < 200 ? Math.max(8, r.top - 4 - Math.min(256, options.length * 30)) : r.bottom + 4, left: r.left, width: r.width }
    }
    open = true
    highlighted = Math.max(0, options.findIndex((o) => o.value === value))
  }

  $effect(() => {
    if (!open) return
    const close = () => (open = false)
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  })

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

<div class={['select', { compact }]}>
  <button
    type="button"
    class={['shown', tone]}
    role="combobox"
    aria-label={label}
    aria-expanded={open}
    aria-controls={listId}
    bind:this={button}
    onclick={() => (open ? (open = false) : show())}
    onkeydown={onKeydown}
    onblur={() => (open = false)}
  >
    <span class="text">{selected?.label ?? ''}</span>
    {#if !compact}<CaretDownIcon size="0.8rem" />{/if}
  </button>
  {#if open}
    <ul
      id={listId}
      role="listbox"
      bind:this={list}
      style:top="{place.top}px"
      style:left="{place.left}px"
      style:min-width="{place.width}px"
    >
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
  .select.compact { flex: none; display: inline-block; }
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
  .compact .shown { padding: 0; border-bottom: 0; font-size: inherit; }
  .compact .shown:hover, .compact .shown:focus-visible { text-decoration: underline; text-underline-offset: 0.25em; }
  .shown:hover { color: var(--fg); }
  .shown.muted { color: var(--muted); }
  .shown.strong { font-weight: 700; }
  .shown.danger { color: var(--danger); }
  .text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  ul {
    position: fixed;
    z-index: 100;
    max-height: 16rem;
    max-width: min(24rem, calc(100vw - 1rem));
    overflow-y: auto;
    margin: 0;
    padding: 0;
    list-style: none;
    background: var(--bg);
    border: 1px solid var(--fg);
    font-size: 0.9rem;
    font-weight: 400;
  }
  li {
    padding: 0.3rem 0.6rem;
    cursor: pointer;
    line-height: 1.3;
    overflow-wrap: anywhere;
    white-space: nowrap;
  }
  li.grouped { padding-left: 1.2rem; }
  li.group { color: var(--muted); font-size: 0.75rem; cursor: default; padding-top: 0.5rem; }
  .chosen { text-decoration: underline; text-underline-offset: 0.2em; }
  li.highlighted { background: var(--fg); color: var(--bg); }
</style>
