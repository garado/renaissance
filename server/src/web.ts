import type { FastifyInstance } from 'fastify';
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';

// serves the built web app (web/dist) next to the api, for production.
// the api stays at the root; /api is stripped by rewriteUrl in app.ts.

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
};

// same as vite.config.ts
const HEADERS = {
  'content-security-policy': "frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export function serveWeb(app: FastifyInstance, dir: string) {
  const root = resolve(dir);

  const find = async (urlPath: string) => {
    const rel = decodeURIComponent(urlPath.split('?')[0]).replace(/^\/+/, '') || 'index.html';
    const file = resolve(root, rel);
    if (file !== root && !file.startsWith(root + sep)) return null;
    const type = TYPES[extname(file)];
    if (!type) return null;
    try {
      if (!(await stat(file)).isFile()) return null;
    } catch {
      return null;
    }
    return { file, type, immutable: rel.startsWith('assets/') };
  };

  // static routes from the spec win over this wildcard, so it only sees paths the api doesn't have
  app.get('/*', async (req, reply) => {
    let found = null;
    try {
      found = await find(req.url);
    } catch {
      // bad percent-encoding
    }
    if (!found) {
      return reply.code(404).send({ error: { code: 'not_found', message: `No route GET ${req.url}` } });
    }
    return reply
      .headers(HEADERS)
      .header('cache-control', found.immutable ? 'public, max-age=31536000, immutable' : 'no-cache')
      .type(found.type)
      .send(await readFile(found.file));
  });
}
