<script lang="ts">
  import type { Snippet } from 'svelte'
  import type { Autosave } from '../lib/autosave.svelte'

  let {
    label, onClose, onSubmit, onDelete, autosave, saving = false, error = null, wide = false, tall = false, children,
  }: {
    label: string
    onClose: () => void
    onSubmit?: () => void
    onDelete?: () => void
    autosave?: Autosave
    saving?: boolean
    error?: string | null
    wide?: boolean
    tall?: boolean
    children: Snippet
  } = $props()

  let dialog: HTMLDialogElement
  $effect(() => {
    dialog.showModal()
    dialog.focus()
  })

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (autosave) void autosave.flush()
    else onSubmit?.()
  }

  function closed() {
    if (autosave) void autosave.flush()
    onClose()
  }

  const shownError = $derived(autosave?.error ?? error)

  // a backdrop click: on the dialog itself but outside its box (its padding is inside)
  let pressedOutside = false
  function outside(e: MouseEvent): boolean {
    if (e.target !== dialog) return false
    const r = dialog.getBoundingClientRect()
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom
  }
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
<dialog
  bind:this={dialog}
  tabindex="-1"
  class={{ wide, tall }}
  onclose={closed}
  onpointerdown={(e) => (pressedOutside = outside(e))}
  onclick={(e) => {
    if (pressedOutside && outside(e)) dialog.close()
    pressedOutside = false
  }}
  onkeydown={(e) => {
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
  dialog.wide { width: min(64rem, calc(100vw - 2rem)); }
  dialog.tall { height: min(51.5rem, 94vh); }
  dialog.tall form { min-height: 100%; }
  dialog.tall form > :global(.cols) { flex: 1; }
  dialog::backdrop { background: var(--scrim); }
  dialog:focus { outline: none; }

  form {
    display: flex;
    flex-direction: column;
    gap: 1.1rem;
  }

  form :global(.title) { font-size: 1.5rem; }
  form :global(.heading) { display: flex; flex-direction: column; gap: 0; }
  form :global(.heading .field.title) { padding-top: 0; }
  form :global(.heading .label) { font-size: 0.7rem; }
  form :global(.field.title) { border-bottom-color: transparent; }
  form :global(.field.title:focus) { border-bottom-color: var(--fg); }
  form :global(.row) {
    display: flex;
    align-items: baseline;
    gap: 1rem;
    min-width: 0;
  }
  form :global(.row > .label) { flex: 0 0 8rem; }
  form :global(.options) { display: flex; gap: 1rem; flex-wrap: wrap; }
  form :global(select) {
    flex: 1;
    min-width: 0;
    max-width: 100%;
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
    border: none;
    padding: 0;
    margin: 0;
    resize: none;
    line-height: 1.45;
  }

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
