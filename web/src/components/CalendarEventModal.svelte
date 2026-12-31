<script lang="ts">
  import MarkdownField from './MarkdownField.svelte'
  import { api, call } from '../lib/api'
  import { Autosave, watchChanges } from '../lib/autosave.svelte'
  import { errorMessage, isConflict } from '../lib/session.svelte'
  import { localDateOf } from '../lib/dates'
  import { calendarEvents, type CalendarEvent } from '../lib/calendar-events.svelte'
  import { undoState } from '../lib/undo.svelte'
  import { ulid } from '../lib/ulid'
  import Modal from './Modal.svelte'
  import DateInput from './DateInput.svelte'

  type Fields = { title: string; all_day: boolean; start: string; end: string; notes: string }

  let { event, day, onClose }: { event: CalendarEvent | null; day?: string; onClose: () => void } = $props()

  const pad = (n: number) => String(n).padStart(2, '0')
  const timeOf = (iso: string) => {
    const d = new Date(iso)
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`
  }
  const toIso = (date: string, time: string) => new Date(`${date}T${time || '00:00'}`).toISOString()

  // svelte-ignore state_referenced_locally
  const start: CalendarEvent | null = event
  // svelte-ignore state_referenced_locally
  const firstDay = day ?? localDateOf(new Date().toISOString())

  let title = $state(start?.title ?? '')
  let allDay = $state(start?.all_day ?? false)
  let startDate = $state(start ? (start.all_day ? start.start : localDateOf(start.start)) : firstDay)
  let startTime = $state(start && !start.all_day ? timeOf(start.start) : '09:00')
  let endDate = $state(start ? (start.all_day ? start.end : localDateOf(start.end)) : firstDay)
  let endTime = $state(start && !start.all_day ? timeOf(start.end) : '10:00')
  let notes = $state(start?.notes ?? '')
  let base = $state<CalendarEvent | null>(start)
  let error = $state<string | null>(null)
  let deleted = false
  const id = ulid()
  const readOnly = start?.recurring ?? false

  const fields = (): Fields => ({
    title: title.trim(),
    all_day: allDay,
    start: allDay ? startDate : toIso(startDate, startTime),
    end: allDay ? (endDate < startDate ? startDate : endDate) : toIso(endDate, endTime),
    notes,
  })
  let saved: Fields | null = start
    ? { title: start.title, all_day: start.all_day, start: start.start, end: start.end, notes: start.notes }
    : null

  // keep the length when the start moves
  // svelte-ignore state_referenced_locally
  let lastStart = { date: startDate, time: startTime }
  function moveStart() {
    const before = Date.parse(`${lastStart.date}T${allDay ? '00:00' : lastStart.time}`)
    const after = Date.parse(`${startDate}T${allDay ? '00:00' : startTime}`)
    lastStart = { date: startDate, time: startTime }
    if (Number.isNaN(before) || Number.isNaN(after)) return
    const end = new Date(Date.parse(`${endDate}T${allDay ? '00:00' : endTime}`) + after - before)
    endDate = localDateOf(end.toISOString())
    if (!allDay) endTime = `${pad(end.getHours())}:${pad(end.getMinutes())}`
  }

  async function persist(): Promise<string | null | undefined> {
    if (deleted || readOnly) return undefined
    const now = fields()
    if (!now.all_day && Date.parse(now.end) < Date.parse(now.start)) return 'ends before start'
    if (!base) {
      if (!now.title) return undefined
      try {
        base = await call(api.POST('/calendar-events', { body: { id, ...now } }))
        saved = now
        calendarEvents.reload()
        return null
      } catch (err) {
        return errorMessage(err) ?? 'Could not save.'
      }
    }
    const was = saved!
    const changes = Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== was[k as keyof Fields]))
    if (Object.keys(changes).length === 0) return undefined
    const patch = (etag: string) =>
      call(api.PATCH('/calendar-events/{id}', { params: { path: { id: base!.id } }, body: { etag, ...changes } }))
    try {
      try {
        base = await patch(base.etag)
      } catch (err) {
        const latest = (err as { body?: { error?: { details?: { current?: CalendarEvent } } } }).body?.error?.details?.current
        if (!isConflict(err) || !latest) throw err
        base = await patch(latest.etag)
      }
      saved = { ...was, ...changes }
      calendarEvents.reload()
      return null
    } catch (err) {
      return errorMessage(err) ?? 'Could not save.'
    }
  }

  const autosave = new Autosave(persist)
  watchChanges(() => JSON.stringify([title, allDay, startDate, startTime, endDate, endTime, notes]), () => autosave.schedule())

  async function remove() {
    await autosave.flush()
    if (!base) return onClose()
    deleted = true
    const gone = base
    try {
      await call(api.DELETE('/calendar-events/{id}', { params: { path: { id: gone.id }, query: { etag: gone.etag } } }))
      onClose()
      calendarEvents.reload()
      undoState.offer(`Deleted the event "${gone.title}"`, async () => {
        await call(api.POST('/calendar-events', {
          body: { id: ulid(), title: gone.title, all_day: gone.all_day, start: gone.start, end: gone.end, notes: gone.notes },
        }))
        calendarEvents.reload()
      })
    } catch (err) {
      deleted = false
      error = errorMessage(err) ?? 'Could not delete.'
    }
  }
</script>

<Modal label="Edit event" {onClose} {autosave} onDelete={readOnly ? undefined : remove} {error}>
  <div class="heading">
    <span class="label">event</span>
    <input class="field title" bind:value={title} aria-label="Title" placeholder="-" disabled={readOnly} />
  </div>

  {#if readOnly}<p class="muted note">repeating, read-only</p>{/if}

  <div class="row">
    <span class="label">time</span>
    <div class="options">
      <button type="button" class={{ active: !allDay }} onclick={() => (allDay = false)} disabled={readOnly}>timed</button>
      <button type="button" class={{ active: allDay }} onclick={() => (allDay = true)} disabled={readOnly}>all day</button>
    </div>
  </div>

  <div class="row">
    <span class="label">starts</span>
    <span class="when">
      <DateInput bind:value={startDate} onchange={moveStart} disabled={readOnly} label="Start date" />
      {#if !allDay}<input type="time" bind:value={startTime} onchange={moveStart} disabled={readOnly} aria-label="Start time" />{/if}
    </span>
  </div>

  <div class="row">
    <span class="label">ends</span>
    <span class="when">
      <DateInput bind:value={endDate} min={startDate} disabled={readOnly} label="End date" />
      {#if !allDay}<input type="time" bind:value={endTime} disabled={readOnly} aria-label="End time" />{/if}
    </span>
  </div>

  <label class="stack">
    <span class="label">notes</span>
    <MarkdownField bind:value={notes} rows={4} placeholder="-" disabled={readOnly} />
  </label>
</Modal>

<style>
  .note { margin: 0; font-size: 0.85rem; }
  .when { display: inline-flex; gap: 0.75rem; align-items: center; }
  input[type='time'] { font: inherit; color: inherit; background: transparent; border: 0; border-bottom: 1px solid var(--border); padding: 0.1rem 0; }
</style>
