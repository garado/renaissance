<script lang="ts">
  import { markdown } from '../lib/markdown'

  let { text }: { text: string } = $props()

  const html = $derived(markdown(text))
</script>

<div class="md">{@html html}</div>

<style>
  .md { overflow-wrap: anywhere; }
  .md > :global(:first-child) { margin-top: 0; }
  .md > :global(:last-child) { margin-bottom: 0; }
  .md :global(p), .md :global(ul), .md :global(ol), .md :global(pre), .md :global(blockquote) { margin: 0.35rem 0; }
  .md :global(ul), .md :global(ol) { padding-left: 1.3rem; }
  .md :global(h1), .md :global(h2), .md :global(h3), .md :global(h4) { font-size: 1rem; font-weight: 700; margin: 0.5rem 0 0.2rem; }
  .md :global(code) { font-family: var(--font-mono); font-size: 0.9em; }
  .md :global(pre) { overflow-x: auto; padding: 0.4rem 0.6rem; background: var(--bg-sunken); }
  .md :global(blockquote) { padding-left: 0.6rem; border-left: 2px solid var(--border-strong); color: var(--muted); }
  .md :global(a) { text-decoration: underline; text-underline-offset: 0.2em; }
  .md :global(hr) { border: none; border-top: 1px solid var(--border); }
</style>
