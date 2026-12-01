import { requestBinary, requestJson } from './client.js';

/**
 * GET /api/lunar-horizon/ephemeris — Compute or fetch lunar ephemeris data.
 */
export async function getLunarHorizonEphemeris({
  lat,
  lon,
  start = null,
  stop = null,
  step = null,
  signal = null,
} = {}) {
  return requestJson('/api/lunar-horizon/ephemeris', {
    method: 'GET',
    query: { lat, lon, start, stop, step },
    signal,
    timeoutMs: 135000,
  });
}

/**
 * GET /api/lunar-horizon/terrain-detail — Fetch high-resolution terrain detail patch.
 */
export async function getLunarHorizonTerrainDetail({
  lat,
  lon,
  radiusKm = null,
  signal = null,
} = {}) {
  return requestBinary('/api/lunar-horizon/terrain-detail', {
    method: 'GET',
    query: { lat, lon, radiusKm },
    signal,
    timeoutMs: 60000,
  });
}

/**
 * GET /api/lunar-horizon/imagery — Fetch lunar imagery tile bytes.
 */
export async function getLunarHorizonImagery({ z, x, y, signal = null } = {}) {
  return requestBinary('/api/lunar-horizon/imagery', {
    method: 'GET',
    query: { z, x, y },
    signal,
    timeoutMs: 30000,
  });
}
