import { parseUtcStringToMs } from '../astronomy/trajectoryGenerator.js';
import { ApiError, requestJson } from './client.js';

let cachedCatalog = null;
let cachedFiles = null;

function sleepAbortable(ms, signal) {
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/**
 * Returns rockets from the trajectory catalog compatible with the given spaceport ID.
 */
export function getCompatibleRocketsForSpaceport(spaceportId, rockets = []) {
  if (!Array.isArray(rockets)) return [];
  if (!spaceportId) return rockets;
  return rockets.filter((rk) => {
    const cfg = rk?.resolved?.config || rk;
    if (cfg?.any_spaceport) return true;
    const list = Array.isArray(cfg?.spaceports) ? cfg.spaceports : [];
    return list.includes(spaceportId);
  });
}

/**
 * Clears in-memory catalog and file-list caches (primarily for testing).
 */
export function clearTrajectoryApiCache() {
  cachedCatalog = null;
  cachedFiles = null;
}

/**
 * GET /api/trajectory/catalog — Get spaceports, rockets, and spacecraft catalog.
 */
export async function getTrajectoryCatalog({ force = false, signal = null } = {}) {
  if (!force && cachedCatalog) {
    return cachedCatalog;
  }
  const data = await requestJson('/api/trajectory/catalog', { method: 'GET', signal });
  cachedCatalog = data;
  return data;
}

/**
 * GET /api/trajectory/files — List available local and Google Drive trajectory JSON files.
 */
export async function listTrajectoryFiles({ force = false, signal = null } = {}) {
  if (!force && cachedFiles) {
    return cachedFiles;
  }
  const data = await requestJson('/api/trajectory/files', { method: 'GET', signal });
  const files = Array.isArray(data?.files) ? data.files : [];
  cachedFiles = files;
  return files;
}

/**
 * POST /api/trajectory/jobs — Submit a trajectory generation job.
 */
export async function submitTrajectoryJob(payload, { signal = null } = {}) {
  return requestJson('/api/trajectory/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload || {}),
    signal,
  });
}

/**
 * GET /api/trajectory/jobs/{jobId} — Get trajectory job status.
 */
export async function getTrajectoryJobStatus(jobId, { signal = null } = {}) {
  return requestJson(`/api/trajectory/jobs/${encodeURIComponent(jobId)}`, {
    method: 'GET',
    signal,
  });
}

/**
 * GET /api/trajectory/jobs/{jobId}/result — Get trajectory job result.
 */
export async function getTrajectoryJobResult(jobId, part = 'all', { signal = null } = {}) {
  return requestJson(`/api/trajectory/jobs/${encodeURIComponent(jobId)}/result`, {
    method: 'GET',
    query: { part },
    signal,
  });
}

/**
 * GET /trajectories/{fileName} — Fetch trajectory JSON asset (local or Google Drive).
 */
export async function fetchTrajectoryAsset(fileNameOrUrl, { signal = null } = {}) {
  const path =
    fileNameOrUrl.startsWith('/') || fileNameOrUrl.startsWith('http')
      ? fileNameOrUrl
      : `/trajectories/${encodeURIComponent(fileNameOrUrl)}`;
  return requestJson(path, { method: 'GET', signal });
}

/**
 * Submits a trajectory calculation job to `lwp-api/1`, polls until done, and returns
 * the generated `lwp-trajectory/1` document alongside summary & job metadata.
 */
