<script lang="ts">
  import type { components } from '../lib/api-types'
  import { api, ApiFailure, call, getToken, setToken } from '../lib/api'
  import { errorMessage } from '../lib/session.svelte'
  import { timeAgo, today } from '../lib/dates'
  import { calendarEvents } from '../lib/calendar-events.svelte'
  import { tip } from '../lib/tooltip.svelte'
  import type { Theme } from '../lib/theme'
  import { headerAutohide } from '../lib/header.svelte'
  import { accent, setAccent } from '../lib/accent.svelte'
  import { FRONT_PALETTE } from '../lib/palette'

  type Settings = components['schemas']['Settings']
  type Client = components['schemas']['Client']

  let { theme, onTheme, onSignOut }: { theme: Theme; onTheme: (t: Theme) => void; onSignOut: () => void } = $props()

  let settings = $state<Settings | null>(null)
  let clients = $state<Client[]>([])
  let error = $state<string | null>(null)
  let fieldError = $state<Record<string, string | null>>({})
  let backingUp = $state(false)

  let dir = $state('')
  let recipient = $state('')
  let backupKey = $state<string | null>(null)
  let keyCopied = $state(false)
  let replacingKey = $state(false)
  let keep = $state('')
  let time = $state('')
  let zone = $state('')
  let calUrl = $state('')
  let calUser = $state('')
  let calPassword = $state('')
  let calStatus = $state<'off' | 'checking' | 'ok' | string>('off')

  let showToken = $state(false)
  let replacing = $state(false)
  let newToken = $state('')

  let newClient = $state('')
  let addingClient = $state(false)
  let revealed = $state<{ name: string; token: string } | null>(null)
  let copied = $state(false)

  const zones = Intl.supportedValuesOf('timeZone')
  const current = $derived(clients.find((c) => c.current))

  function fill(s: Settings) {
    settings = s
    dir = s.backup_dir ?? ''
    recipient = s.backup_recipient ?? ''
    keep = String(s.backup_keep)
    time = s.backup_time
    zone = s.timezone
    calUrl = s.caldav_url ?? ''
    calUser = s.caldav_user ?? ''
  }

  async function checkCalendar() {
    if (!settings?.caldav_url) {
      calStatus = 'off'
      return
    }
    calStatus = 'checking'
    const day = today()
    try {
      await call(api.GET('/calendar-events', { params: { query: { from: day, to: day } } }))
      calStatus = 'ok'
    } catch (err) {
      calStatus = errorMessage(err) ?? 'unreachable'
    }
  }

  async function saveCalendar(field: string, body: components['schemas']['SettingsPatch']) {
    await save(field, body)
    if (!fieldError[field]) {
      calendarEvents.reload()
      void checkCalendar()
    }
  }
  function saveCalUrl() {
    const v = calUrl.trim() || null
    if (v !== settings?.caldav_url) void saveCalendar('calUrl', { caldav_url: v })
  }
  function saveCalUser() {
    const v = calUser.trim() || null
    if (v !== settings?.caldav_user) void saveCalendar('calUser', { caldav_user: v })
  }
  function saveCalPassword() {
    if (!calPassword) return
    const v = calPassword
    calPassword = ''
    void saveCalendar('calPassword', { caldav_password: v })
  }

  let dataOnly = $state(false)

  async function load() {
    try {
      const [s, c] = await Promise.all([call(api.GET('/settings')), call(api.GET('/clients'))])
      fill(s)
      clients = c
      void checkCalendar()
    } catch (err) {
      if (err instanceof ApiFailure && err.status === 403) dataOnly = true
      else error = errorMessage(err)
    }
  }

  $effect(() => {
    void load()
  })

  async function save(field: string, body: components['schemas']['SettingsPatch']) {
    try {
      const s = await call(api.PATCH('/settings', { body }))
      settings = s
      fieldError[field] = null
    } catch (err) {
      fieldError[field] = errorMessage(err) ?? 'Could not save.'
    }
  }

  function saveDir() {
    const v = dir.trim() || null
    if (v !== settings?.backup_dir) void save('dir', { backup_dir: v })
  }
  function saveKeep() {
    const n = Number(keep)
    if (!Number.isInteger(n) || n < 1 || n > 365) {
      fieldError.keep = 'a whole number from 1 to 365'
      return
    }
    if (n !== settings?.backup_keep) void save('keep', { backup_keep: n })
    else fieldError.keep = null
  }
  function saveTime() {
    if (time && time !== settings?.backup_time) void save('time', { backup_time: time })
  }
  function saveZone() {
    const v = zone.trim()
    if (v && v !== settings?.timezone) void save('zone', { timezone: v })
  }

  function saveRecipient() {
    const v = recipient.trim() || null
    if (v !== settings?.backup_recipient) void save('recipient', { backup_recipient: v })
  }

  async function makeKey() {
    if (settings?.backup_recipient && !replacingKey) {
      replacingKey = true
      return
    }
    replacingKey = false
    recipient = settings?.backup_recipient ?? ''
    try {
      const res = await call(api.POST('/backups/key'))
      settings = res.settings
      recipient = res.settings.backup_recipient ?? ''
      backupKey = res.identity
      keyCopied = false
      fieldError.recipient = null
    } catch (err) {
      fieldError.recipient = errorMessage(err)
    }
  }

  async function backUpNow() {
    backingUp = true
    try {
      settings = await call(api.POST('/backups'))
    } catch (err) {
      fieldError.dir = errorMessage(err)
    } finally {
      backingUp = false
    }
  }

  function replaceToken() {
    const t = newToken.trim()
    if (!t) return
    setToken(t)
    location.reload()
  }

  async function addClient(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      addingClient = false
      newClient = ''
      return
    }
    if (e.key !== 'Enter') return
    e.preventDefault()
    const name = newClient.trim().toLowerCase()
    if (!name) return
    try {
      const res = await call(api.POST('/clients', { body: { name } }))
      clients = [...clients, res.client]
      revealed = { name: res.client.name, token: res.token }
      copied = false
      newClient = ''
      addingClient = false
      fieldError.clients = null
    } catch (err) {
      fieldError.clients = errorMessage(err)
    }
  }

  async function rotate(c: Client) {
    try {
      const res = await call(api.POST('/clients/{id}/token', { params: { path: { id: c.id } } }))
      if (c.current) setToken(res.token)
      clients = clients.map((x) => (x.id === c.id ? res.client : x))
      revealed = { name: c.name, token: res.token }
      copied = false
      fieldError.clients = null
    } catch (err) {
      fieldError.clients = errorMessage(err)
    }
  }

  async function setRevoked(c: Client, revoked: boolean) {
    await patchClient(c, { revoked })
  }

  async function patchClient(c: Client, body: { revoked?: boolean; scope?: Client['scope'] }) {
    try {
      const updated = await call(api.PATCH('/clients/{id}', { params: { path: { id: c.id } }, body }))
      clients = clients.map((x) => (x.id === c.id ? updated : x))
      fieldError.clients = null
    } catch (err) {
      fieldError.clients = errorMessage(err)
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      copied = true
    } catch {
      copied = false
    }
  }

  const enter = (e: KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      ;(e.currentTarget as HTMLInputElement).blur()
    }
  }
