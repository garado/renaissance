import { addDays, isValidTimeZone, startOfLocalDay } from './time.ts';

export interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

export interface VEvent {
  props: Prop[];
}

export type When = { date: string } | { at: Date };

export function unfold(text: string): string[] {
  return text.replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n').filter((l) => l !== '');
}

export function parseLine(line: string): Prop {
  let i = 0;
  let quoted = false;
  for (; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (c === ':' && !quoted) break;
  }
  const head = line.slice(0, i);
  const value = line.slice(i + 1);
  const [name, ...rawParams] = head.split(/;(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value };
}

export function formatLine(p: Prop): string {
  const params = Object.entries(p.params).map(([k, v]) => `;${k}=${/[;:,]/.test(v) ? `"${v}"` : v}`).join('');
  return fold(`${p.name}${params}:${p.value}`);
}

export function fold(line: string): string {
  const bytes = new TextEncoder().encode(line);
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let current = '';
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > (out.length === 0 ? 75 : 74)) {
      out.push(current);
      current = '';
      size = 0;
    }
    current += ch;
    size += n;
  }
  out.push(current);
  return out.join('\r\n ');
}

export const unescapeText = (v: string) =>
  v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));

export const escapeText = (v: string) =>
  v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

export function parseCalendar(text: string): { lines: string[]; events: { start: number; end: number; event: VEvent }[] } {
  const lines = unfold(text);
  const events: { start: number; end: number; event: VEvent }[] = [];
  let open = -1;
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const upper = lines[i].toUpperCase();
    if (upper === 'BEGIN:VEVENT') {
      open = i;
      depth = 0;
    } else if (open >= 0 && upper.startsWith('BEGIN:')) {
      depth++;
    } else if (open >= 0 && upper.startsWith('END:') && upper !== 'END:VEVENT') {
      depth--;
    } else if (upper === 'END:VEVENT' && open >= 0) {
      const props = lines.slice(open + 1, i).map(parseLine);
      // drop alarms and other nested components
      const flat: Prop[] = [];
      let nest = 0;
      for (const p of props) {
        if (p.name === 'BEGIN') nest++;
        else if (p.name === 'END') nest--;
        else if (nest === 0) flat.push(p);
      }
      events.push({ start: open, end: i, event: { props: flat } });
      open = -1;
    }
  }
  return { lines, events };
}

export const prop = (e: VEvent, name: string) => e.props.find((p) => p.name === name);

export function parseWhen(p: Prop, zone: string): When | null {
  const v = p.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (date || p.params.VALUE === 'DATE') {
    const d = date ?? /^(\d{4})(\d{2})(\d{2})/.exec(v);
    return d ? { date: `${d[1]}-${d[2]}-${d[3]}` } : null;
  }
  const t = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!t) return null;
  const [, y, mo, d, h, mi, s, z] = t;
  if (z) return { at: new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s)) };
  const tz = p.params.TZID && isValidTimeZone(p.params.TZID) ? p.params.TZID : zone;
  return { at: zonedTime(`${y}-${mo}-${d}`, `${h}:${mi}:${s}`, tz) };
}

export function zonedTime(date: string, time: string, tz: string): Date {
  const [h, m, s] = time.split(':').map(Number);
  return new Date(startOfLocalDay(date, tz).getTime() + ((h * 60 + m) * 60 + s) * 1000);
}

export const icsDate = (date: string) => date.replaceAll('-', '');
export const icsTime = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

export function durationMs(v: string): number {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return 0;
  const [, sign, w, d, h, mi, s] = m;
  const ms = ((((+(w ?? 0) * 7 + +(d ?? 0)) * 24 + +(h ?? 0)) * 60 + +(mi ?? 0)) * 60 + +(s ?? 0)) * 1000;
  return sign === '-' ? -ms : ms;
}

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

// fancier rules than these yield only the first instance
export function expand(start: When, rrule: string, until: Date, zone: string, tzid: string | undefined): When[] {
  const rule = Object.fromEntries(rrule.split(';').map((kv) => kv.split('=') as [string, string]));
  const freq = rule.FREQ;
  const interval = Math.max(1, Number(rule.INTERVAL ?? 1));
  const count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  const ruleUntil = rule.UNTIL ? parseWhen({ name: 'UNTIL', params: {}, value: rule.UNTIL }, zone) : null;
  const end = ruleUntil
    ? Math.min(until.getTime(), 'at' in ruleUntil ? ruleUntil.at.getTime() + 1 : startOfLocalDay(addDays(ruleUntil.date, 1), zone).getTime())
    : until.getTime();
  const fancy = Object.keys(rule).some((k) => !['FREQ', 'INTERVAL', 'COUNT', 'UNTIL', 'BYDAY', 'WKST'].includes(k))
    || (rule.BYDAY && (freq !== 'WEEKLY' || !rule.BYDAY.split(',').every((d: string) => DAYS.includes(d))));
  if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(freq) || fancy) return [start];

  // local wall time, so instances keep their clock time across dst
  const tz = tzid && isValidTimeZone(tzid) ? tzid : zone;
  const allDay = 'date' in start;
  const firstDay = allDay ? start.date : localParts(start.at, tz).date;
  const clock = allDay ? '00:00:00' : localParts(start.at, tz).time;
  const at = (day: string): When => (allDay ? { date: day } : { at: zonedTime(day, clock, tz) });
  const ms = (w: When) => ('at' in w ? w.at.getTime() : startOfLocalDay(w.date, zone).getTime());

  const out: When[] = [];
  const byDay = freq === 'WEEKLY' && rule.BYDAY ? rule.BYDAY.split(',').map((d: string) => DAYS.indexOf(d)) : null;
  for (let n = 0, guard = 0; out.length < count && guard < 5000; n++, guard++) {
    let days: string[];
    if (freq === 'DAILY') days = [addDays(firstDay, n * interval)];
    else if (freq === 'WEEKLY') {
      const weekStart = addDays(firstDay, n * interval * 7);
      days = byDay
        ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).filter((d) => byDay.includes(new Date(`${d}T00:00:00Z`).getUTCDay()))
        : [weekStart];
    } else {
      const [y, m, d] = firstDay.split('-').map(Number);
      const months = freq === 'MONTHLY' ? n * interval : n * interval * 12;
      const target = new Date(Date.UTC(y, m - 1 + months, d));
      // skip months without that day (the 31st), like most clients do
      days = target.getUTCDate() === d ? [target.toISOString().slice(0, 10)] : [];
    }
    let past = false;
    for (const day of days) {
      if (day < firstDay) continue;
      const w = at(day);
      if (ms(w) >= end) {
        past = true;
        break;
      }
      out.push(w);
      if (out.length >= count) break;
    }
    if (past) break;
  }
  return out;
}

function localParts(d: Date, tz: string): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get('year')}-${get('month')}-${get('day')}`, time: `${get('hour')}:${get('minute')}:${get('second')}` };
}
