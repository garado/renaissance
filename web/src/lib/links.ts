import type { Campaign, Task } from './api'
import { store } from './store.svelte'

export function blockersTip(t: Task | Campaign): string | null {
  if (!t.blocked) return null
  const open = t.blocked_by.map((id) => store.task(id)).filter((b): b is Task => !!b && (b.status === 'todo' || b.status === 'started'))
  if (!open.length) return null
  return `blocked by\n${open.map((b) => (b.sensitive ? 'a task' : b.title)).join('\n')}`
}
