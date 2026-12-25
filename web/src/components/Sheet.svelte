<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { SheetSort } from '../lib/sheet.svelte'

  /**
   * A spreadsheet-style table: sortable column headers, then the rows the page
   * gives as `children` (one <tbody> per group). Rows use these classes:
   *   tr.head   a group's header row (a line under it), tr.child  a row inside it,
   *   tr.child.done  a finished row (faded, struck through); don't put status names like
   *   'active' on rows, as global styles use them,
   *   tr.add    the "+ add" row, td.name  the column that grows and wraps.
   * Cell bits shared by every sheet: .caret, .title, .swatch, .check, plain-text <select>s.
   */
  let { columns, sort, minWidth = '48rem', children }: {
    columns: string[]
    sort: SheetSort
    minWidth?: string
    children: Snippet
  } = $props()
</script>

<div class="scroll">
  <table class="sheet" style:min-width={minWidth}>
    <thead>
      <tr>
        {#each columns as col (col)}
          <th class={col} aria-sort={sort.by?.col === col ? (sort.by.dir === 'asc' ? 'ascending' : 'descending') : undefined}>
            <button class={{ active: sort.by?.col === col }} onclick={() => sort.cycle(col)}>
              {col}{#if sort.by?.col === col}<span class="arrow">{sort.by.dir === 'asc' ? '↑' : '↓'}</span>{/if}
            </button>
          </th>
        {/each}
      </tr>
    </thead>
    {@render children()}
  </table>
</div>

<style>
  .scroll {
    overflow-x: auto;
    padding-bottom: 1.5rem;
    scrollbar-width: thin;
    scrollbar-color: var(--border-strong) transparent;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-variant-numeric: tabular-nums;
  }

  th {
    text-align: left;
    font-weight: 400;
    font-size: 0.8rem;
    color: var(--muted);
    padding: 0 0.75rem 0.3rem 0;
    white-space: nowrap;
  }
  th button { color: var(--muted); }
  th button:hover, th button.active { color: var(--fg); }
  /* inline-block stops the header's underline from running under the arrow. */
  .arrow { display: inline-block; margin-left: 0.2rem; font-weight: 700; text-decoration: none; }

  /* Rows come from the page, so these reach into its markup. */
  .sheet :global(td) {
    padding: 0.2rem 0.75rem 0.2rem 0;
    vertical-align: baseline;
    white-space: nowrap;
    font-size: 0.9rem;
  }
  /* Only the name column grows and wraps. */
  .sheet :global(td.name) { width: 100%; white-space: normal; font-size: 1rem; }

  /* A gap above each group; the only row line is under the group's row. */
  .sheet :global(tbody + tbody tr.head td) { padding-top: 1rem; }
  .sheet :global(tr.head td) { border-bottom: 1px solid var(--border-strong); }
  .sheet :global(tr.head .title) { font-size: 1.05rem; }

  .sheet :global(.caret) {
    display: inline-flex;
    width: 1.1rem;
    color: var(--muted);
    vertical-align: baseline;
  }
  .sheet :global(.title) { text-align: left; overflow-wrap: anywhere; }
  .sheet :global(button.title:hover) { color: var(--muted); }

  /* Rows inside a group sit under its name. */
  .sheet :global(tr.child td.name), .sheet :global(tr.add td) { padding-left: 1.1rem; }
  .sheet :global(tr.child.done .title) { color: var(--muted); text-decoration: line-through; }

  /* Selects look like plain text until hovered. */
  .sheet :global(select) {
    appearance: none;
    padding: 0;
    cursor: pointer;
    font-size: 0.9rem;
  }
  .sheet :global(select:hover), .sheet :global(select:focus-visible) {
    text-decoration: underline;
    text-underline-offset: 0.25em;
  }
  .sheet :global(option) { background: var(--bg); color: var(--fg); }
  .sheet :global(td.priority select) { color: var(--muted); }
  .sheet :global(td.priority select:has(option[value='high']:checked)) { color: var(--fg); font-weight: 700; }
  .sheet :global(td.group select:has(option[value='']:checked)) { color: var(--muted); }

  .sheet :global(.swatch) {
    display: inline-block;
    width: 0.6rem;
    height: 0.6rem;
    margin-right: 0.4rem;
    background: var(--c);
  }
  .sheet :global(.check) { display: inline-flex; align-items: center; gap: 0.25rem; }

  .sheet :global(tr.add input) {
    width: 100%;
    max-width: 30rem;
    padding: 0.15rem 0;
    font-size: 0.9rem;
    border-bottom: 1px solid transparent;
  }
  .sheet :global(tr.add input:focus) { border-bottom-color: var(--fg); }
</style>
