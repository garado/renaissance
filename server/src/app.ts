import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import openapiGlue from 'fastify-openapi-glue';
import { join } from 'node:path';
import type { operations } from './api-types.ts';
import { type Client, clientForToken } from './auth.ts';
import { CalDav, type CalDavConfig } from './caldav.ts';
import type { Db } from './db.ts';
import { ApiError, badRequest } from './errors.ts';
import { type Created, Service, type WriteCtx } from './service.ts';
import type { Clock } from './time.ts';
import { ULID_RE } from './ulid.ts';
import { serveWeb } from './web.ts';

export const SPEC_PATH = join(import.meta.dirname, '..', '..', 'api', 'openapi.yaml');

declare module 'fastify' {
  interface FastifyRequest {
    client: Client | null;
  }
}

type Body<Op extends keyof operations> =
  operations[Op] extends { requestBody: { content: { 'application/json': infer B } } } ? B : never;
type Query<Op extends keyof operations> = NonNullable<operations[Op]['parameters']['query']>;
type Req = FastifyRequest;
type Id = { id: string };

export interface AppOptions {
  db: Db;
  timezone: string;
  clock?: Clock;
  logger?: boolean | object;
  /** run the nightly backup check every minute */
  backups?: boolean;
  caldav?: CalDavConfig | null;
  /** built web app (web/dist) to serve at / */
  webDir?: string | null;
}