</script>

<h1 class="page-title">Settings</h1>
<div class="settings">
  {#if error}<p class="error">{error}</p>{/if}

  <section>
    <h2 class="label">connection</h2>
    <div class="row">
      <span class="key">this device</span>
      <span>{current?.name ?? '-'}</span>
    </div>
    {#if dataOnly}
      <div class="row">
        <span class="key">access</span>
        <span class="muted">data only. settings, backups and clients need a full-access token.</span>
      </div>
    {/if}
    <div class="row">
      <span class="key">token</span>
      <div class="line">
        <code class="token">{showToken ? getToken() : '••••••••••••'}</code>
        <button class="muted" onclick={() => (showToken = !showToken)}>{showToken ? 'hide' : 'show'}</button>
        <button class="muted" onclick={() => (replacing = !replacing)}>replace</button>
      </div>
    </div>
    {#if replacing}
      <div class="row">
        <span class="key"></span>
        <input
          class="field wide"
          type="password"
          bind:value={newToken}
          placeholder="paste a token, then enter"
          aria-label="New token"
          onkeydown={(e) => e.key === 'Enter' && replaceToken()}
        />
      </div>
    {/if}
    <div class="row">
      <span class="key"></span>
      <button class="danger" onclick={onSignOut}>sign out</button>
    </div>
  </section>

  {#if !dataOnly}
  <section>
    <div class="head">
      <h2 class="label">clients</h2>
      <button class="plus" onclick={() => (addingClient = true)} aria-label="Add a client">+</button>
    </div>
    {#each clients as c (c.id)}
      <div class={['row', { revoked: c.revoked_at }]}>
        <span class="key name">{c.name}</span>
        <div class="line">
          <span class="muted small">
            {#if c.current}this device{:else if c.revoked_at}revoked {timeAgo(c.revoked_at)}{:else}added {timeAgo(c.created_at)}{/if}
          </span>
          <span class="scope small" {@attach tip('full: everything. data: no settings, backups or clients')}>
            {#each ['full', 'data'] as const as sc, i (sc)}
              {#if i > 0}<span class="muted">/</span>{/if}
              <button class={{ active: c.scope === sc }} disabled={c.current} onclick={() => c.scope !== sc && patchClient(c, { scope: sc })}>{sc}</button>
            {/each}
          </span>
          <button class="muted" onclick={() => rotate(c)} {@attach tip(c.current ? 'this device switches to the new token' : 'the old token stops working')}>new token</button>
          {#if !c.current}
            {#if c.revoked_at}
              <button class="muted" onclick={() => setRevoked(c, false)}>restore</button>
            {:else}
              <button class="muted" onclick={() => setRevoked(c, true)}>revoke</button>
            {/if}
          {/if}
        </div>
      </div>
    {/each}
    {#if addingClient}
      <div class="row">
        <input
          class="field"
          bind:value={newClient}
          placeholder="name, e.g. light-phone"
          aria-label="New client name"
          onkeydown={addClient}
          onblur={() => { if (!newClient.trim()) addingClient = false }}
          {@attach (el) => el.focus()}
        />
      </div>
    {/if}
    {#if revealed}
      <div class="reveal">
        <p class="muted small">token for {revealed.name}. it's shown only this once.</p>
        <div class="line">
          <code class="token">{revealed.token}</code>
          <button class="muted" onclick={() => copy(revealed!.token)}>{copied ? 'copied' : 'copy'}</button>
          <button class="muted" onclick={() => (revealed = null)}>done</button>
        </div>
      </div>
    {/if}
    {#if fieldError.clients}<p class="error">{fieldError.clients}</p>{/if}
  </section>
  {/if}

  {#if settings}
    <section>
      <h2 class="label">backups</h2>
      <div class="row">
        <span class="key">folder</span>
        <input class={['field', 'wide', { invalid: fieldError.dir }]} bind:value={dir} placeholder="/absolute/path (empty = off)" aria-label="Backup folder" onblur={saveDir} onkeydown={enter} />
      </div>
      {#if fieldError.dir}<p class="error indent">{fieldError.dir}</p>{/if}
      <div class="row">
        <span class="key">keep</span>
        <div class="line">
          <input class={['field', 'num', { invalid: fieldError.keep }]} bind:value={keep} inputmode="numeric" aria-label="Backups to keep" onblur={saveKeep} onkeydown={enter} />
          <span class="muted">copies</span>
        </div>
      </div>
      {#if fieldError.keep}<p class="error indent">{fieldError.keep}</p>{/if}
      <div class="row">
        <span class="key">every night at</span>
        <input class="field time" type="time" bind:value={time} aria-label="Backup time" onchange={saveTime} />
      </div>
      {#if fieldError.time}<p class="error indent">{fieldError.time}</p>{/if}
      <div class="row">
        <span class="key">encrypt to</span>
        <div class="line">
          <input class={['field', 'wide', { invalid: fieldError.recipient }]} bind:value={recipient} placeholder="age1… (empty = off)" aria-label="Backup public key" onblur={saveRecipient} onkeydown={enter} />
          <button class={replacingKey ? 'danger' : 'muted'} onmousedown={(e) => e.preventDefault()} onclick={makeKey} onblur={() => (replacingKey = false)}>
            {replacingKey ? 'replace key?' : settings.backup_recipient ? 'new key' : 'make a key'}
          </button>
        </div>
      </div>
      {#if fieldError.recipient}<p class="error indent">{fieldError.recipient}</p>{/if}
      {#if settings.backup_recipient}<p class="muted small indent">older unencrypted backups stay in the folder until they rotate out. delete them yourself to be rid of them sooner.</p>{/if}
      {#if backupKey}
        <div class="reveal indent">
          <p class="small">secret key for backups from now on. shown only this once. keep it somewhere safe, off this computer: without it they can't be opened.</p>
          <div class="line">
            <code class="token">{backupKey}</code>
            <button class="muted" onclick={async () => { await copy(backupKey!); keyCopied = copied; copied = false }}>{keyCopied ? 'copied' : 'copy'}</button>
            <button class="muted" onclick={() => (backupKey = null)}>done</button>
          </div>
        </div>
      {/if}
      <div class="row">
        <span class="key">last</span>
        <div class="last">
          {#if !settings.backup_last_at}
            <span class="muted">never</span>
          {:else if settings.backup_last_error}
            <span class="error">failed {timeAgo(settings.backup_last_at)}: {settings.backup_last_error}</span>
          {:else}
            <span>{timeAgo(settings.backup_last_at)} <span class="muted">· verified</span></span>
            <span class="muted small path">{settings.backup_last_file}</span>
          {/if}
        </div>
      </div>
      <div class="row">
        <span class="key"></span>
        <button onclick={backUpNow} disabled={backingUp || !settings.backup_dir}>{backingUp ? 'backing up…' : 'back up now'}</button>
      </div>
    </section>

    <section>
      <h2 class="label">calendar</h2>
      <div class="row">
        <span class="key">caldav url</span>
        <input class={['field', 'wide', { invalid: fieldError.calUrl }]} bind:value={calUrl} placeholder="-" aria-label="CalDAV calendar address" onblur={saveCalUrl} onkeydown={enter} />
      </div>
      {#if fieldError.calUrl}<p class="error indent">{fieldError.calUrl}</p>{/if}
      <div class="row">
        <span class="key">user</span>
        <input class={['field', 'wide', { invalid: fieldError.calUser }]} bind:value={calUser} placeholder="-" aria-label="CalDAV user" autocomplete="off" onblur={saveCalUser} onkeydown={enter} />
      </div>
      {#if fieldError.calUser}<p class="error indent">{fieldError.calUser}</p>{/if}
      <div class="row">
        <span class="key">password</span>
        <input class={['field', 'wide', { invalid: fieldError.calPassword }]} type="password" bind:value={calPassword} placeholder={settings.caldav_password_set ? 'saved (type to replace)' : '-'} aria-label="CalDAV password" autocomplete="new-password" onblur={saveCalPassword} onkeydown={enter} />
      </div>
      {#if fieldError.calPassword}<p class="error indent">{fieldError.calPassword}</p>{/if}
      <div class="row">
        <span class="key">status</span>
        {#if calStatus === 'off'}<span class="muted">off</span>
        {:else if calStatus === 'checking'}<span class="muted">checking…</span>
        {:else if calStatus === 'ok'}<span>connected</span>
        {:else}<span class="error">{calStatus}</span>{/if}
      </div>
    </section>

    <section>
      <h2 class="label">general</h2>
      <div class="row">
        <span class="key">theme</span>
        <div class="options">
          <button class={{ active: theme === 'dark' }} onclick={() => onTheme('dark')}>dark</button>
          <button class={{ active: theme === 'light' }} onclick={() => onTheme('light')}>light</button>
        </div>
      </div>
      <div class="row">
        <span class="key">header</span>
        <div class="options">
          <button class={{ active: headerAutohide.on }} onclick={() => !headerAutohide.on && headerAutohide.flip()}>auto-hide</button>
          <button class={{ active: !headerAutohide.on }} onclick={() => headerAutohide.on && headerAutohide.flip()}>always show</button>
        </div>
      </div>
      <div class="row">
        <span class="key">accent</span>
        <div class="swatches">
          {#each FRONT_PALETTE as c (c)}
            <button class={['swatch', { active: accent.color === c }]} style:--c={c} onclick={() => setAccent(c)} aria-label="accent {c}"></button>
          {/each}
        </div>
      </div>
      <div class="row">
        <span class="key">timezone</span>
        <input class={['field', 'wide', { invalid: fieldError.zone }]} bind:value={zone} list="zones" aria-label="Timezone" onblur={saveZone} onkeydown={enter} {@attach tip('decides what "today" is')} />
        <datalist id="zones">
          {#each zones as z (z)}<option value={z}></option>{/each}
        </datalist>
      </div>
      {#if fieldError.zone}<p class="error indent">{fieldError.zone}</p>{/if}
    </section>
  {/if}
</div>

<style>
  .page-title { font-size: 2rem; font-weight: 400; margin: 0 0 1rem; }
  .settings { display: flex; flex-direction: column; gap: 2.5rem; max-width: 46rem; }
  section { display: flex; flex-direction: column; gap: 0.8rem; }
  h2 { margin: 0; font-weight: 400; }
  .head { display: flex; justify-content: space-between; align-items: baseline; }
  .plus { color: var(--muted); font-size: 1.1rem; line-height: 1; }
  .plus:hover { color: var(--fg); }
  .row { display: flex; align-items: baseline; gap: 1rem; min-width: 0; }
  .key { flex: 0 0 9rem; color: var(--muted); }
  .key.name { color: var(--fg); }
  .revoked .key.name { color: var(--muted); text-decoration: line-through; }
  .line { display: flex; align-items: baseline; gap: 1rem; flex-wrap: wrap; min-width: 0; }
  .last { display: flex; flex-direction: column; min-width: 0; }
  .path { overflow-wrap: anywhere; }
  .field { padding: 0.2rem 0; border-bottom: 1px solid var(--border-strong); }
  .field:focus { border-bottom-color: var(--fg); }
  .field.invalid { border-bottom-color: var(--danger); }
  .wide { flex: 1; min-width: 0; }
  .num { width: 6rem; }
  .time { width: 9rem; }
  .token { font-family: var(--font-mono); font-size: 0.85rem; overflow-wrap: anywhere; }
  .small { font-size: 0.8rem; }
  .error { color: var(--danger); margin: 0; font-size: 0.85rem; }
  .indent { padding-left: 10rem; }
  .danger { color: var(--danger); }
  .scope { display: inline-flex; gap: 0.3rem; align-items: baseline; }
  .reveal { display: flex; flex-direction: column; gap: 0.3rem; padding: 0.6rem 0; }
  .reveal p { margin: 0; }
  .options { display: flex; gap: 1rem; }
  .swatches { display: flex; gap: 0.6rem; align-self: center; }
  .swatch { width: 1.1rem; height: 1.1rem; border-radius: 50%; padding: 0; background: var(--c); }
  .swatch.active { box-shadow: 0 0 0 2px var(--bg), 0 0 0 3.5px var(--fg); }
  .options button { color: var(--muted); }
  .options button.active { color: var(--fg); text-decoration: underline; text-underline-offset: 0.3em; }
  @media (max-width: 40rem) {
    .row { flex-direction: column; gap: 0.2rem; }
    .key { flex: none; }
    .indent { padding-left: 0; }
  }
</style>
