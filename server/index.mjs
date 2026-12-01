import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { PROXY_CONFIG } from '../src/config/constants.js';
import { createGdriveMiddleware, gdriveAssetsPlugin } from './services/assets/middleware.mjs';
import { createDatatableMiddleware, datatablePlugin } from './services/datatable/middleware.mjs';
import {
  createLunarHorizonMiddleware,
  lunarHorizonPlugin,
} from './services/lunar-horizon/middleware.mjs';
import { createReportMiddleware, reportServicePlugin } from './services/report/middleware.mjs';
import {
  createTrajectoryMiddleware,
  trajectoryServicePlugin,
} from './services/trajectory/middleware.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PROJECT_ROOT = path.resolve(__dirname, '..');
const OPENAPI_PATH = path.join(PROJECT_ROOT, '.agents', 'contracts', 'openapi.yaml');
const PUBLIC_DIR = path.join(PROJECT_ROOT, 'public');
const DIST_DIR = path.join(PROJECT_ROOT, 'dist');

const STATIC_MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.yaml': 'application/yaml; charset=utf-8',
  '.yml': 'application/yaml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.bin': 'application/octet-stream',
  '.packed': 'application/octet-stream',
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(JSON.stringify(payload));
}

function stripMountPrefix(req, prefix) {
  const rawUrl = req.url || '/';
  const qIdx = rawUrl.indexOf('?');
  const pathname = qIdx >= 0 ? rawUrl.slice(0, qIdx) : rawUrl;
  const search = qIdx >= 0 ? rawUrl.slice(qIdx) : '';
  const stripped = pathname.slice(prefix.length) || '/';
  return `${stripped.startsWith('/') ? stripped : `/${stripped}`}${search}`;
}

function invokeMountedMiddleware(middleware, req, res, prefix, rewriteFn = null) {
  return new Promise((resolve, reject) => {
    const prevUrl = req.url;
    const prevOriginalUrl = req.originalUrl;
    req.originalUrl = prevOriginalUrl || prevUrl;
    req.url = rewriteFn ? rewriteFn(prevUrl) : stripMountPrefix(req, prefix);

    let settled = false;
    const finish = (handled, err = null) => {
      if (settled) return;
      settled = true;
      req.url = prevUrl;
      req.originalUrl = prevOriginalUrl;
      if (err) reject(err);
      else resolve(handled);
    };

    res.once('finish', () => finish(true));
    res.once('close', () => finish(true));

    Promise.resolve(
      middleware(req, res, (err) => {
        finish(false, err || null);
      })
    ).catch((err) => finish(false, err));
  });
}

async function proxyHttpRequest(req, res, targetBase, rewritePathFn) {
  const url = new URL(req.url || '/', 'http://localhost');
  const rewrittenPath = rewritePathFn(url.pathname) + url.search;
  const targetUrl = new URL(rewrittenPath, targetBase);

  const method = (req.method || 'GET').toUpperCase();
  const headers = { ...req.headers, host: targetUrl.host };
  delete headers['content-length'];

  const chunks = [];
  if (method !== 'GET' && method !== 'HEAD') {
    for await (const chunk of req) {
      chunks.push(chunk);
    }
  }

  const upstream = await fetch(targetUrl, {
    method,
    headers,
    body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
    signal: AbortSignal.timeout(30_000),
  });

  const outHeaders = {};
  upstream.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'transfer-encoding') return;
    outHeaders[key] = value;
  });

  res.writeHead(upstream.status, outHeaders);
  if (method === 'HEAD' || upstream.status === 204 || upstream.status === 304) {
    res.end();
    return;
  }
  const buf = Buffer.from(await upstream.arrayBuffer());
  res.end(buf);
}

