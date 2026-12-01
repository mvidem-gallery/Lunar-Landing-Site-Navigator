const R=1737400, D=Math.PI/180;
export const POLAR_STEREO_SPAN_M = 2191860;
export const POLAR_STEREO_ORIGIN_X = -1095930;
export const POLAR_STEREO_ORIGIN_Y = 1095930;

export const imageryProjection = lat => Math.abs(lat)>=75 ? (lat<0?'SP':'NP') : 'EQ';
export function imageryCoordinates(lat,lon,projection,referenceLon=lon) {
  if(projection==='EQ') return [referenceLon+((lon-referenceLon+540)%360)-180,lat];
  const radius=2*R*Math.tan((90-Math.abs(lat))*D/2);
  return [radius*Math.sin(lon*D),(projection==='SP'?1:-1)*radius*Math.cos(lon*D)];
}
export function imageryPlan(lat,lon,detail) {
  const projection=imageryProjection(lat), polar=projection!=='EQ';
  const z=polar?(detail?5:2):(detail?8:4);
  const count=polar?4:(detail?4:8), span=(polar?POLAR_STEREO_SPAN_M:180)/2**z;
  const originX=polar?POLAR_STEREO_ORIGIN_X:-180,originY=polar?POLAR_STEREO_ORIGIN_Y:90;
  const width=2**(z+1),height=2**z;
  const [x,y]=imageryCoordinates(lat,lon,projection);
  const firstX=polar?Math.max(0,Math.min(height-count,Math.floor((x-originX)/span)-Math.floor((count-1)/2))):Math.floor((x-originX)/span)-Math.floor((count-1)/2);
  const firstY=Math.max(0,Math.min(height-count,Math.floor((originY-y)/span)-Math.floor((count-1)/2)));
  return {projection,z,count,span,width,height,firstX,firstY,
    bounds:[originX+firstX*span,originY-(firstY+count)*span,count*span,count*span]};
}

export function polarTileSpan(z) {
  return POLAR_STEREO_SPAN_M / (2 ** z);
}

export function polarTileBounds(z, x, y) {
  const span = polarTileSpan(z);
  const minX = POLAR_STEREO_ORIGIN_X + x * span;
  const maxY = POLAR_STEREO_ORIGIN_Y - y * span;
  return {
    minX,
    maxX: minX + span,
    minY: maxY - span,
    maxY,
    span,
  };
}

export function polarCapTileRange(z, minAbsLat = 74) {
  const maxRadius = 2 * R * Math.tan(((90 - minAbsLat) * D) / 2);
  const span = polarTileSpan(z);
  const gridSize = 2 ** z;
  const minIdx = Math.max(0, Math.floor((-maxRadius - POLAR_STEREO_ORIGIN_X) / span));
  const maxIdx = Math.min(gridSize - 1, Math.floor((maxRadius - POLAR_STEREO_ORIGIN_X) / span));
  return {
    minX: minIdx,
    maxX: maxIdx,
    minY: minIdx,
    maxY: maxIdx,
    minMeters: POLAR_STEREO_ORIGIN_X + minIdx * span,
    maxMeters: POLAR_STEREO_ORIGIN_X + (maxIdx + 1) * span,
    span,
    maxRadius,
  };
}

export function polarDetailWindow(projection, focusLat, focusLon, radiusTiles = 3, z = 5, minAbsLat = 74) {
  const capRange = polarCapTileRange(z, minAbsLat);
  const [fx, fy] = imageryCoordinates(focusLat, focusLon, projection);
  const span = capRange.span;
  const cx = Math.max(capRange.minX, Math.min(capRange.maxX, Math.floor((fx - POLAR_STEREO_ORIGIN_X) / span)));
  const cy = Math.max(capRange.minY, Math.min(capRange.maxY, Math.floor((POLAR_STEREO_ORIGIN_Y - fy) / span)));
  const firstX = Math.max(capRange.minX, cx - radiusTiles);
  const lastX = Math.min(capRange.maxX, cx + radiusTiles);
  const firstY = Math.max(capRange.minY, cy - radiusTiles);
  const lastY = Math.min(capRange.maxY, cy + radiusTiles);

  const tiles = [];
  for (let y = firstY; y <= lastY; y++) {
    for (let x = firstX; x <= lastX; x++) {
      const b = polarTileBounds(z, x, y);
      const nearestX = Math.max(b.minX, Math.min(0, b.maxX));
      const nearestY = Math.max(b.minY, Math.min(0, b.maxY));
      if (nearestX * nearestX + nearestY * nearestY <= capRange.maxRadius * capRange.maxRadius) {
        tiles.push({ projection, z, x, y, bounds: b });
      }
    }
  }
  return { projection, z, cx, cy, firstX, lastX, firstY, lastY, tiles };
}

export function polarTileUrl(projection, z, x, y) {
  return `/api/lunar-horizon/imagery?projection=${encodeURIComponent(projection)}&z=${z}&x=${x}&y=${y}`;
}
export function imageryBlendWeight(u,v) {
  const edge=Math.min(u,v,1-u,1-v),t=Math.max(0,Math.min(1,edge/0.18));
  return t*t*(3-2*t);
}

// A response body or image decoder can stall after headers arrive.
function abortable(work, signal) {
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) {
      abort();
      return;
    }
    signal.addEventListener('abort', abort, {once: true});
    Promise.resolve().then(() => work(signal)).then(resolve, reject).finally(() => {
      signal.removeEventListener('abort', abort);
    });
  });
}

export async function loadImageryBatch(tiles, loadTile, report, {
  signal, budgetMs = 15000, attemptMs = 4500, concurrency = 8,
} = {}) {
  const deadline = new AbortController();
  const batch = AbortSignal.any(signal ? [signal, deadline.signal] : [deadline.signal]);
  const timer = setTimeout(() => deadline.abort(), budgetMs);
  let next = 0, checked = 0, received = 0;
  try {
    await Promise.all(Array.from({length: Math.min(concurrency, tiles.length)}, async () => {
      while (next < tiles.length && !batch.aborted) {
        const tile = tiles[next++];
        for (let attempt = 0; attempt < 2 && !batch.aborted; attempt++) {
          const timeout = new AbortController();
          const request = AbortSignal.any([batch, timeout.signal]);
          const attemptTimer = setTimeout(() => timeout.abort(), attemptMs);
          try {
            await abortable(signal => loadTile(tile, signal), request);
            received++;
            break;
          } catch {
            // A failed tile can be retried within the remaining batch budget.
          } finally {
            clearTimeout(attemptTimer);
          }
        }
        checked++;
        if (!batch.aborted) report({checked, received});
      }
    }));
  } finally {
    clearTimeout(timer);
  }
  return {received, total: tiles.length, timedOut: deadline.signal.aborted};
}
