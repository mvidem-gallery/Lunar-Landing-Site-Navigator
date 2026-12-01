import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import { createGatewayApp } from './index.mjs';
import { createReportMiddleware } from './services/report/middleware.mjs';
import { resolveLwpRunner } from './services/trajectory/service.mjs';

describe('Unified NASA Lunar API Gateway', () => {
  let server;
  let baseUrl;

  before(async () => {
    server = createGatewayApp();
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address();
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  after(async () => {
    server.dispose?.();
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /api/health returns gateway status and services', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.equal(body.service, 'nasa-lunar-gateway');
    assert.ok(Array.isArray(body.services));
    assert.ok(body.services.includes('trajectory'));
    assert.ok(body.services.includes('report'));
    assert.ok(body.services.includes('lunar-horizon'));
    assert.ok(body.services.includes('datatable'));
    assert.ok(body.services.includes('assets'));
  });

  it('GET /api/openapi.yaml serves the OpenAPI 3.0.3 contract', async () => {
    const res = await fetch(`${baseUrl}/api/openapi.yaml`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.match(text, /^openapi:\s*3\.0\.3/m);
    assert.match(text, /\/api\/trajectory\/catalog:/);
    assert.match(text, /\/api\/mission-report:/);
  });

  it('GET /api/trajectory/catalog returns spaceports/rockets/spacecraft', async () => {
    const res = await fetch(`${baseUrl}/api/trajectory/catalog`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.spaceports));
    assert.ok(Array.isArray(body.rockets));
    assert.ok(Array.isArray(body.spacecraft));
  });

  it('GET /api/trajectory/files returns trajectory file list', async () => {
    const res = await fetch(`${baseUrl}/api/trajectory/files`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.files));
  });

  it('GET /api/trajectory/jobs/:invalidId returns 400 bad_request', async () => {
    const res = await fetch(`${baseUrl}/api/trajectory/jobs/invalid!id`);
    assert.equal(res.status, 400);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error?.code, 'bad_request');
  });

  it('GET /api/mission-report/health responds with worker health', async () => {
    const res = await fetch(`${baseUrl}/api/mission-report/health`);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(typeof body.ok, 'boolean');
    assert.equal(body.submoduleInitialized, true);
  });

  it('POST /api/mission-report generates a report via esbuild bridge', async () => {
    const res = await fetch(`${baseUrl}/api/mission-report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: -89.5, lon: 0.0, landingDate: '2026-11-15', windowDays: 14 }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.ok(body.report && typeof body.report === 'object');
    assert.ok(typeof body.report.headline === 'string' && body.report.headline.length > 0);
    assert.ok(typeof body.report.scoreBadge === 'string' && body.report.scoreBadge.length > 0);
  });

  it('resolveLwpRunner resolves built binary and handles uninitialized submodule', () => {
    const runner = resolveLwpRunner();
    assert.ok(runner, 'Expected resolveLwpRunner() to resolve a runner');
    assert.ok(['env', 'release', 'debug', 'path'].includes(runner.mode));
    assert.ok(fs.existsSync(runner.cmd), `Expected runner binary to exist: ${runner.cmd}`);

    const emptyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nasa-lwp-empty-'));
    try {
      const missingRunner = resolveLwpRunner({ lwpDir: emptyDir, env: {} });
      assert.equal(missingRunner, null);
    } finally {
      fs.rmSync(emptyDir, { recursive: true, force: true });
    }
  });

  it('report middleware returns 503 when report submodule directory is missing', async () => {
    const missingDir = path.join(os.tmpdir(), `nasa-report-missing-${Date.now()}`);
    const mw = createReportMiddleware({ reportRoot: missingDir });
    let statusCode = 0;
    let rawBody = '';
    const req = { method: 'GET', url: '/health' };
    const res = {
      writeHead(status) {
        statusCode = status;
      },
      end(chunk) {
        rawBody = String(chunk || '');
      },
    };
    await mw(req, res);
    mw.dispose();
    assert.equal(statusCode, 503);
    const body = JSON.parse(rawBody);
    assert.match(body.error, /not found/i);
  });

  it('GET /datatable redirects to /datatable/ and serves index.html', async () => {
    const redirectRes = await fetch(`${baseUrl}/datatable`, { redirect: 'manual' });
    assert.equal(redirectRes.status, 302);
    assert.equal(redirectRes.headers.get('location'), '/datatable/');

    const indexRes = await fetch(`${baseUrl}/datatable/`);
    assert.equal(indexRes.status, 200);
    const html = await indexRes.text();
    assert.match(html, /<!doctype html/i);
  });

  it('GET /lunar-horizon/stars-hyg.bin and /api/lunar-horizon/ephemeris work without standalone HTML serving', async () => {
    const starsRes = await fetch(`${baseUrl}/lunar-horizon/stars-hyg.bin`);
    assert.equal(starsRes.status, 200);
    assert.equal(starsRes.headers.get('content-type'), 'application/octet-stream');
    const starsBuf = await starsRes.arrayBuffer();
    assert.ok(starsBuf.byteLength > 0);

    const ephemRes = await fetch(`${baseUrl}/api/lunar-horizon/ephemeris`);
    assert.equal(ephemRes.status, 502);
    const ephemBody = await ephemRes.json();
    assert.match(ephemBody.error, /Check coordinates/i);
  });

  it('GET /api/unknown-route returns 404 JSON', async () => {
    const res = await fetch(`${baseUrl}/api/unknown-route`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error?.code, 'not_found');
  });
});
