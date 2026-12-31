<script lang="ts">
  import BlockedMark from './BlockedMark.svelte'
  import type { Campaign, Front } from '../lib/api'

  let {
    campaigns, fronts, value = $bindable(''), placeholder = 'type to search campaigns', inbox = false, autofocus = false, onDone,
  }: {
    campaigns: Campaign[]
    fronts: Front[]
    value?: string
    placeholder?: string
    /** offer "inbox" (value '') first */
    inbox?: boolean
    autofocus?: boolean
    /** after a pick, Esc or blur */
    onDone?: () => void
  } = $props()

  const listId = `campaign-picker-${Math.random().toString(36).slice(2, 8)}`
  let query = $state('')
  let open = $state(false)
  let highlighted = $state(0)
  let input: HTMLInputElement
  let list = $state<HTMLElement>()

  const frontName = (id: string) => fronts.find((f) => f.id === id)?.name ?? ''
  type Item = { id: string; name: string; front: string; campaign?: Campaign }
  const items = $derived<Item[]>([
    ...(inbox ? [{ id: '', name: 'inbox', front: '' }] : []),
    ...campaigns.map((c) => ({ id: c.id, name: c.name, front: frontName(c.front_id), campaign: c })),
  ])
  const selected = $derived(items.find((i) => i.id === value))

  const matches = $derived.by(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean)
    return items.filter((i) => {
      const text = `${i.name} ${i.front}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
  })

  $effect(() => {
    if (!open) query = selected?.name ?? ''
  })

  function show() {
    if (open) return
    open = true
    query = ''
    highlighted = Math.max(0, matches.findIndex((c) => c.id === value))
  }

  function pick(i: Item) {
    value = i.id
    open = false
    onDone?.()
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      const step = e.key === 'ArrowDown' ? 1 : -1
      highlighted = (highlighted + step + matches.length) % Math.max(matches.length, 1)
      list?.children[highlighted]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter' && open) {
      e.preventDefault()
      const c = matches[highlighted]
      if (c) pick(c)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation()
      open = false
      onDone?.()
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
    onblur={() => {
      open = false
      onDone?.()
    }}
    {@attach (el) => { if (autofocus) el.focus() }}
  />
  {#if open}
    <ul id={listId} role="listbox" bind:this={list}>
      {#each matches as c, i (c.id)}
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
          <span class="name">{c.name}{#if c.campaign}<BlockedMark item={c.campaign} />{/if}</span>
          <span class="front">{c.front}</span>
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
  li.highlighted { background: var(--fg); color: var(--bg); }
  li.highlighted .front { color: var(--bg); opacity: 0.7; }
  .empty { color: var(--muted); cursor: default; }
</style>
