<script lang="ts">
  import { undoState } from '../lib/undo.svelte'
</script>

{#if undoState.message}
  <div class="undo" role="status">
    <span>{undoState.message}</span>
    <button class="go" onclick={() => undoState.run()} disabled={undoState.busy}>{undoState.busy ? 'undoing…' : 'undo'}</button>
    <button class="muted" onclick={() => undoState.dismiss()} aria-label="dismiss">×</button>
  </div>
{/if}

<style>
  .undo {
    position: fixed;
    z-index: 900;
    left: 50%;
    bottom: 1.5rem;
    transform: translateX(-50%);
    display: flex;
    align-items: baseline;
    gap: 1rem;
    max-width: calc(100vw - 2rem);
    padding: 0.5rem 0.9rem;
    background: var(--bg);
    border: 1px solid var(--fg);
    font-size: 0.9rem;
  }
  span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .go { text-decoration: underline; text-underline-offset: 0.25em; }
</style>
