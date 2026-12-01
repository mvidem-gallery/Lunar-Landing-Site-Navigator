import { HORIZONS_CONFIG } from '../config/constants.js';
import { requestJson } from './client.js';

/**
 * GET /api/horizons — Proxy request to JPL Horizons API.
 */
export async function fetchHorizonsProxy(queryParams, { signal = null } = {}) {
  const query =
    queryParams instanceof URLSearchParams
      ? Object.fromEntries(queryParams.entries())
      : queryParams;
  return requestJson(HORIZONS_CONFIG.PROXY_ENDPOINT, {
    method: 'GET',
    query,
    signal,
    timeoutMs: 15000,
  });
}