export async function buildApp(opts: AppOptions) {
  const app = Fastify({
    logger: opts.logger ?? false,
    ajv: { customOptions: { removeAdditional: false } }, // reject unknown fields
    // the web app calls /api/...; vite strips the prefix in dev, this does it in production
    rewriteUrl: (req) => {
      const url = req.url ?? '/';
      return url === '/api' || url.startsWith('/api/') || url.startsWith('/api?') ? url.slice(4) || '/' : url;
    },
    routerOptions: { maxParamLength: 1000 }, // calendar uri is loooong
  });
  const service = new Service(opts.db, { timezone: opts.timezone, clock: opts.clock, caldav: opts.caldav });

  let caldavCache: { key: string; client: CalDav | null } | null = null;
  const currentCaldav = () => {
    const config = service.caldavConfig();
    const key = JSON.stringify(config);
    if (caldavCache?.key !== key) {
      caldavCache = { key, client: config ? new CalDav(config, () => service.timezone, () => service.clock.now()) : null };
    }
    return caldavCache.client;
  };
  const needCaldav = () => {
    const caldav = currentCaldav();
    if (!caldav) throw badRequest('no calendar set up');
    return caldav;
  };

  app.decorateRequest('client', null);

  const ctx = (req: Req): WriteCtx => {
    const header = req.headers['x-batch-id'];
    const batchId = typeof header === 'string' ? header : null;
    if (batchId !== null && !ULID_RE.test(batchId)) throw badRequest('X-Batch-Id must be a ULID');
    // source comes from the token, not the body
    return { source: req.client!.name, batchId };
  };
  const created = <T>(reply: FastifyReply, r: Created<T>): T => {
    reply.code(r.created ? 201 : 200);
    return r.entity;
  };

  const full = <A extends unknown[], R>(fn: (req: Req, ...rest: A) => Promise<R>) => async (req: Req, ...rest: A): Promise<R> => {
    if (req.client?.scope !== 'full') throw new ApiError('forbidden', 'This client has data access only');
    return fn(req, ...rest);
  };

  const handlers = {
    getHealth: async () => ({
      ok: true, now: service.now(), timezone: service.timezone, today: service.today(),
    }),

    listFronts: async (req: Req) => service.listFronts(req.query as Query<'listFronts'>),
    createFront: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createFront(req.body as Body<'createFront'>, ctx(req))),
    getFront: async (req: Req) => service.getFront((req.params as Id).id),
    updateFront: async (req: Req) =>
      service.updateFront((req.params as Id).id, req.body as Body<'updateFront'>, ctx(req)),

    listCampaigns: async (req: Req) => service.listCampaigns(req.query as Query<'listCampaigns'>),
    createCampaign: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createCampaign(req.body as Body<'createCampaign'>, ctx(req))),
    getCampaign: async (req: Req) => service.getCampaign((req.params as Id).id),
    updateCampaign: async (req: Req) =>
      service.updateCampaign((req.params as Id).id, req.body as Body<'updateCampaign'>, ctx(req)),

    listCampaignGroups: async (req: Req) => service.listCampaignGroups(req.query as Query<'listCampaignGroups'>),
    createCampaignGroup: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createCampaignGroup(req.body as Body<'createCampaignGroup'>, ctx(req))),
    updateCampaignGroup: async (req: Req) =>
      service.updateCampaignGroup((req.params as Id).id, req.body as Body<'updateCampaignGroup'>, ctx(req)),

    listTasks: async (req: Req) => service.listTasks(req.query as Query<'listTasks'>),
    createTask: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createTask(req.body as Body<'createTask'>, ctx(req))),
    getTask: async (req: Req) => service.getTask((req.params as Id).id),
    updateTask: async (req: Req) =>
      service.updateTask((req.params as Id).id, req.body as Body<'updateTask'>, ctx(req)),

    getBoard: async (req: Req) => service.board(req.query as Query<'getBoard'>),
    getSchedule: async (req: Req) => service.schedule(req.query as Query<'getSchedule'>),
    listEvents: async (req: Req) => service.listEvents(req.query as Query<'listEvents'>),
    getTimer: async () => ({ running: service.getTimer(), resumable: service.resumable() }),
    resumeTimer: async (req: Req) => service.resumeTimer(ctx(req)),

    listCounters: async (req: Req) => service.listCounters(req.query as Query<'listCounters'>),
    createCounter: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createCounter(req.body as Body<'createCounter'>, ctx(req))),
    updateCounter: async (req: Req) =>
      service.updateCounter((req.params as Id).id, req.body as Body<'updateCounter'>, ctx(req)),

    listHabits: async (req: Req) => service.listHabits(req.query as Query<'listHabits'>),
    createHabit: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createHabit(req.body as Body<'createHabit'>, ctx(req))),
    updateHabit: async (req: Req) =>
      service.updateHabit((req.params as Id).id, req.body as Body<'updateHabit'>, ctx(req)),
    checkHabit: async (req: Req) => {
      const { id, day } = req.params as { id: string; day: string };
      return service.checkHabit(id, day, ctx(req));
    },
    uncheckHabit: async (req: Req) => {
      const { id, day } = req.params as { id: string; day: string };
      return service.uncheckHabit(id, day, ctx(req));
    },
    skipHabit: async (req: Req) => {
      const { id, day } = req.params as { id: string; day: string };
      return service.skipHabit(id, day, ctx(req));
    },
    unskipHabit: async (req: Req) => {
      const { id, day } = req.params as { id: string; day: string };
      return service.unskipHabit(id, day, ctx(req));
    },

    getSettings: full(async () => service.getSettings()),
    updateSettings: full(async (req: Req) => service.updateSettings(req.body as Body<'updateSettings'>)),
    runBackup: full(async () => service.runBackup()),
    createBackupKey: full(async () => service.createBackupKey()),
    listClients: full(async (req: Req) => service.listClients(req.client!.id)),
    createClient: full(async (req: Req, reply: FastifyReply) => {
      reply.code(201);
      const body = req.body as Body<'createClient'>;
      return service.createClient(body.name, body.scope ?? 'data', req.client!.id);
    }),
    updateClient: full(async (req: Req) =>
      service.updateClient((req.params as Id).id, req.body as Body<'updateClient'>, req.client!.id)),
    rotateClientToken: full(async (req: Req) => service.rotateClientToken((req.params as Id).id, req.client!.id)),
    startTimer: async (req: Req) =>
      service.startTimer(req.body as Body<'startTimer'>, ctx(req)),
    stopTimer: async (req: Req) => service.stopTimer(ctx(req)),
    listWorkLogs: async (req: Req) => service.listWorkLogs(req.query as Query<'listWorkLogs'>),
    createWorkLog: async (req: Req, reply: FastifyReply) =>
      created(reply, service.createWorkLog(req.body as Body<'createWorkLog'>, ctx(req))),
    updateWorkLog: async (req: Req) =>
      service.updateWorkLog((req.params as Id).id, req.body as Body<'updateWorkLog'>, ctx(req)),
    getEventCursor: async () => ({ last_seq: service.lastSeq() }),

    listCalendarEvents: async (req: Req) => {
      const q = req.query as Query<'listCalendarEvents'>;
      const caldav = currentCaldav();
      if (!caldav) return { configured: false, events: [] };
      if (q.from > q.to) throw badRequest('from is after to');
      return { configured: true, events: await caldav.list(q.from, q.to) };
    },
    createCalendarEvent: async (req: Req, reply: FastifyReply) =>
      created(reply, await needCaldav().create(req.body as Body<'createCalendarEvent'>)),
    updateCalendarEvent: async (req: Req) =>
      needCaldav().update((req.params as Id).id, req.body as Body<'updateCalendarEvent'>),
    deleteCalendarEvent: async (req: Req, reply: FastifyReply) => {
      await needCaldav().remove((req.params as Id).id, (req.query as Query<'deleteCalendarEvent'>).etag);
      return reply.code(204).send();
    },
  } satisfies Record<keyof operations, (req: Req, reply: FastifyReply) => Promise<unknown>>;

  const securityHandlers = {
    bearerAuth: async (req: Req) => {
      const match = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '');
      const client = match ? clientForToken(opts.db, match[1]) : null;
      if (!client) throw new ApiError('unauthorized', 'Missing or invalid bearer token');
      req.client = client;
    },
  };

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    if (err instanceof ApiError) {
      return reply.code(err.status).send({ error: { code: err.code, message: err.message, details: err.details } });
    }
    if (err.validation) {
      return reply.code(400).send({ error: { code: 'bad_request', message: err.message, details: err.validation } });
    }
    if (err.statusCode === 401) {
      return reply.code(401).send({ error: { code: 'unauthorized', message: 'Missing or invalid bearer token' } });
    }
    if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      return reply.code(err.statusCode).send({ error: { code: 'bad_request', message: err.message } });
    }
    req.log.error(err);
    return reply.code(500).send({ error: { code: 'internal', message: 'Internal server error' } });
  });

  app.setNotFoundHandler((req, reply) =>
    reply.code(404).send({ error: { code: 'not_found', message: `No route ${req.method} ${req.url}` } }));

  await app.register(openapiGlue, { specification: SPEC_PATH, serviceHandlers: handlers, securityHandlers });
  if (opts.webDir) serveWeb(app, opts.webDir);

  if (opts.backups) {
    const tick = setInterval(async () => {
      if (!service.backupDue()) return;
      try {
        const s = await service.runBackup();
        if (s.backup_last_error) app.log.error(`backup failed: ${s.backup_last_error}`);
        else app.log.info(`backed up to ${s.backup_last_file}`);
      } catch (err) {
        app.log.error(err);
      }
    }, 60_000);
    app.addHook('onClose', async () => clearInterval(tick));
  }
  return app;
}
