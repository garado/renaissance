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
