const DEFAULT_TIMEOUT_MS = 30000;

/**
 * Normalized error thrown by unified API client calls.
 */
export class ApiError extends Error {
  constructor(message, { code = 'api_error', status = 500, details = null, endpoint = null } = {}) {
    super(message || 'API request failed');
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.details = details;
    this.endpoint = endpoint;
  }
}

/**
 * Builds a URL with query parameters, omitting null/undefined values.
 */
export function buildUrl(path, query = null) {
  if (!query || typeof query !== 'object') {
    return path;
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.set(key, String(value));
  }
  const qs = params.toString();
  if (!qs) return path;
  return `${path}${path.includes('?') ? '&' : '?'}${qs}`;
}

function createCombinedSignal(externalSignal, timeoutMs) {
  const hasTimeout = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0;
  if (!externalSignal && !hasTimeout) {
    return { signal: undefined, cleanup: () => {} };
  }
  if (!hasTimeout) {
    return { signal: externalSignal, cleanup: () => {} };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms`, 'TimeoutError'));
  }, Number(timeoutMs));

  const onExternalAbort = () => {
    controller.abort(externalSignal.reason);
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timer);
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

function extractErrorInfo(payload, status, statusText, endpoint) {
  if (payload && typeof payload === 'object') {
    if (payload.error && typeof payload.error === 'object') {
      return {
        code: payload.error.code || 'http_error',
        message: payload.error.message || `HTTP ${status} (${statusText || 'Error'})`,
        details: payload.error.details ?? null,
      };
    }
    if (typeof payload.error === 'string') {
      return {
        code: 'http_error',
        message: payload.error,
        details: null,
      };
    }
    if (typeof payload.message === 'string') {
      return {
        code: payload.code || 'http_error',
        message: payload.message,
        details: null,
      };
    }
  }
  return {
    code: 'http_error',
    message: `API request to ${endpoint} returned HTTP ${status} (${statusText || 'Error'})`,
    details: null,
  };
}

/**
 * Executes a JSON request against the unified API gateway.
 */
export async function requestJson(
  path,
  { method = 'GET', query = null, headers = {}, body = undefined, signal = null, timeoutMs = DEFAULT_TIMEOUT_MS, cache = undefined } = {}
) {
  const url = buildUrl(path, query);
  const { signal: effectiveSignal, cleanup } = createCombinedSignal(signal, timeoutMs);

  try {
    const res = await fetch(url, {
      method,
      cache,
      headers: {
        Accept: 'application/json',
        ...headers,
      },
      body,
      signal: effectiveSignal,
    });

    const payload = await res.json().catch(() => null);

    if (!res.ok || !payload || payload.ok === false) {
      const info = extractErrorInfo(payload, res.status, res.statusText, url);
      throw new ApiError(info.message, {
        code: info.code,
        status: res.status,
        details: info.details,
        endpoint: url,
      });
    }

    return payload;
  } finally {
    cleanup();
  }
}

/**
 * Executes a checked fetch and returns the raw Response alongside a signal cleanup callback.
 */
async function fetchChecked(
  path,
  { method = 'GET', query = null, headers = {}, signal = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const url = buildUrl(path, query);
  const { signal: effectiveSignal, cleanup } = createCombinedSignal(signal, timeoutMs);

  try {
    const res = await fetch(url, {
      method,
      headers,
      signal: effectiveSignal,
    });

    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      const info = extractErrorInfo(payload, res.status, res.statusText, url);
      throw new ApiError(info.message, {
        code: info.code,
        status: res.status,
        details: info.details,
        endpoint: url,
      });
    }

    return { res, cleanup };
  } catch (error) {
    cleanup();
    throw error;
  }
}

/**
 * Executes a binary (ArrayBuffer) request against the unified API gateway.
 */
export async function requestBinary(path, options = {}) {
  const { res, cleanup } = await fetchChecked(path, options);
  try {
    if (res.status === 204) {
      return null;
    }
    return await res.arrayBuffer();
  } finally {
    cleanup();
  }
}

/**
 * Executes a binary request and returns both the ArrayBuffer and Response headers (or null on 204).
 */
export async function requestBinaryWithHeaders(path, options = {}) {
  const { res, cleanup } = await fetchChecked(path, options);
  try {
    if (res.status === 204) {
      return null;
    }
    const buffer = await res.arrayBuffer();
    return { buffer, headers: res.headers };
  } finally {
    cleanup();
  }
}

/**
 * Executes a plain-text / YAML request against the unified API gateway.
 */
export async function requestText(
  path,
  { method = 'GET', query = null, headers = {}, signal = null, timeoutMs = DEFAULT_TIMEOUT_MS } = {}
) {
  const url = buildUrl(path, query);
  const { signal: effectiveSignal, cleanup } = createCombinedSignal(signal, timeoutMs);

  try {
    const res = await fetch(url, {
      method,
      headers,
      signal: effectiveSignal,
    });

    if (!res.ok) {
      const payload = await res.json().catch(() => null);
      const info = extractErrorInfo(payload, res.status, res.statusText, url);
      throw new ApiError(info.message, {
        code: info.code,
        status: res.status,
        details: info.details,
        endpoint: url,
      });
    }

    return await res.text();
  } finally {
    cleanup();
  }
}

/**
 * GET /api/health — Gateway health check.
 */
export async function getGatewayHealth({ signal = null, timeoutMs = 5000 } = {}) {
  return requestJson('/api/health', {
    method: 'GET',
    cache: 'no-store',
    signal,
    timeoutMs,
  });
}
