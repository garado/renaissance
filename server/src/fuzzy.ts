// fuzzy dates: 2027, 2027-Q2, 2027-04, 2027-W04 (ISO week), 2027-04-15

export type Precision = 'year' | 'quarter' | 'month' | 'week' | 'day';

export interface Period {
  precision: Precision;
  start: string; // YYYY-MM-DD, first day
  end: string; // YYYY-MM-DD, last day
}

const RE = /^(\d{4})(?:-(?:Q([1-4])|W(\d{2})|(\d{2})(?:-(\d{2}))?))?$/;
const DAY = 86_400_000;

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function period(value: string): Period | null {
  const m = RE.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const [, , q, w, mo, d] = m;
  if (q) {
    const first = (Number(q) - 1) * 3;
    return { precision: 'quarter', start: iso(Date.UTC(y, first, 1)), end: iso(Date.UTC(y, first + 3, 0)) };
  }
  if (w) {
    const week = Number(w);
    const jan4 = Date.UTC(y, 0, 4);
    const monday = jan4 - ((new Date(jan4).getUTCDay() + 6) % 7) * DAY + (week - 1) * 7 * DAY;
    // a week belongs to the year that holds its thursday
    if (week < 1 || new Date(monday + 3 * DAY).getUTCFullYear() !== y) return null;
    return { precision: 'week', start: iso(monday), end: iso(monday + 6 * DAY) };
  }
  if (mo) {
    const month = Number(mo);
    if (month < 1 || month > 12) return null;
    if (d) {
      const ms = Date.UTC(y, month - 1, Number(d));
      if (iso(ms) !== value) return null;
      return { precision: 'day', start: value, end: value };
    }
    return { precision: 'month', start: iso(Date.UTC(y, month - 1, 1)), end: iso(Date.UTC(y, month, 0)) };
  }
  return { precision: 'year', start: `${y}-01-01`, end: `${y}-12-31` };
}

export type Unit = 'd' | 'w' | 'm' | 'y';

/** "2w" → { n: 2, unit: 'w' } */
export function parseRepeat(repeat: string): { n: number; unit: Unit } | null {
  const m = /^([1-9][0-9]?)([dwmy])$/.exec(repeat);
  return m ? { n: Number(m[1]), unit: m[2] as Unit } : null;
}

export function addInterval(day: string, n: number, unit: Unit): string {
  const [y, mo, d] = day.split('-').map(Number);
  if (unit === 'd' || unit === 'w') return iso(Date.UTC(y, mo - 1, d) + n * (unit === 'w' ? 7 : 1) * DAY);
  const months = unit === 'm' ? n : n * 12;
  // clamp to the month's last day: 31 jan + 1m = 28 feb
  const last = new Date(Date.UTC(y, mo - 1 + months + 1, 0)).getUTCDate();
  return iso(Date.UTC(y, mo - 1 + months, Math.min(d, last)));
}

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
}

/** the period at this precision that holds the day */
export function atPrecision(day: string, precision: Precision): string {
  const y = day.slice(0, 4);
  switch (precision) {
    case 'year': return y;
    case 'quarter': return `${y}-Q${Math.floor((Number(day.slice(5, 7)) - 1) / 3) + 1}`;
    case 'month': return day.slice(0, 7);
    case 'week': {
      const ms = Date.parse(`${day}T00:00:00Z`);
      const thursday = ms + (3 - ((new Date(ms).getUTCDay() + 6) % 7)) * DAY;
      const wy = new Date(thursday).getUTCFullYear();
      const week = Math.floor((thursday - Date.UTC(wy, 0, 1)) / (7 * DAY)) + 1;
      return `${wy}-W${String(week).padStart(2, '0')}`;
    }
    default: return day;
  }
}

/** moves a fuzzy date on by the interval, to a later period of the same precision */
export function shiftFuzzy(value: string, n: number, unit: Unit): string {
  const p = period(value)!;
  let day = p.start;
  for (let i = 0; i < 1000; i++) {
    day = addInterval(day, n, unit);
    const next = atPrecision(day, p.precision);
    if (next !== value) return next;
  }
  return value;
}

const LEAD: Record<Precision, [number, Unit]> = { day: [1, 'w'], week: [1, 'w'], month: [1, 'm'], quarter: [3, 'm'], year: [1, 'y'] };

/** a task scheduled for this is deferred until one period before it (a week for days) */
export function wakeOn(scheduled: string): string | null {
  const p = period(scheduled);
  if (!p) return null;
  const [n, unit] = LEAD[p.precision];
  return addInterval(p.start, -n, unit);
}
