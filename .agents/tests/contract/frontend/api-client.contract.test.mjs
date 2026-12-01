import { afterEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ApiError,
  buildUrl,
  clearTrajectoryApiCache,
  fetchHorizonsProxy,
  fetchTrajectoryAsset,
  generateMissionReport,
  generateMissionTrajectory,
  getGatewayHealth,
  getLunarHorizonEphemeris,
  getLunarHorizonImagery,
  getLunarHorizonTerrainDetail,
  getMissionReportHealth,
  getOpenApiSpec,
  getTrajectoryCatalog,
  getTrajectoryJobResult,
  getTrajectoryJobStatus,
  listTrajectoryFiles,
  submitTrajectoryJob,
} from '../../../../src/api/index.js';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
  clearTrajectoryApiCache();
});

function mockJsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('Frontend API Client Consumer Contract', () => {
  it('buildUrl encodes query params and omits nullish/empty values', () => {
    const url = buildUrl('/api/lunar-horizon/ephemeris', {
      lat: -89.5,
      lon: 0,
      start: '2026-11-15',
      stop: null,
      step: undefined,
      empty: '',
    });
    assert.equal(url, '/api/lunar-horizon/ephemeris?lat=-89.5&lon=0&start=2026-11-15');
  });

  it('getGatewayHealth calls GET /api/health and returns GatewayHealthResponse', async () => {
    let requestedUrl = null;
    globalThis.fetch = async (url) => {
      requestedUrl = url;
      return mockJsonResponse({
        ok: true,
        service: 'nasa-lunar-gateway',
        timestamp: '2026-12-01T14:00:00.000Z',
        services: ['trajectory', 'report', 'lunar-horizon', 'datatable', 'assets'],
      });
    };

    const health = await getGatewayHealth();
    assert.equal(requestedUrl, '/api/health');
    assert.equal(health.ok, true);
    assert.deepEqual(health.services, ['trajectory', 'report', 'lunar-horizon', 'datatable', 'assets']);
  });

  it('getOpenApiSpec calls GET /api/openapi.yaml and returns YAML text', async () => {
    globalThis.fetch = async (url) => {
      assert.equal(url, '/api/openapi.yaml');
      return new Response('openapi: 3.0.3\n', { status: 200 });
    };

    const yaml = await getOpenApiSpec();
    assert.match(yaml, /^openapi: 3\.0\.3/);
  });

  it('normalizes GatewayErrorResponse into ApiError', async () => {
    globalThis.fetch = async () =>
      mockJsonResponse(
        { ok: false, error: { code: 'bad_request', message: 'Invalid job ID' } },
        400
      );

    await assert.rejects(
      () => getTrajectoryJobStatus('bad!id'),
      (err) => {
        assert.ok(err instanceof ApiError);
        assert.equal(err.code, 'bad_request');
        assert.equal(err.status, 400);
        assert.equal(err.message, 'Invalid job ID');
        return true;
      }
    );
  });

  it('getTrajectoryCatalog and listTrajectoryFiles match OpenAPI contract', async () => {
    const calls = [];
    globalThis.fetch = async (url) => {
      calls.push(url);
      if (url === '/api/trajectory/catalog') {
        return mockJsonResponse({
          ok: true,
          available: true,
          source: 'lwp-api/1',
          api: 'lwp-api/1',
          spaceports: [{ id: 'ksc' }],
          rockets: [{ id: 'sls' }],
          spacecraft: [{ id: 'orion' }],
        });
      }
      if (url === '/api/trajectory/files') {
        return mockJsonResponse({
          ok: true,
          files: [{ fileName: 'traj.json', url: '/trajectories/traj.json', source: 'local' }],
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const catalog = await getTrajectoryCatalog();
    assert.equal(catalog.spaceports.length, 1);
    const files = await listTrajectoryFiles();
    assert.equal(files.length, 1);
    assert.equal(files[0].fileName, 'traj.json');
    assert.deepEqual(calls, ['/api/trajectory/catalog', '/api/trajectory/files']);
  });

  it('generateMissionTrajectory submits, polls job status, and fetches result', async () => {
    let pollCount = 0;
    globalThis.fetch = async (url, init = {}) => {
      if (url === '/api/trajectory/jobs' && init.method === 'POST') {
        return mockJsonResponse({
          ok: true,
          api: 'lwp-api/1',
          job: { job_id: 'job_123', status: 'queued' },
        }, 202);
      }
      if (url === '/api/trajectory/jobs/job_123') {
        pollCount += 1;
        return mockJsonResponse({
          ok: true,
          api: 'lwp-api/1',
          job: { job_id: 'job_123', status: pollCount >= 1 ? 'done' : 'running' },
        });
      }
      if (url === '/api/trajectory/jobs/job_123/result?part=all') {
        return mockJsonResponse({
          ok: true,
          api: 'lwp-api/1',
          job: { job_id: 'job_123', status: 'done' },
          part: 'all',
          data: {
            summary: { summary: { launch_utc: '2026-11-15T12:00:00Z' } },
            trajectory: {
              trajectories: [
                {
                  source: 'numerical',
                  samples: [
                    { t: '2026-11-15T12:00:00Z', t_s: 0 },
                    { t: '2026-11-18T12:00:00Z', t_s: 259200 },
                  ],
                },
              ],
            },
            log: { files: { flight_log: 'flight-job_123.json' } },
          },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const result = await generateMissionTrajectory({ spaceport: 'ksc' }, { intervalMs: 1 });
    assert.equal(result.job.job_id, 'job_123');
    assert.equal(result.hasTrajectoryPath, true);
    assert.equal(result.trajectory.trajectories.length, 1);
  });

  it('submitTrajectoryJob, getTrajectoryJobResult, and fetchTrajectoryAsset hit expected endpoints', async () => {
    const urls = [];
    globalThis.fetch = async (url) => {
      urls.push(url);
      return mockJsonResponse({ ok: true, api: 'lwp-api/1', job: { job_id: 'j1', status: 'done' }, part: 'log', data: {} });
    };

    await submitTrajectoryJob({ rocket: 'sls' });
    await getTrajectoryJobResult('j1', 'log');
    await fetchTrajectoryAsset('mission.json');
    assert.deepEqual(urls, [
      '/api/trajectory/jobs',
      '/api/trajectory/jobs/j1/result?part=log',
      '/trajectories/mission.json',
    ]);
  });

  it('generateMissionReport and getMissionReportHealth follow Report OpenAPI contract', async () => {
    globalThis.fetch = async (url, init = {}) => {
      if (url === '/api/mission-report' && init.method === 'POST') {
        return mockJsonResponse({ report: { viabilityScore: 92, summary: 'Nominal' } });
      }
      if (url === '/api/mission-report/health') {
        return mockJsonResponse({ ok: true, upstreamConfigured: false });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const report = await generateMissionReport({ lat: -89.5, lon: 12.3, landingDate: '2026-11-15' });
    assert.equal(report.viabilityScore, 92);

    const health = await getMissionReportHealth();
    assert.equal(health.ok, true);
  });

  it('Lunar Horizon & JPL Horizons clients hit unified /api/* endpoints', async () => {
    const urls = [];
    globalThis.fetch = async (url) => {
      urls.push(url);
      if (url.startsWith('/api/lunar-horizon/terrain-detail') || url.startsWith('/api/lunar-horizon/imagery')) {
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }
      return mockJsonResponse({ ok: true, result: '$$SOE\n$$EOE' });
    };

    await getLunarHorizonEphemeris({ lat: -89.5, lon: 0 });
    const terrainBuf = await getLunarHorizonTerrainDetail({ lat: -89.5, lon: 0, radiusKm: 10 });
    const imgBuf = await getLunarHorizonImagery({ z: 2, x: 1, y: 1 });
    await fetchHorizonsProxy({ format: 'json', COMMAND: '301' });

    assert.equal(terrainBuf.byteLength, 3);
    assert.equal(imgBuf.byteLength, 3);
    assert.deepEqual(urls, [
      '/api/lunar-horizon/ephemeris?lat=-89.5&lon=0',
      '/api/lunar-horizon/terrain-detail?lat=-89.5&lon=0&radiusKm=10',
      '/api/lunar-horizon/imagery?z=2&x=1&y=1',
      '/api/horizons?format=json&COMMAND=301',
    ]);
  });
});
