<script lang="ts">
  import type { Snippet } from 'svelte'

  /**
   * The edit-window shell: a bordered dialog with a form, an error line, and
   * cancel / save. Closes on Escape, backdrop click or cancel. Shared form styles
   * (.row, .label, .options, select, date inputs, textarea) apply to the children.
   */
  let {
    label, onClose, onSubmit, onDelete, saving = false, error = null, children,
  }: {
    label: string
    onClose: () => void
    onSubmit: () => void
    /** Shows a delete button on the left when given. */
    onDelete?: () => void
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
    onSubmit()
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  onclose={onClose}
  onclick={(e) => e.target === dialog && dialog.close()}
  aria-label={label}
>
  <form onsubmit={submit}>
    {@render children()}

    {#if error}<p class="error">{error}</p>{/if}

    <div class="actions">
      {#if onDelete}<button type="button" class="delete" onclick={onDelete} disabled={saving}>delete</button>{/if}
      <button type="button" class="muted" onclick={() => dialog.close()}>cancel</button>
      <button type="submit" class="save" disabled={saving}>{saving ? 'saving…' : 'save'}</button>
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
</style>
