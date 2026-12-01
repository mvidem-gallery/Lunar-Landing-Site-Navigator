import { ApiError, requestJson } from './client.js';

const REPORT_API_BASE = '/api/mission-report';

/**
 * POST /api/mission-report — Generate a Lunar Mission Report.
 */
export async function generateMissionReport({
  lat,
  lon,
  landingDate,
  windowDays = 14,
  signal = null,
} = {}) {
  const payload = await requestJson(REPORT_API_BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      lat: Number(lat),
      lon: Number(lon),
      landingDate: String(landingDate || '2026-11-15'),
      windowDays: Number(windowDays) || 14,
    }),
    signal,
    timeoutMs: 60000,
  });

  if (!payload?.report) {
    throw new ApiError('FAILED_TO_GENERATE_REPORT (missing report payload)', {
      code: 'invalid_response',
      status: 502,
      endpoint: REPORT_API_BASE,
    });
  }
  return payload.report;
}

/**
 * GET /api/mission-report/health — Mission report worker health check.
 */
export async function getMissionReportHealth({ signal = null } = {}) {
  return requestJson(`${REPORT_API_BASE}/health`, {
    method: 'GET',
    cache: 'no-store',
    signal,
    timeoutMs: 5000,
  });
}
