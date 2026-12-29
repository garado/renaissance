<script lang="ts">
  import CaretDownIcon from 'phosphor-svelte/lib/CaretDownIcon'
  import CaretRightIcon from 'phosphor-svelte/lib/CaretRightIcon'
  import { api, call, type Campaign, type Front, type Task } from '../lib/api'
  import { boardState } from '../lib/board.svelte'
  import { Choice, usePageView } from '../lib/choice.svelte'
  import { Collapsed } from '../lib/collapsed.svelte'
  import { sortKey } from '../lib/fuzzy'
  import { modals } from '../lib/modals.svelte'
  import { jumpRows, usePageKeys } from '../lib/page-keys.svelte'
  import { effectivePriority, priorityRank, type Priority } from '../lib/priority'
  import { errorMessage } from '../lib/session.svelte'
  import { SheetSort, type SortKey } from '../lib/sheet.svelte'
  import ChoiceControl from '../components/ChoiceControl.svelte'
  import DateCell from '../components/DateCell.svelte'
  import PrioritySelect from '../components/PrioritySelect.svelte'
  import Sheet from '../components/Sheet.svelte'

  const view = new Choice('view.review', [{ id: 'action', label: 'needs action' }])
  usePageView(view)

  let fronts = $state<Front[]>([])
  let campaigns = $state<Campaign[]>([])
  let tasks = $state<Task[]>([])
  let loaded = $state(false)
  let error = $state<string | null>(null)

  async function load() {
    try {
      ;[fronts, campaigns, tasks] = await Promise.all([
        call(api.GET('/fronts')),
        call(api.GET('/campaigns')),
        call(api.GET('/tasks')),
      ])
      loaded = true
      error = null
    } catch (err) {
      error = errorMessage(err)
    }
  }

  $effect(() => {
    void load()
  })

  let wasOpen = false
  $effect(() => {
    const open = modals.current !== null
    if (wasOpen && !open) void load()
    wasOpen = open
  })

  type Dated = { priority: Priority | null; scheduled_on: string | null; due_on: string | null }
  const needsAction = (x: Dated) => !x.priority || (!x.scheduled_on && !x.due_on)
  // ongoing campaigns never finish, so they only need a priority
  const campaignNeedsAction = (c: Campaign) => (c.kind === 'ongoing' ? !c.priority : needsAction(c))
  const isOpenTask = (t: Task) => t.status === 'todo' || t.status === 'started'
  const campaignOf = (id: string | null) => campaigns.find((c) => c.id === id)
  const isLive = (c: Campaign) => c.status !== 'done' && c.status !== 'dropped'

  const columns = ['name', 'priority', 'scheduled', 'due']
  const sort = new SheetSort('sheet.review.sort', columns)
  const keys: Record<string, (x: Dated) => SortKey> = {
    priority: (x) => (x.priority ? priorityRank(x.priority) : null),
    scheduled: (x) => (x.scheduled_on ? sortKey(x.scheduled_on) : null),
    due: (x) => (x.due_on ? sortKey(x.due_on) : null),
  }
  const sorted = <T extends Dated>(items: T[], name: (x: T) => string) =>
    sort.sorted(items, (col) => (col === 'name' ? name : keys[col]))

  const collapsed = new Collapsed('review.collapsed')

  // fronts with anything needing action; a campaign shows when it or one of its open tasks does
  const groups = $derived.by(() => {
    const todo = tasks.filter((t) => {
      if (!isOpenTask(t)) return false
      const c = campaignOf(t.campaign_id)
      const priority = effectivePriority(t, c)
      return c?.tasks_inherit_dates ? !priority : needsAction({ ...t, priority })
    })
    const out = fronts.map((f) => {
      const list = campaigns
        .filter((c) => c.front_id === f.id && isLive(c))
        .map((c) => ({ campaign: c, tasks: sorted(todo.filter((t) => t.campaign_id === c.id), (t) => t.title) }))
        .filter((x) => campaignNeedsAction(x.campaign) || x.tasks.length > 0)
      const ordered = sorted(list.map((x) => ({ ...x, priority: x.campaign.priority, scheduled_on: x.campaign.scheduled_on, due_on: x.campaign.due_on })), (x) => x.campaign.name)
      return { front: f, list: ordered, count: ordered.filter((x) => campaignNeedsAction(x.campaign)).length + ordered.reduce((n, x) => n + x.tasks.length, 0) }
    }).filter((g) => g.list.length > 0)
    const inbox = sorted(todo.filter((t) => t.campaign_id === null), (t) => t.title)
    return { fronts: out, inbox, total: out.reduce((n, g) => n + g.count, 0) + inbox.length }
  })

  async function setTask(t: Task, changes: Partial<Dated> & { priority_inherit?: boolean }) {
    const updated = await boardState.updateTask(t, changes)
    if (updated) tasks = tasks.map((x) => (x.id === updated.id ? updated : x))
    else error = boardState.error
  }

  async function setCampaign(c: Campaign, changes: Partial<Dated>) {
    const updated = await boardState.updateCampaign(c, changes)
    if (updated) campaigns = campaigns.map((x) => (x.id === updated.id ? updated : x))
    else error = boardState.error
  }

  const allKeys = $derived([...groups.fronts.map((g) => g.front.id), 'inbox'])
  const allCollapsed = $derived(allKeys.every((k) => collapsed.has(k)))
  usePageKeys({
    jump: (dir) => jumpRows(dir, document.querySelector<HTMLElement>('[data-sheet]')),
    toggleAll: () => collapsed.set(allCollapsed ? [] : allKeys),
  })
</script>

