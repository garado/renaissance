<script lang="ts">
  let { onSubmit, rejected = false }: { onSubmit: (token: string) => void; rejected?: boolean } = $props()
  let token = $state('')

  function submit(e: SubmitEvent) {
    e.preventDefault()
    if (token.trim()) onSubmit(token.trim())
  }
</script>

<div class="gate">
  <form onsubmit={submit}>
    <h1>Renaissance</h1>
    <label class="label" for="token">api token</label>
    <input id="token" class="field" type="password" bind:value={token} autocomplete="off" placeholder="paste token" />
    {#if rejected}
      <p class="error">That token was not accepted.</p>
    {/if}
    <p class="muted hint">Make one on the server with <code>npm run client:add -- web</code></p>
    <button type="submit">continue</button>
  </form>
</div>

<style>
  .gate {
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: var(--page-pad-y) var(--page-pad-x);
  }
  form {
    width: 100%;
    max-width: 22rem;
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  h1 {
    font-size: 2rem;
    font-weight: 100;
    margin: 0 0 1.5rem;
    text-align: center;
  }
  .hint { font-size: 0.85rem; margin: 0; }
  code { font-family: var(--font-mono); font-size: 0.8rem; }
  .error { color: var(--danger); margin: 0; font-size: 0.85rem; }
  button { align-self: flex-start; margin-top: 0.75rem; text-decoration: underline; text-underline-offset: 0.25em; }
</style>
