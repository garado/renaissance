<script lang="ts">
  import { getToken, setToken } from './lib/api'
  import { store } from './lib/store.svelte'
  import { session } from './lib/session.svelte'
  import { currentTheme, setTheme } from './lib/theme'
  import Campaigns from './views/Campaigns.svelte'
  import Home from './views/Home.svelte'
  import Fronts from './views/Fronts.svelte'
  import Logs from './views/Logs.svelte'
  import Review from './views/Review.svelte'
  import Schedule from './views/Schedule.svelte'
  import TokenGate from './views/TokenGate.svelte'
  import WorkLogModal from './components/WorkLogModal.svelte'
  import Tooltip from './components/Tooltip.svelte'
  import UndoBar from './components/UndoBar.svelte'
  import TimerBadge from './components/TimerBadge.svelte'
  import { timerState } from './lib/timer.svelte'
  import { frontsState } from './lib/fronts.svelte'
  import { scheduleState } from './lib/schedule.svelte'
  import { workLogsState } from './lib/worklogs.svelte'
  import Palette, { type Command, type Picked } from './components/Palette.svelte'
  import CampaignModal from './components/CampaignModal.svelte'
  import FrontModal from './components/FrontModal.svelte'
  import TaskModal from './components/TaskModal.svelte'
  import HabitModal from './components/HabitModal.svelte'
  import CounterModal from './components/CounterModal.svelte'
  import CalendarEventModal from './components/CalendarEventModal.svelte'
  import { boardState } from './lib/board.svelte'
  import { refreshAll } from './lib/refresh'
  import { modals } from './lib/modals.svelte'
  import { modalView, pageView } from './lib/choice.svelte'
  import { headerAutohide } from './lib/header.svelte'
  import { stepBoard } from './lib/board-keys'
  import { scrollEnd } from './lib/scroll-keys'
  import { modalKeys, pageKeys } from './lib/page-keys.svelte'
  import { calendarStep, calendarZoom } from './lib/calendar.svelte'
  import { tip } from './lib/tooltip.svelte'
  import MagnifyingGlassIcon from 'phosphor-svelte/lib/MagnifyingGlassIcon'
  import GearSixIcon from 'phosphor-svelte/lib/GearSixIcon'
  import Settings from './views/Settings.svelte'

  const routes = ['fronts', 'campaigns', 'schedule', 'logs', 'review'] as const
  type Route = (typeof routes)[number] | 'home' | 'settings'

  const parse = (): Route => {
    const r = location.hash.replace(/^#\/?/, '')
    // old name
    if (r === 'slipstream') {
      history.replaceState(null, '', '#/schedule')
      return 'schedule'
    }
    return [...routes, 'settings'].includes(r) ? (r as Route) : 'home'
  }

  let route = $state<Route>(parse())
  let flash = $state(false)
  let flashTimer: ReturnType<typeof setTimeout> | undefined
  let hasToken = $state(Boolean(getToken()))
  let theme = $state(currentTheme())
  let loggingWork = $state(false)
  let journaling = $state(false)

  let searching = $state(false)

  const commands = $derived<Command[]>([
    { label: 'go to home', run: () => (location.hash = '#/home') },
    ...routes.map((r) => ({ label: `go to ${r}`, run: () => (location.hash = `#/${r}`) })),
    { label: 'go to settings', run: () => (location.hash = '#/settings') },
    { label: 'log work', run: () => (loggingWork = true) },
    { label: 'write in the journal', run: () => (journaling = true) },
    ...(timerState.running ? [{ label: `stop timer (${timerState.label})`, run: () => void timerState.stop() }] : []),
    { label: `switch to ${theme === 'dark' ? 'light' : 'dark'} mode`, run: toggleTheme },
  ])


  $effect(() => {
    if (!hasToken) return
    let gAt = 0
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        if (!document.querySelector('dialog[open]')) searching = true
        return
      }
      // tab only moves between fields inside an edit window
      if (e.key === 'Tab' && !document.querySelector('dialog[open]')) {
        e.preventDefault()
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const page = /^\d$/.test(e.key) ? ['home', ...routes][Number(e.key)] : undefined
      const viewKey = e.key === 'v' || e.key === 'V'
      const step = e.shiftKey && (e.key === 'H' || e.key === 'L') ? (e.key === 'L' ? 1 : -1) : 0
      const jump = e.shiftKey && (e.key === 'J' || e.key === 'K') ? (e.key === 'J' ? 1 : -1) : 0
      const modal = document.querySelector('dialog[open]')
      const toggleAll = e.shiftKey && e.key === 'E' && (modal ? modalKeys.toggleAll : pageKeys.toggleAll) !== null
      const zoomKey = e.key === 'z' && calendarStep.fn !== null
      // esc zooms the calendar out a level
      const zoomOut = e.key === 'Escape' && !e.defaultPrevented && calendarStep.fn !== null && calendarZoom.current !== 'year'
      const todayKey = e.key === 't' && (calendarStep.today ?? pageKeys.today ?? pageKeys.showAll) !== null
      const endKey = e.key === 'g' || e.key === 'G'
      const modalPick = modal ? modalView.choice?.options.find((o) => o.key === e.key) : undefined
      if (e.key !== '/' && !page && !viewKey && !step && !jump && !zoomKey && !zoomOut && !toggleAll && !todayKey && !endKey && !modalPick) return
      const t = e.target as HTMLElement
      const typing = t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName)
      if (typing || searching) return
      if (endKey) {
        e.preventDefault()
        if (e.key === 'G') scrollEnd('bottom')
        else if (performance.now() - gAt < 500) {
          gAt = 0
          scrollEnd('top')
        } else gAt = performance.now()
        return
      }
      if (modal) {
        if (viewKey && modalView.choice) {
          e.preventDefault()
          modalView.choice.cycle(e.shiftKey ? -1 : 1)
        } else if (modalPick) {
          e.preventDefault()
          modalView.choice!.set(modalPick.id)
        } else if (toggleAll) {
          e.preventDefault()
          modalKeys.toggleAll?.()
        }
        return
      }
      e.preventDefault()
      if (page) location.hash = `#/${page}`
      else if (step && calendarStep.fn && calendarZoom.current === 'day') calendarStep.fn(step)
      else if (step) stepBoard(step)
      else if (jump && calendarZoom.current === 'day' && calendarStep.fn) return
      else if (jump) (calendarStep.fn ?? pageKeys.jump)?.(jump)
      else if (toggleAll) pageKeys.toggleAll?.()
      else if (zoomKey) calendarZoom.cycle(1)
      else if (zoomOut) calendarZoom.set(calendarZoom.current === 'day' ? 'month' : 'year')
      else if (todayKey) (calendarStep.today ?? pageKeys.today ?? pageKeys.showAll)?.()
      else if (viewKey) pageView.choice?.cycle(e.shiftKey ? -1 : 1)
      else searching = true
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function afterLog() {
    if (scheduleState.loaded) void scheduleState.reload()
    if (frontsState.loaded) void frontsState.load()
    if (workLogsState.loaded) void workLogsState.reload()
  }

  $effect(() => {
    const onHash = () => {
      route = parse()
      flash = true
      clearTimeout(flashTimer)
      flashTimer = setTimeout(() => (flash = false), 500)
    }
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  })

  $effect(() => {
    if (!hasToken) return
    void timerState.load()
    timerState.live.start()
    void store.load()
    store.start()
    return () => {
      timerState.live.stop()
      store.stop()
    }
  })

  $effect(() => {
    if (timerState.justStopped) afterLog()
  })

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
    <header class={{ quiet: headerAutohide.on && route !== 'home' && !flash }}>
      <a class="title" href="#/home">Renaissance</a>
      <nav>
        {#each routes as r (r)}
          <a href="#/{r}" class={{ active: route === r }}>{r}</a>
        {/each}
        <span class="sep muted">/</span>
        <button class="log" onclick={() => (loggingWork = true)}>log work</button>
      </nav>
      <div class="tools">
        {#if import.meta.env.DEV}<span class="dev" {@attach tip('running dev server')}>DEV</span>{/if}
        <button onclick={() => (searching = true)} {@attach tip('search (ctrl+K or /)')} aria-label="Search" class="search"><MagnifyingGlassIcon size="1rem" /></button>
        <a href="#/settings" class={['icon', { active: route === 'settings' }]} aria-label="Settings" {@attach tip('settings')}><GearSixIcon size="1rem" /></a>
        <TimerBadge />
      </div>
    </header>

    <main>
      {#if route === 'home'}
        <Home />
      {:else if route === 'campaigns'}
        <Campaigns />
      {:else if route === 'fronts'}
        <Fronts />
      {:else if route === 'schedule'}
        <Schedule />
      {:else if route === 'review'}
        <Review />
      {:else if route === 'logs'}
        <Logs />
      {:else}
        <Settings {theme} onTheme={(t) => { theme = t; setTheme(t) }} onSignOut={signOut} />
      {/if}
    </main>
  </div>

  {#if loggingWork}
    <WorkLogModal onClose={() => (loggingWork = false)} onSaved={afterLog} />
  {/if}
  {#if journaling}
    <WorkLogModal journal onClose={() => (journaling = false)} onSaved={afterLog} />
  {/if}
  {#if timerState.justStopped}
    <WorkLogModal log={timerState.justStopped} onClose={() => (timerState.justStopped = null)} onSaved={afterLog} />
  {/if}
  {#if searching}
    <Palette {commands} onPick={(p: Picked) => modals.show(p)} onClose={() => (searching = false)} />
  {/if}
  {#if modals.current?.kind === 'campaign'}
    {#key modals.current}
      <CampaignModal campaign={modals.current.campaign} editor={boardState} onClose={() => modals.close()} />
    {/key}
  {:else if modals.current?.kind === 'task'}
    {#key modals.current}
      <TaskModal task={modals.current.task} onClose={() => modals.close()} />
    {/key}
  {:else if modals.current?.kind === 'front'}
    <FrontModal front={modals.current.front} onClose={() => modals.close()} />
  {:else if modals.current?.kind === 'habit'}
    {#key modals.current}
      <HabitModal habit={modals.current.habit} onClose={() => modals.close()} />
    {/key}
  {:else if modals.current?.kind === 'counter'}
    {#key modals.current}
      <CounterModal counter={modals.current.counter} onClose={() => modals.close()} />
    {/key}
  {:else if modals.current?.kind === 'calendar-event'}
    {#key modals.current}
      <CalendarEventModal event={modals.current.event} day={modals.current.day} onClose={() => modals.close()} />
    {/key}
  {:else if modals.current?.kind === 'log'}
    <WorkLogModal log={modals.current.log} onClose={() => modals.close()} onSaved={afterLog} />
  {:else if modals.current?.kind === 'new-log'}
    <WorkLogModal campaign={modals.current.campaignId} taskId={modals.current.taskId ?? null} taskTitle={modals.current.taskTitle ?? null} counter={modals.current.counterId ?? null} onClose={() => modals.close()} onSaved={afterLog} />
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
  .dev {
    align-self: center;
    padding: 0 0.3rem;
    border: 1px solid var(--border-strong);
    color: var(--muted);
    font-size: 0.75rem;
    animation: blink 2s steps(1) infinite;
  }
  @keyframes blink { 50% { background: var(--fg); color: var(--bg); border-color: var(--fg); } }
  @media (prefers-reduced-motion: reduce) { .dev { animation: none; } }

  nav, .tools {
    display: flex;
    gap: 1.25rem;
  }
  .tools { margin-left: auto; }


  nav a {
    text-decoration: none;
    text-underline-offset: 0.25em;
  }
  nav a:hover { color: var(--muted); }
  nav a.active { text-decoration: underline; }

  .tools button, .tools a { color: var(--muted); text-decoration: none; }
  .tools button:hover, .tools a:hover, .tools a.active { color: var(--fg); }
  .tools .search, .tools .icon { display: inline-flex; align-self: center; }

  nav, .tools .search, .tools .icon { transition: opacity 0.1s ease; }
  @media (hover: hover) {
    header.quiet:not(:hover, :has(:focus-visible)) :is(nav, .search, .icon) { opacity: 0; }
  }

  main {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }
</style>
