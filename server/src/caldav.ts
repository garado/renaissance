import { ApiError, badRequest, notFound } from './errors.ts';
import {
  durationMs, escapeText, expand, fold, formatLine, icsDate, icsTime, parseCalendar, parseLine, parseWhen, prop,
  unescapeText, type Prop, type VEvent, type When,
} from './ical.ts';
import { addDays, startOfLocalDay } from './time.ts';
import { ulid } from './ulid.ts';

export interface CalDavConfig {
  url: string;
  user?: string;
  password?: string;
}

export interface CalendarEvent {
  id: string;
  etag: string;
  title: string;
  all_day: boolean;
  start: string;
  end: string;
  notes: string;
  recurring: boolean;
}

export interface CalendarEventInput {
  id?: string;
  title?: string;
  all_day?: boolean;
  start?: string;
  end?: string;
  notes?: string;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const OWNED = new Set(['DTSTART', 'DTEND', 'DURATION', 'SUMMARY', 'DESCRIPTION', 'DTSTAMP', 'LAST-MODIFIED', 'SEQUENCE']);

const encodeId = (href: string) => Buffer.from(href).toString('base64url');

function decodeId(id: string): string {
  if (id.includes('~')) throw badRequest('repeating events are read-only');
  return Buffer.from(id, 'base64url').toString();
}

const xmlText = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

function multistatus(xml: string): { href: string; etag: string; data: string }[] {
  const out: { href: string; etag: string; data: string }[] = [];
  for (const chunk of xml.split(/<(?:[\w-]+:)?response[\s>]/).slice(1)) {
    const href = /<(?:[\w-]+:)?href>([^<]*)</.exec(chunk)?.[1];
    const etag = /<(?:[\w-]+:)?getetag[^>]*>([^<]*)</.exec(chunk)?.[1];
    const data = /<(?:[\w-]+:)?calendar-data[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?calendar-data>/.exec(chunk)?.[1];
    if (href && data) out.push({ href: xmlText(href.trim()), etag: xmlText(etag?.trim() ?? ''), data: xmlText(data) });
  }
  return out;
}

export class CalDav {
  readonly #base: URL;
  readonly #auth: string | null;
  readonly #zone: () => string;
  readonly #now: () => Date;

  constructor(config: CalDavConfig, zone: () => string, now: () => Date = () => new Date()) {
    this.#base = new URL(config.url.endsWith('/') ? config.url : `${config.url}/`);
    this.#auth = config.user ? `Basic ${Buffer.from(`${config.user}:${config.password ?? ''}`).toString('base64')}` : null;
    this.#zone = zone;
    this.#now = now;
  }

  async #request(method: string, href: string, init: { body?: string; headers?: Record<string, string> } = {}): Promise<Response> {
    const headers: Record<string, string> = { ...init.headers };
    if (this.#auth) headers.authorization = this.#auth;
    let res: Response;
    try {
      res = await fetch(new URL(href, this.#base), { method, headers, body: init.body, signal: AbortSignal.timeout(15_000) });
    } catch (err) {
      throw new ApiError('bad_gateway', 'calendar server unreachable');
    }
    if (res.status === 401 || res.status === 403) throw new ApiError('bad_gateway', 'login failed');
    if (res.status >= 500) throw new ApiError('bad_gateway', `calendar server error ${res.status}`);
    return res;
  }

  async list(from: string, to: string): Promise<CalendarEvent[]> {
    const zone = this.#zone();
    const lo = startOfLocalDay(from, zone);
    const hi = startOfLocalDay(addDays(to, 1), zone);
    const body = `<?xml version="1.0" encoding="utf-8"?>
<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav">
  <D:prop><D:getetag/><C:calendar-data/></D:prop>
  <C:filter><C:comp-filter name="VCALENDAR"><C:comp-filter name="VEVENT">
    <C:time-range start="${icsTime(lo)}" end="${icsTime(hi)}"/>
  </C:comp-filter></C:comp-filter></C:filter>
</C:calendar-query>`;
    const res = await this.#request('REPORT', this.#base.pathname, {
      body, headers: { depth: '1', 'content-type': 'application/xml; charset=utf-8' },
    });
    if (res.status !== 207) throw new ApiError('bad_gateway', `calendar query failed (${res.status})`);
    const out: CalendarEvent[] = [];
    for (const r of multistatus(await res.text())) out.push(...this.#instances(r.href, r.etag, r.data, lo, hi));
    return out.sort((a, b) => this.#startMs(a) - this.#startMs(b) || a.title.localeCompare(b.title));
  }

  #startMs(e: CalendarEvent): number {
    return e.all_day ? startOfLocalDay(e.start, this.#zone()).getTime() : Date.parse(e.start);
  }

  #instances(href: string, etag: string, ics: string, lo: Date, hi: Date): CalendarEvent[] {
    const zone = this.#zone();
    const { events } = parseCalendar(ics);
    const ms = (w: When) => ('at' in w ? w.at.getTime() : startOfLocalDay(w.date, zone).getTime());
    const key = (w: When) => ('at' in w ? icsTime(w.at) : icsDate(w.date));
    const out: CalendarEvent[] = [];
    const overrides = new Set<string>();
    for (const { event } of events) {
      const rid = prop(event, 'RECURRENCE-ID');
      const w = rid && parseWhen(rid, zone);
      if (w) overrides.add(key(w));
    }
    for (const { event } of events) {
      const span = this.#span(event);
      if (!span) continue;
      const isOverride = Boolean(prop(event, 'RECURRENCE-ID'));
      const rrule = prop(event, 'RRULE');
      let starts: When[] = [span.start];
      if (rrule && !isOverride) {
        const excluded = new Set(event.props.filter((p) => p.name === 'EXDATE')
          .flatMap((p) => p.value.split(',').map((v) => parseWhen({ ...p, value: v }, zone)))
          .filter((x): x is When => x !== null).map(key));
        starts = expand(span.start, rrule.value, hi, zone, prop(event, 'DTSTART')?.params.TZID)
          .filter((s) => !excluded.has(key(s)) && !overrides.has(key(s)));
      }
      for (const s of starts) {
        const end = this.#shift(span.end, ms(s) - ms(span.start), s);
        const startMs = ms(s);
        const endMs = ms(end);
        if (!(startMs < hi.getTime() && (endMs > lo.getTime() || (endMs === startMs && startMs >= lo.getTime())))) continue;
        const recurring = Boolean(rrule) || isOverride;
        out.push(this.#toJson(event, href, etag, s, end, recurring ? `~${key(s)}` : ''));
      }
    }
    return out;
  }

  #shift(end: When, delta: number, start: When): When {
    if ('date' in end && 'date' in start) {
      const days = Math.round(delta / 86_400_000);
      return { date: addDays(end.date, days) };
    }
    if ('at' in end) return { at: new Date(end.at.getTime() + delta) };
    return end;
  }

  #span(event: VEvent): { start: When; end: When } | null {
    const zone = this.#zone();
    const dtstart = prop(event, 'DTSTART');
    const start = dtstart && parseWhen(dtstart, zone);
    if (!start) return null;
    const dtend = prop(event, 'DTEND');
    const duration = prop(event, 'DURATION');
    let end = dtend ? parseWhen(dtend, zone) : null;
    if (!end && duration) {
      const d = durationMs(duration.value);
      end = 'date' in start ? { date: addDays(start.date, Math.max(1, Math.round(d / 86_400_000))) } : { at: new Date(start.at.getTime() + d) };
    }
    if (!end) end = 'date' in start ? { date: addDays(start.date, 1) } : start;
    return { start, end };
  }

  #toJson(event: VEvent, href: string, etag: string, start: When, end: When, suffix: string): CalendarEvent {
    const allDay = 'date' in start;
    return {
      id: encodeId(href) + suffix,
      etag,
      title: unescapeText(prop(event, 'SUMMARY')?.value ?? ''),
      all_day: allDay,
      start: 'date' in start ? start.date : start.at.toISOString(),
      // all-day ends are exclusive in ical, inclusive here
      end: 'date' in start
        ? ('date' in end ? (addDays(end.date, -1) < start.date ? start.date : addDays(end.date, -1)) : start.date)
        : ('at' in end ? end.at.toISOString() : start.at.toISOString()),
      notes: unescapeText(prop(event, 'DESCRIPTION')?.value ?? ''),
      recurring: Boolean(suffix),
    };
  }

  async #fetchOne(href: string): Promise<{ ics: string; etag: string } | null> {
    const res = await this.#request('GET', href);
    if (res.status === 404 || res.status === 410) return null;
    if (!res.ok) throw new ApiError('bad_gateway', `calendar server error ${res.status}`);
    return { ics: await res.text(), etag: res.headers.get('etag') ?? '' };
  }

