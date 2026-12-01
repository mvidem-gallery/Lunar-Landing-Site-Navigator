import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { createGatewayApp } from './index.mjs';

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

  it('GET /lunar-horizon redirects to /lunar-horizon/ and serves index.html', async () => {
    const redirectRes = await fetch(`${baseUrl}/lunar-horizon`, { redirect: 'manual' });
    assert.equal(redirectRes.status, 302);
    assert.equal(redirectRes.headers.get('location'), '/lunar-horizon/');

    const indexRes = await fetch(`${baseUrl}/lunar-horizon/`);
    assert.equal(indexRes.status, 200);
    const html = await indexRes.text();
    assert.match(html, /<!doctype html/i);
  });

  it('GET /api/unknown-route returns 404 JSON', async () => {
    const res = await fetch(`${baseUrl}/api/unknown-route`);
    assert.equal(res.status, 404);
    const body = await res.json();
    assert.equal(body.ok, false);
    assert.equal(body.error?.code, 'not_found');
  });
});
