import { requestBinary, requestBinaryWithHeaders, requestJson } from './client.js';

/**
 * GET /api/lunar-horizon/ephemeris — Compute or fetch lunar ephemeris data.
 */
export async function getLunarHorizonEphemeris({
  lat,
  lon,
  alt = null,
  start = null,
  end = null,
  stop = null,
  step = null,
  view = null,
  target = null,
  signal = null,
  timeoutMs = 135000,
} = {}) {
  return requestJson('/api/lunar-horizon/ephemeris', {
    method: 'GET',
    query: { lat, lon, alt, start, end: end ?? stop, step, view, target },
    signal,
    timeoutMs,
  });
}

/**
 * GET /api/lunar-horizon/terrain-detail — Fetch high-resolution terrain detail patch with LOLA headers.
 */
export async function getLunarHorizonTerrainDetail({
  lat,
  lon,
  detail = null,
  radiusKm = null,
  signal = null,
  timeoutMs = 60000,
} = {}) {
  return requestBinaryWithHeaders('/api/lunar-horizon/terrain-detail', {
    method: 'GET',
    query: { lat, lon, detail, radiusKm },
    signal,
    timeoutMs,
  });
}

/**
 * GET /api/lunar-horizon/imagery — Fetch lunar imagery tile bytes.
 */
export async function getLunarHorizonImagery({
  z,
  x,
  y,
  projection = null,
  signal = null,
} = {}) {
  return requestBinary('/api/lunar-horizon/imagery', {
    method: 'GET',
    query: { z, x, y, projection },
    signal,
    timeoutMs: 30000,
  });
}
