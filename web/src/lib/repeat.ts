const UNITS = { d: 'day', w: 'week', m: 'month', y: 'year' } as const
type Unit = keyof typeof UNITS

/** "1w" → "weekly", "2w" → "every 2 weeks" */
export function repeatLabel(value: string): string {
  const m = /^(\d+)([dwmy])$/.exec(value)
  if (!m) return value
  const n = Number(m[1])
  const unit = UNITS[m[2] as Unit]
  if (n === 1) return unit === 'day' ? 'daily' : `${unit}ly`
  return `every ${n} ${unit}s`
}

/** "every 2 weeks", "2 weeks", "2w", "fortnightly", "monthly" → "2w"; null for empty, undefined if not understood */
export function parseRepeat(text: string): string | null | undefined {
  const t = text.trim().toLowerCase().replace(/^every\s*/, '')
  if (!t || t === 'none') return null
  if (t === 'fortnight' || t === 'fortnightly') return '2w'
  const named: Record<string, Unit> = { daily: 'd', weekly: 'w', monthly: 'm', yearly: 'y', annually: 'y', day: 'd', week: 'w', month: 'm', year: 'y' }
  if (named[t]) return `1${named[t]}`
  const m = /^(\d{1,2})\s*(d|days?|w|wks?|weeks?|m|mos?|months?|y|yrs?|years?)$/.exec(t)
  if (!m || Number(m[1]) < 1) return undefined
  return `${Number(m[1])}${m[2][0]}`
}