function tryServeStaticFile(baseDir, pathname, res) {
  if (!baseDir || !fs.existsSync(baseDir)) return false;
  const rel = pathname.replace(/^\/+/, '');
  if (!rel || rel.includes('..')) return false;

  const candidate = path.resolve(baseDir, rel);
  if (!candidate.startsWith(path.resolve(baseDir))) return false;
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return false;

  const ext = path.extname(candidate).toLowerCase();
  res.writeHead(200, {
    'Content-Type': STATIC_MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(candidate).pipe(res);
  return true;
}

/**
 * Returns the unified set of Vite plugins backed by server/services/ middlewares.
 */
export function createGatewayVitePlugins() {
  return [
    gdriveAssetsPlugin(),
    lunarHorizonPlugin(),
    trajectoryServicePlugin(),
    reportServicePlugin(),
    datatablePlugin(),
  ];
}

/**
 * Creates the standalone Node.js HTTP API gateway server.
 */
export function createGatewayApp({
  trajectoryOptions = {},
  reportOptions = {},
  lunarHorizonOptions = {},
  datatableOptions = {},
} = {}) {
  const gdriveMiddleware = createGdriveMiddleware();
  const trajectoryMiddleware = createTrajectoryMiddleware(trajectoryOptions);
  const reportMiddleware = createReportMiddleware(reportOptions);
  const lunarHorizonMiddleware = createLunarHorizonMiddleware(lunarHorizonOptions);
  const datatableMiddleware = createDatatableMiddleware(datatableOptions);

  const server = http.createServer(async (req, res) => {
    try {
      const method = (req.method || 'GET').toUpperCase();
      const url = new URL(req.url || '/', 'http://localhost');
      const pathname = decodeURIComponent(url.pathname);

      if (method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, {
          ok: true,
          service: 'nasa-lunar-gateway',
          timestamp: new Date().toISOString(),
          services: ['assets', 'lunar-horizon', 'trajectory', 'report', 'datatable', 'proxies'],
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/openapi.yaml') {
        if (!fs.existsSync(OPENAPI_PATH)) {
          sendJson(res, 404, { ok: false, error: { code: 'not_found', message: 'OpenAPI contract not found' } });
          return;
        }
        const spec = await fs.promises.readFile(OPENAPI_PATH, 'utf8');
        res.writeHead(200, {
          'Content-Type': 'application/yaml; charset=utf-8',
          'Cache-Control': 'no-cache',
        });
        res.end(spec);
        return;
      }

      if (pathname === '/api/trajectory' || pathname.startsWith('/api/trajectory/')) {
        const handled = await invokeMountedMiddleware(trajectoryMiddleware, req, res, '/api/trajectory');
        if (handled || res.writableEnded) return;
      }

      if (pathname === '/api/mission-report' || pathname.startsWith('/api/mission-report/')) {
        const handled = await invokeMountedMiddleware(reportMiddleware, req, res, '/api/mission-report');
        if (handled || res.writableEnded) return;
      }

      if (pathname.startsWith('/api/lunar-horizon/')) {
        const handled = await invokeMountedMiddleware(
          lunarHorizonMiddleware,
          req,
          res,
          '/api/lunar-horizon',
          (rawUrl) => `/api${stripMountPrefix({ url: rawUrl }, '/api/lunar-horizon')}`
        );
        if (handled || res.writableEnded) return;
      }

      if (pathname === '/lunar-horizon' || pathname.startsWith('/lunar-horizon/')) {
        const handled = await invokeMountedMiddleware(lunarHorizonMiddleware, req, res, '/lunar-horizon');
        if (handled || res.writableEnded) return;
      }

      if (pathname === '/datatable' || pathname.startsWith('/datatable/')) {
        const handled = await invokeMountedMiddleware(datatableMiddleware, req, res, '/datatable');
        if (handled || res.writableEnded) return;
      }

      if (pathname.startsWith(PROXY_CONFIG.OPM_TILES_PATH)) {
        await proxyHttpRequest(req, res, PROXY_CONFIG.OPM_TILES_TARGET, (p) =>
          p.replace(new RegExp(`^${PROXY_CONFIG.OPM_TILES_PATH}`), '')
        );
        return;
      }

      if (pathname.startsWith(PROXY_CONFIG.HORIZONS_API_PATH)) {
        await proxyHttpRequest(req, res, PROXY_CONFIG.HORIZONS_API_TARGET, (p) =>
          p.replace(
            new RegExp(`^${PROXY_CONFIG.HORIZONS_API_PATH}`),
            PROXY_CONFIG.HORIZONS_API_REWRITE_PATH
          )
        );
        return;
      }

      const gdriveHandled = await invokeMountedMiddleware(gdriveMiddleware, req, res, '', (u) => u);
      if (gdriveHandled || res.writableEnded) return;

      if (method === 'GET' || method === 'HEAD') {
        if (tryServeStaticFile(PUBLIC_DIR, pathname, res)) return;
        if (tryServeStaticFile(DIST_DIR, pathname, res)) return;
        if (!pathname.startsWith('/api/') && tryServeStaticFile(DIST_DIR, '/index.html', res)) return;
      }

      sendJson(res, 404, {
        ok: false,
        error: { code: 'not_found', message: `Route not found: ${method} ${pathname}` },
      });
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, err?.statusCode || 500, {
          ok: false,
          error: { code: err?.code || 'internal', message: err?.message || 'Gateway error' },
        });
      } else if (!res.writableEnded) {
        res.end();
      }
    }
  });

  server.dispose = () => {
    reportMiddleware.dispose?.();
  };

  return server;
}

/**
 * Starts the unified Node.js API gateway on the configured host/port.
 */
export async function startGatewayServer({
  port = Number(process.env.PORT || 3001),
  host = process.env.HOST || '127.0.0.1',
  ...options
} = {}) {
  const server = createGatewayApp(options);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });

  const shutdown = () => {
    server.dispose?.();
    server.close(() => process.exit(0));
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  return server;
}

const isMainModule =
  Boolean(process.argv[1]) && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  startGatewayServer()
    .then((server) => {
      const addr = server.address();
      const bind = typeof addr === 'string' ? addr : `http://${addr.address}:${addr.port}`;
      console.log(`[nasa-lunar-gateway] Listening on ${bind}`);
    })
    .catch((err) => {
      console.error('[nasa-lunar-gateway] Failed to start:', err);
      process.exit(1);
    });
}