  #single(href: string, etag: string, ics: string): CalendarEvent {
    const master = parseCalendar(ics).events.find(({ event }) => !prop(event, 'RECURRENCE-ID'))?.event;
    const span = master && this.#span(master);
    if (!master || !span) throw new ApiError('bad_gateway', 'event has no start');
    return this.#toJson(master, href, etag, span.start, span.end, prop(master, 'RRULE') ? '~' : '');
  }

  async get(id: string): Promise<CalendarEvent> {
    const href = decodeId(id);
    const found = await this.#fetchOne(href);
    if (!found) throw notFound('Calendar event', id);
    return this.#single(href, found.etag, found.ics);
  }

  #validate(e: { title: string; all_day: boolean; start: string; end: string }): void {
    if (e.all_day) {
      if (!DATE_RE.test(e.start) || !DATE_RE.test(e.end)) throw badRequest('all-day events need dates (YYYY-MM-DD)');
    } else if (DATE_RE.test(e.start) || DATE_RE.test(e.end) || Number.isNaN(Date.parse(e.start)) || Number.isNaN(Date.parse(e.end))) {
      throw badRequest('timed events need date-times');
    }
    if (e.all_day ? e.end < e.start : Date.parse(e.end) < Date.parse(e.start)) throw badRequest('end is before start');
  }

  #owned(e: { title: string; all_day: boolean; start: string; end: string; notes: string }, sequence: number): Prop[] {
    const when = (name: string, v: string, exclusiveEnd: boolean): Prop => (e.all_day
      ? { name, params: { VALUE: 'DATE' }, value: icsDate(exclusiveEnd ? addDays(v, 1) : v) }
      : { name, params: {}, value: icsTime(new Date(v)) });
    const now = icsTime(this.#now());
    return [
      { name: 'DTSTAMP', params: {}, value: now },
      { name: 'LAST-MODIFIED', params: {}, value: now },
      { name: 'SEQUENCE', params: {}, value: String(sequence) },
      when('DTSTART', e.start, false),
      when('DTEND', e.end, true),
      { name: 'SUMMARY', params: {}, value: escapeText(e.title) },
      ...(e.notes ? [{ name: 'DESCRIPTION', params: {}, value: escapeText(e.notes) }] : []),
    ];
  }

  async create(input: CalendarEventInput): Promise<{ entity: CalendarEvent; created: boolean }> {
    const uid = input.id ?? ulid();
    const href = `${this.#base.pathname}${uid}.ics`;
    const existing = await this.#fetchOne(href);
    if (existing) return { entity: this.#single(href, existing.etag, existing.ics), created: false };
    const e = {
      title: input.title ?? '', all_day: input.all_day ?? false, start: input.start ?? '', end: input.end ?? input.start ?? '', notes: input.notes ?? '',
    };
    this.#validate(e);
    const ics = [
      'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//renaissance//EN', 'BEGIN:VEVENT', `UID:${uid}`,
      ...this.#owned(e, 0).map(formatLine), 'END:VEVENT', 'END:VCALENDAR', '',
    ].join('\r\n');
    const res = await this.#request('PUT', href, { body: ics, headers: { 'content-type': 'text/calendar; charset=utf-8', 'if-none-match': '*' } });
    if (res.status === 412) return { entity: await this.get(encodeId(href)), created: false };
    if (!res.ok) throw new ApiError('bad_gateway', `create failed (${res.status})`);
    return { entity: await this.get(encodeId(href)), created: true };
  }

  async update(id: string, patch: CalendarEventInput & { etag: string }): Promise<CalendarEvent> {
    const href = decodeId(id);
    const found = await this.#fetchOne(href);
    if (!found) throw notFound('Calendar event', id);
    const current = this.#single(href, found.etag, found.ics);
    if (current.recurring) throw badRequest('repeating events are read-only');
    if (patch.etag !== found.etag) {
      throw new ApiError('version_conflict', 'changed elsewhere', { current });
    }
    const next = {
      title: patch.title ?? current.title,
      all_day: patch.all_day ?? current.all_day,
      start: patch.start ?? current.start,
      end: patch.end ?? current.end,
      notes: patch.notes ?? current.notes,
    };
    this.#validate(next);
    const { lines, events } = parseCalendar(found.ics);
    const target = events.find(({ event }) => !prop(event, 'RECURRENCE-ID'))!;
    const sequence = Number(prop(target.event, 'SEQUENCE')?.value ?? 0) + 1;
    const body: string[] = [];
    let depth = 0;
    for (const line of lines.slice(target.start + 1, target.end)) {
      const p = parseLine(line);
      if (p.name === 'BEGIN') depth++;
      if (depth > 0 || !OWNED.has(p.name)) body.push(line);
      if (p.name === 'END') depth--;
    }
    const rewritten = [
      ...lines.slice(0, target.start + 1).map(fold), ...body.map(fold), ...this.#owned(next, sequence).map(formatLine), ...lines.slice(target.end).map(fold),
    ];
    const res = await this.#request('PUT', href, {
      body: `${rewritten.join('\r\n')}\r\n`,
      headers: { 'content-type': 'text/calendar; charset=utf-8', 'if-match': found.etag },
    });
    if (res.status === 412) throw new ApiError('version_conflict', 'changed elsewhere', { current: await this.get(id) });
    if (!res.ok) throw new ApiError('bad_gateway', `edit failed (${res.status})`);
    return this.get(id);
  }

  async remove(id: string, etag: string): Promise<void> {
    const href = decodeId(id);
    const res = await this.#request('DELETE', href, { headers: { 'if-match': etag } });
    if (res.status === 404 || res.status === 410) throw notFound('Calendar event', id);
    if (res.status === 412) throw new ApiError('version_conflict', 'changed elsewhere', { current: await this.get(id) });
    if (!res.ok) throw new ApiError('bad_gateway', `delete failed (${res.status})`);
  }
}