export async function generateMissionTrajectory(
  payload,
  { intervalMs = 600, timeoutMs = null, onProgress = null, signal = null } = {}
) {
  const requestedFlightMode = payload?.advanced?.flightMode ?? payload?.flightMode ?? null;
  const isLongSearch =
    requestedFlightMode === 'economy' ||
    requestedFlightMode === 'launch_window' ||
    payload?.mode === 'economy' ||
    Boolean(payload?.launch_window ?? payload?.advanced?.launch_window);
  const effectiveTimeoutMs =
    Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) > 0
      ? Number(timeoutMs)
      : isLongSearch
        ? 300000
        : 180000;

  onProgress?.({ stage: 'submitting', message: 'Submitting request to trajectory solver...' });
  const submitRes = await submitTrajectoryJob(payload, { signal });
  let job = submitRes.job;
  if (!job?.job_id) {
    throw new ApiError('Trajectory solver did not return a job ID.', {
      code: 'internal',
      status: 500,
      endpoint: '/api/trajectory/jobs',
    });
  }

  onProgress?.({
    stage: 'running',
    job,
    message: `Job ${job.job_id} ${job.status || 'queued'}...`,
  });

  const startedAt = Date.now();
  while (job.status === 'queued' || job.status === 'running') {
    if (Date.now() - startedAt > effectiveTimeoutMs) {
      throw new ApiError(
        `Trajectory calculation timed out after ${Math.round(effectiveTimeoutMs / 1000)}s.`,
        {
          code: 'timeout',
          status: 504,
          endpoint: `/api/trajectory/jobs/${encodeURIComponent(job.job_id)}`,
        }
      );
    }
    await sleepAbortable(intervalMs, signal);
    const statusRes = await getTrajectoryJobStatus(job.job_id, { signal });
    job = statusRes.job || job;
    onProgress?.({
      stage: job.status,
      job,
      message:
        job.status === 'running'
          ? isLongSearch
            ? `Computing ${requestedFlightMode === 'economy' ? 'economy (±3d)' : 'launch window'} (${job.job_id})...`
            : `Computing trajectory (${job.job_id})...`
          : `Job ${job.job_id}: ${job.status}...`,
    });
  }

  if (job.status === 'failed') {
    throw new ApiError(job.error || 'Trajectory calculation failed.', {
      code: 'job_failed',
      status: 500,
      endpoint: `/api/trajectory/jobs/${encodeURIComponent(job.job_id)}`,
    });
  }

  onProgress?.({
    stage: 'fetching',
    job,
    message: 'Downloading generated lwp-trajectory/1...',
  });

  const resultRes = await getTrajectoryJobResult(job.job_id, 'all', { signal });
  const summary = resultRes.data?.summary ?? null;
  const trajectory = resultRes.data?.trajectory ?? null;
  const log = resultRes.data?.log ?? null;

  const entries = Array.isArray(trajectory?.trajectories) ? trajectory.trajectories : [];
  const hasNumericalEntry = entries.some(
    (t) => t && t.source !== 'none' && Array.isArray(t.samples) && t.samples.length >= 2
  );

  const summaryBody = summary?.summary || null;
  const hasLaunchWindowSolution = Boolean(
    summaryBody?.launch_window &&
      summaryBody?.status &&
      summaryBody.status !== 'no flight found'
  );

  const isValidTraj =
    trajectory &&
    typeof trajectory === 'object' &&
    entries.length > 0 &&
    hasNumericalEntry;

  if (!isValidTraj && !hasLaunchWindowSolution) {
    const terrainVerdict = summary?.landing_site?.terrain_check?.reason;
    const rawReason =
      summaryBody?.reason ||
      (terrainVerdict ? `landing site unsuitable: ${terrainVerdict}` : null) ||
      summaryBody?.status ||
      job.outcome ||
      'No feasible trajectory produced for these parameters.';
    throw new ApiError(String(rawReason), {
      code: 'no_trajectory',
      status: 422,
      details: { summary, job },
      endpoint: `/api/trajectory/jobs/${encodeURIComponent(job.job_id)}/result`,
    });
  }

  return {
    job,
    request: submitRes.request || null,
    summary,
    trajectory: isValidTraj ? trajectory : null,
    hasTrajectoryPath: isValidTraj,
    log,
  };
}

/**
 * Extracts launch/touchdown schedule and landing coordinates from a generated trajectory result.
 */
export function extractScheduleFromGeneratedResult(result) {
  const entries = Array.isArray(result?.trajectory?.trajectories)
    ? result.trajectory.trajectories
    : [];
  const firstTraj =
    entries.find((t) => t && t.source !== 'none' && Array.isArray(t.samples) && t.samples.length >= 2) ||
    entries[0] ||
    null;
  const summarySection = result?.summary?.summary || null;
  const lwOpt = summarySection?.launch_window?.optimum || null;
  const firstSample = firstTraj?.samples?.[0] || null;
  const lastSample = firstTraj?.samples?.[firstTraj.samples.length - 1] || null;

  const launchMs =
    parseUtcStringToMs(firstSample?.t) ??
    parseUtcStringToMs(summarySection?.launch_utc) ??
    parseUtcStringToMs(lwOpt?.launch_utc) ??
    null;
  const touchdownMs =
    parseUtcStringToMs(lastSample?.t) ??
    parseUtcStringToMs(summarySection?.touchdown_utc) ??
    parseUtcStringToMs(lwOpt?.touchdown_utc) ??
    parseUtcStringToMs(summarySection?.lunar_orbit_insertion_utc) ??
    parseUtcStringToMs(lwOpt?.lunar_orbit_insertion_utc) ??
    null;

  let durationSec = Number.isFinite(Number(lastSample?.t_s))
    ? Math.round(Number(lastSample.t_s))
    : null;
  if (durationSec === null && launchMs !== null && touchdownMs !== null && touchdownMs >= launchMs) {
    durationSec = Math.round((touchdownMs - launchMs) / 1000);
  }
  if (durationSec === null && Number.isFinite(Number(lwOpt?.time_of_flight_h))) {
    durationSec = Math.round(Number(lwOpt.time_of_flight_h) * 3600);
  }

  const landingSiteObj = result?.trajectory?.landing_site || null;
  const landingLatDeg = Number.isFinite(Number(landingSiteObj?.lat_deg))
    ? Number(landingSiteObj.lat_deg)
    : null;
  const landingLonDeg = Number.isFinite(Number(landingSiteObj?.lon_deg))
    ? Number(landingSiteObj.lon_deg)
    : null;

  return {
    launchDateIso: launchMs !== null ? new Date(launchMs).toISOString() : null,
    landingDateIso: touchdownMs !== null ? new Date(touchdownMs).toISOString() : null,
    transitDurationSec: durationSec,
    landingLatDeg,
    landingLonDeg,
  };
}