<div class="bar">
  <ChoiceControl label="view" choice={view} counts={{ action: groups.total }} />
  <button onclick={() => collapsed.set(allCollapsed ? [] : allKeys)}>{allCollapsed ? 'expand all' : 'collapse all'}</button>
</div>

{#if error}<p class="error">{error}</p>{/if}

{#if !loaded && !error}
  <p class="muted">loading…</p>
{:else if loaded && groups.total === 0}
  <p class="muted">Nothing needs action.</p>
{:else if loaded}
  <div class="review">
  <Sheet {columns} {sort} minWidth="40rem">
    {#each groups.fronts as { front: f, list, count } (f.id)}
      <tbody>
        <tr class="head" data-jump>
          <td class="name">
            <span class="title"><span class="swatch" style:--c={f.color}></span>{f.name}</span><span class="count">({count})</span>{@render caret(f.id)}
          </td>
          <td colspan="3"></td>
        </tr>
        {#if !collapsed.has(f.id)}
          {#each list as { campaign: c, tasks: kids } (c.id)}
            <tr class={kids.length > 0 ? 'sub' : 'child'}>
              <td class="name"><button class="title" onclick={() => modals.show({ kind: 'campaign', campaign: c })}>{c.name}</button></td>
              {@render cells(c, (changes) => setCampaign(c, changes), c.name, c.kind === 'ongoing')}
            </tr>
            {#each kids as t (t.id)}
              <tr class="child nested">
                <td class="name"><button class={['title', { sensitive: t.sensitive }]} onclick={() => modals.show({ kind: 'task', task: t })}>{t.title}</button></td>
                {@render taskCells(t)}
              </tr>
            {/each}
          {/each}
        {/if}
      </tbody>
    {/each}

    {#if groups.inbox.length > 0}
      <tbody>
        <tr class="head" data-jump>
          <td class="name"><span class="title">inbox</span><span class="count">({groups.inbox.length})</span>{@render caret('inbox')}</td>
          <td colspan="3"></td>
        </tr>
        {#if !collapsed.has('inbox')}
          {#each groups.inbox as t (t.id)}
            <tr class="child">
              <td class="name"><button class={['title', { sensitive: t.sensitive }]} onclick={() => modals.show({ kind: 'task', task: t })}>{t.title}</button></td>
              {@render taskCells(t)}
            </tr>
          {/each}
        {/if}
      </tbody>
    {/if}
  </Sheet>
  </div>
{/if}

{#snippet caret(key: string)}
  <button class="caret" onclick={() => collapsed.toggle(key)} aria-label={collapsed.has(key) ? 'expand' : 'collapse'}>
    {#if collapsed.has(key)}<CaretRightIcon size="0.8rem" />{:else}<CaretDownIcon size="0.8rem" />{/if}
  </button>
{/snippet}

{#snippet taskCells(t: Task)}
  <td class={['priority', { missing: !effectivePriority(t, campaignOf(t.campaign_id)) }]}>
    <PrioritySelect
      value={t.priority_inherit && t.campaign_id ? 'inherit' : t.priority}
      inherited={t.campaign_id ? (campaignOf(t.campaign_id)?.priority ?? null) : undefined}
      label="priority of {t.title}"
      empty={campaignOf(t.campaign_id)?.tasks_inherit_priority ? `${campaignOf(t.campaign_id)?.priority ?? 'none'} (campaign)` : 'none'}
      onChange={(p) => setTask(t, p === 'inherit' ? { priority_inherit: true } : { priority: p, priority_inherit: false })}
    />
  </td>
  {@render dates(t, (changes) => setTask(t, changes), campaignOf(t.campaign_id)?.tasks_inherit_dates ?? false)}
{/snippet}

{#snippet cells(x: Dated, set: (changes: Partial<Dated>) => void, name: string, datesOptional = false)}
  <td class={['priority', { missing: !x.priority }]}>
    <PrioritySelect value={x.priority} label="priority of {name}" empty="none" onChange={(p) => p !== 'inherit' && set({ priority: p })} />
  </td>
  {@render dates(x, set, datesOptional)}
{/snippet}

{#snippet dates(x: Dated, set: (changes: Partial<Dated>) => void, optional = false)}
  <td class={['scheduled', { missing: !optional && !x.scheduled_on && !x.due_on }]}>
    <DateCell value={x.scheduled_on} label="scheduled" empty={optional ? '-' : 'none'} onChange={(d) => set({ scheduled_on: d })} />
  </td>
  <td class={['due', { missing: !optional && !x.scheduled_on && !x.due_on }]}>
    <DateCell value={x.due_on} label="due date" warnPast empty={optional ? '-' : 'none'} onChange={(d) => set({ due_on: d })} />
  </td>
{/snippet}

<style>
  .review :global(th.priority), .review :global(th.scheduled), .review :global(th.due),
  td.priority, td.scheduled, td.due { min-width: 9rem; }
  .bar { display: flex; align-items: baseline; gap: 2rem; flex-wrap: wrap; margin-bottom: 1rem; }
  .bar > button { color: var(--muted); }
  .bar > button:hover { color: var(--fg); }
  .error { color: var(--danger); margin: 0 0 1rem; }
  p { margin: 0; }
  .sub td.name { padding-left: 1.1rem; padding-top: 0.5rem; }
  .sub td { padding-top: 0.5rem; }
  tr.child.nested td.name { padding-left: 2.2rem; }
  .count { margin-left: 0.3rem; color: var(--muted); font-size: 0.9rem; font-variant-numeric: tabular-nums; }
  tr td.missing :global(.shown), tr td.missing :global(input::placeholder) { color: var(--danger); opacity: 1; }
</style>
