<script lang="ts">
  import { getToken, setToken } from './lib/api'
  import { session } from './lib/session.svelte'
  import { currentTheme, setTheme } from './lib/theme'
  import Campaigns from './views/Campaigns.svelte'
  import Fronts from './views/Fronts.svelte'
  import Logs from './views/Logs.svelte'
  import Slipstream from './views/Slipstream.svelte'
  import TokenGate from './views/TokenGate.svelte'
  import WorkLogModal from './components/WorkLogModal.svelte'
  import Tooltip from './components/Tooltip.svelte'
  import UndoBar from './components/UndoBar.svelte'
  import TimerBadge from './components/TimerBadge.svelte'
  import { timerState } from './lib/timer.svelte'
  import { frontsState } from './lib/fronts.svelte'
  import { slipstreamState } from './lib/slipstream.svelte'
  import { workLogsState } from './lib/worklogs.svelte'

  const routes = ['campaigns', 'fronts', 'slipstream', 'logs'] as const
  type Route = (typeof routes)[number]

  const parse = (): Route => {
    const r = location.hash.replace(/^#\/?/, '')
    return (routes as readonly string[]).includes(r) ? (r as Route) : 'campaigns'
  }

  let route = $state<Route>(parse())
  let hasToken = $state(Boolean(getToken()))
  let theme = $state(currentTheme())
  let loggingWork = $state(false)

  /** A new work log shows on Slipstream and touches a front: refresh those pages if they're loaded. */
  function afterLog() {
    if (slipstreamState.loaded) void slipstreamState.reload()
    if (frontsState.loaded) void frontsState.load()
    if (workLogsState.loaded) void workLogsState.reload()
  }

  $effect(() => {
    const onHash = () => (route = parse())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  })

  // The running timer shows in the header on every page.
  $effect(() => {
    if (!hasToken) return
    void timerState.load()
    timerState.live.start()
    return () => timerState.live.stop()
  })

  /** After stopping a timer: its log is saved; refresh pages, then let the window add a note. */
  $effect(() => {
    if (timerState.justStopped) afterLog()
  })

  // A 401 anywhere sends you back to the token screen.
  $effect(() => {
    if (session.unauthorized) hasToken = false
  })

  function signIn(token: string) {
    setToken(token)
    session.unauthorized = false
    hasToken = true
  }

  function signOut() {
    setToken(null)
    hasToken = false
  }

  function toggleTheme() {
    theme = theme === 'dark' ? 'light' : 'dark'
    setTheme(theme)
  }
</script>

{#if !hasToken}
  <TokenGate onSubmit={signIn} rejected={session.unauthorized} />
{:else}
  <div class="page">
    <header>
      <a class="title" href="#/campaigns">Renaissance</a>
      <nav>
        {#each routes as r (r)}
          <a href="#/{r}" class={{ active: route === r }}>{r}</a>
        {/each}
      </nav>
      <button class="log" onclick={() => (loggingWork = true)}>+ log work</button>
      <TimerBadge />
      <div class="tools">
        <button onclick={toggleTheme}>{theme === 'dark' ? 'light' : 'dark'}</button>
        <button onclick={signOut}>sign out</button>
      </div>
    </header>

    <main>
      {#if route === 'campaigns'}
        <Campaigns />
      {:else if route === 'fronts'}
        <Fronts />
      {:else if route === 'slipstream'}
        <Slipstream />
      {:else}
        <Logs />
      {/if}
    </main>
  </div>

  {#if loggingWork}
    <WorkLogModal onClose={() => (loggingWork = false)} onSaved={afterLog} />
  {/if}
  {#if timerState.justStopped}
    <WorkLogModal log={timerState.justStopped} onClose={() => (timerState.justStopped = null)} onSaved={afterLog} />
  {/if}
  <Tooltip />
  <UndoBar />
{/if}

<style>
  .page {
    padding: var(--page-pad-y) var(--page-pad-x);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  header {
    display: flex;
    align-items: baseline;
    gap: 2.5rem;
    flex-wrap: wrap;
  }

  .title {
    font-size: 1.25rem;
    text-decoration: none;
  }
  .title:hover { color: var(--muted); }

  nav, .tools {
    display: flex;
    gap: 1.25rem;
  }
  .tools { margin-left: auto; }

  /* Set well apart from the views: it's an action, not a place. */
  .log { margin-left: 3rem; }

  nav a {
    text-decoration: none;
    text-underline-offset: 0.25em;
  }
  nav a:hover { color: var(--muted); }
  nav a.active { text-decoration: underline; }

  .tools button { color: var(--muted); }
  .tools button:hover { color: var(--fg); }

  main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
</style>
