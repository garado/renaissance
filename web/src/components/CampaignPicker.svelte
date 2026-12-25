<script lang="ts">
  import type { Campaign, Front } from '../lib/api'

  /**
   * Type-to-filter campaign picker. Matches campaign or front names; ↑/↓ and
   * Enter (or click) pick, Escape closes. `value` is the chosen campaign id.
   */
  let {
    campaigns, fronts, value = $bindable(''), placeholder = 'type to search campaigns',
  }: { campaigns: Campaign[]; fronts: Front[]; value?: string; placeholder?: string } = $props()

  const listId = `campaign-picker-${Math.random().toString(36).slice(2, 8)}`
  let query = $state('')
  let open = $state(false)
  let highlighted = $state(0)
  let input: HTMLInputElement
  let list = $state<HTMLElement>()

  const frontName = (id: string) => fronts.find((f) => f.id === id)?.name ?? ''
  const selected = $derived(campaigns.find((c) => c.id === value))

  const matches = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return campaigns.filter((c) => {
      const text = `${c.name} ${frontName(c.front_id)}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
  })

  // Show the chosen campaign's name while the list is closed.
  $effect(() => {
    if (!open) query = selected?.name ?? ''
  })

  function show() {
    if (open) return
    open = true
    query = ''
    highlighted = Math.max(0, matches.findIndex((c) => c.id === value))
  }

  function pick(c: Campaign) {
    value = c.id
    open = false
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      const step = e.key === 'ArrowDown' ? 1 : -1
      highlighted = (highlighted + step + matches.length) % Math.max(matches.length, 1)
      list?.children[highlighted]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter' && open) {
      e.preventDefault() // don't submit the form
      const c = matches[highlighted]
      if (c) pick(c)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation() // close the list, not the window
      open = false
    }
  }
</script>

<div class="picker">
  <input
    bind:this={input}
    bind:value={query}
    {placeholder}
    role="combobox"
    aria-expanded={open}
    aria-controls={listId}
    aria-autocomplete="list"
    autocomplete="off"
    onfocus={show}
    onclick={show}
    oninput={() => {
      open = true
      highlighted = 0
    }}
    onkeydown={onKeydown}
    onblur={() => (open = false)}
  />
  {#if open}
    <ul id={listId} role="listbox" bind:this={list}>
      {#each matches as c, i (c.id)}
        <!-- mousedown, not click: it fires before the input's blur closes the list -->
        <li
          role="option"
          aria-selected={c.id === value}
          class={{ highlighted: i === highlighted, chosen: c.id === value }}
          onmousedown={(e) => {
            e.preventDefault()
            pick(c)
          }}
          onmousemove={() => (highlighted = i)}
        >
          <span class="name">{c.name}</span>
          <span class="front">{frontName(c.front_id)}</span>
        </li>
      {:else}
        <li class="empty">no matching campaign</li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .picker {
    position: relative;
    flex: 1;
    min-width: 0;
  }
  input {
    width: 100%;
    border-bottom: 1px solid var(--fg);
    padding: 0.2rem 0;
  }

  ul {
    position: absolute;
    z-index: 10;
    top: calc(100% + 0.25rem);
    left: 0;
    right: 0;
    max-height: 14rem;
    overflow-y: auto;
    margin: 0;
    padding: 0;
    list-style: none;
    background: var(--bg);
    border: 1px solid var(--fg);
  }
  li {
    display: flex;
    justify-content: space-between;
    gap: 1rem;
    padding: 0.3rem 0.6rem;
    cursor: pointer;
    line-height: 1.3;
  }
  .name { overflow-wrap: anywhere; }
  .front { color: var(--muted); font-size: 0.8rem; white-space: nowrap; }
  .chosen .name { text-decoration: underline; text-underline-offset: 0.2em; }
  /* Highlighted option: inverted, Light Phone style. */
  li.highlighted { background: var(--fg); color: var(--bg); }
  li.highlighted .front { color: var(--bg); opacity: 0.7; }
  .empty { color: var(--muted); cursor: default; }
</style>
