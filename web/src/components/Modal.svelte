<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { Autosave } from '../lib/autosave.svelte'

  /**
   * The edit-window shell: a bordered dialog with a form and an error line.
   * Closes on Escape, backdrop click or the close/cancel button.
   *
   * With `autosave`, changes save on their own: the buttons are just
   * "saving… / saved" and "close", Enter saves now, and closing (any way)
   * saves whatever is pending first. Without it: cancel / save, as for new items.
   *
   * Shared form styles (.row, .label, .options, select, date inputs, textarea)
   * apply to the children.
   */
  let {
    label, onClose, onSubmit, onDelete, autosave, saving = false, error = null, children,
  }: {
    label: string
    onClose: () => void
    onSubmit?: () => void
    /** Shows a delete button on the left when given. */
    onDelete?: () => void
    autosave?: Autosave
    saving?: boolean
    error?: string | null
    children: Snippet
  } = $props()

  let dialog: HTMLDialogElement
  $effect(() => {
    dialog.showModal()
  })

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (autosave) void autosave.flush()
    else onSubmit?.()
  }

  function closed() {
    // Nothing is lost on Escape: pending changes are saved as the window closes.
    if (autosave) void autosave.flush()
    onClose()
  }

  const shownError = $derived(autosave?.error ?? error)
</script>


<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  onclose={closed}
  onclick={(e) => e.target === dialog && dialog.close()}
  onkeydown={(e) => {
    // Close on the first Escape: the browser can swallow it when the window was opened
    // from a key press (e.g. Enter in search). Open pickers stop Escape before it gets here.
    if (e.key === 'Escape') {
      e.preventDefault()
      dialog.close()
    }
  }}
  aria-label={label}
>
  <form onsubmit={submit}>
    {@render children()}

    {#if shownError}<p class="error">{shownError}</p>{/if}

    <div class="actions">
      {#if onDelete}<button type="button" class="delete" onclick={onDelete} disabled={saving}>delete</button>{/if}
      {#if autosave}
        <span class={['state', autosave.state]} aria-live="polite">
          {autosave.state === 'saving' ? 'saving…' : autosave.state === 'saved' ? 'saved' : autosave.state === 'error' ? 'not saved' : ''}
        </span>
        <button type="button" class="save" onclick={() => dialog.close()}>close</button>
      {:else}
        <button type="button" class="muted" onclick={() => dialog.close()}>cancel</button>
        <button type="submit" class="save" disabled={saving}>{saving ? 'saving…' : 'save'}</button>
      {/if}
    </div>
  </form>
</dialog>

<style>
  dialog {
    background: var(--bg);
    color: var(--fg);
    border: 1px solid var(--fg);
    border-radius: 0;
    padding: 2rem;
    width: min(34rem, calc(100vw - 2rem));
    max-height: 94vh;
  }
  dialog::backdrop { background: var(--scrim); }

  form {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  /* Shared by every edit window. */
  form :global(.title) { font-size: 1.25rem; }
  form :global(.row) {
    display: flex;
    align-items: baseline;
    gap: 1rem;
  }
  form :global(.row > .label) { flex: 0 0 8rem; }
  form :global(.options) { display: flex; gap: 1rem; flex-wrap: wrap; }
  form :global(select) {
    flex: 1;
    border-bottom: 1px solid var(--fg);
    padding: 0.2rem 0;
    cursor: pointer;
  }
  form :global(select option), form :global(select optgroup) { background: var(--bg); color: var(--fg); }
  form :global(input[type='date']) {
    border-bottom: 1px solid var(--fg);
    padding: 0.2rem 0;
  }
  form :global(.stack) { display: flex; flex-direction: column; gap: 0.4rem; }
  form :global(textarea) {
    border: 1px solid var(--border-strong);
    padding: 0.5rem 0.6rem;
    resize: vertical;
    line-height: 1.45;
  }
  form :global(textarea:focus) { border-color: var(--fg); }

  .error { color: var(--danger); margin: 0; font-size: 0.85rem; }

  .actions {
    display: flex;
    justify-content: flex-end;
    gap: 1.5rem;
  }
  .save { text-decoration: underline; text-underline-offset: 0.25em; }
  .delete { color: var(--danger); margin-right: auto; }
  .state { color: var(--muted); font-size: 0.85rem; margin-left: auto; }
  .delete + .state { margin-left: 0; }
  .state.error { color: var(--danger); }
</style>
