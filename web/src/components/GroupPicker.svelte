<script lang="ts">
  import type { CampaignGroup } from '../lib/api'

  /**
   * Type-to-filter group picker: "none", the front's groups, and "+ new group"
   * for a name that doesn't exist yet. ↑/↓ and Enter (or click) pick, Escape closes.
   * `onCreate` makes the new group and returns its id (null if it failed).
   */
  let { groups, value, onPick, onCreate }: {
    groups: CampaignGroup[]
    value: string | null
    onPick: (id: string | null) => void
    onCreate: (name: string) => Promise<string | null>
  } = $props()

  type Option = { kind: 'none' } | { kind: 'group'; group: CampaignGroup } | { kind: 'new'; name: string }

  const listId = `group-picker-${Math.random().toString(36).slice(2, 8)}`
  let query = $state('')
  let open = $state(false)
  let highlighted = $state(0)
  let list = $state<HTMLElement>()

  const selected = $derived(groups.find((g) => g.id === value))

  const options = $derived.by((): Option[] => {
    const q = query.trim().toLowerCase()
    const matching = groups.filter((g) => g.name.toLowerCase().includes(q))
    const out: Option[] = q ? [] : [{ kind: 'none' }]
    out.push(...matching.map((group) => ({ kind: 'group' as const, group })))
    if (q && !groups.some((g) => g.name.toLowerCase() === q)) out.push({ kind: 'new', name: query.trim() })
    return out
  })

  // Show the chosen group's name while the list is closed.
  $effect(() => {
    if (!open) query = selected?.name ?? ''
  })

  function show() {
    if (open) return
    open = true
    query = ''
    highlighted = Math.max(0, options.findIndex((o) => o.kind === 'group' && o.group.id === value))
  }

  async function pick(o: Option) {
    open = false
    if (o.kind === 'none') onPick(null)
    else if (o.kind === 'group') onPick(o.group.id)
    else {
      const id = await onCreate(o.name)
      if (id) onPick(id)
    }
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!open) return show()
      const step = e.key === 'ArrowDown' ? 1 : -1
      highlighted = (highlighted + step + options.length) % Math.max(options.length, 1)
      list?.children[highlighted]?.scrollIntoView({ block: 'nearest' })
    } else if (e.key === 'Enter' && open) {
      e.preventDefault() // don't submit the form
      const o = options[highlighted]
      if (o) void pick(o)
    } else if (e.key === 'Escape' && open) {
      e.preventDefault()
      e.stopPropagation() // close the list, not the window
      open = false
    }
  }
</script>

<div class="picker">
  <input
    bind:value={query}
    placeholder="none (type to find or create)"
    role="combobox"
    aria-label="Group"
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
      {#each options as o, i (o.kind === 'group' ? o.group.id : o.kind)}
        <!-- mousedown, not click: it fires before the input's blur closes the list -->
        <li
          role="option"
          aria-selected={o.kind === 'group' ? o.group.id === value : o.kind === 'none' && value === null}
          class={{ highlighted: i === highlighted, muted: o.kind !== 'group' }}
          onmousedown={(e) => {
            e.preventDefault()
            void pick(o)
          }}
          onmousemove={() => (highlighted = i)}
        >
          {#if o.kind === 'none'}none{:else if o.kind === 'group'}{o.group.name}{:else}+ new group "{o.name}"{/if}
        </li>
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
    padding: 0.3rem 0.6rem;
    cursor: pointer;
    line-height: 1.3;
    overflow-wrap: anywhere;
  }
  /* Highlighted option: inverted, Light Phone style. */
  li.highlighted { background: var(--fg); color: var(--bg); }
</style>
