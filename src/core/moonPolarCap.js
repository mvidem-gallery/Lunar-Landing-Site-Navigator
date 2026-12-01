import * as THREE from 'three';
import { MOON_CONFIG } from '../config/constants.js';
import {
  imageryCoordinates,
  loadImageryBatch,
  polarCapTileRange,
  polarDetailWindow,
  polarTileBounds,
  polarTileUrl,
} from '../lunar-horizon/imagery.js';

export const POLAR_CAP_MIN_ABS_LAT = 74;
export const POLAR_CAP_FEATHER_END_LAT = 77;
export const POLAR_CAP_SURFACE_OFFSET = 0.000005;

const BASE_ZOOM = 2;
const DETAIL_ZOOM = 5;
const BASE_CANVAS_SIZE = 512;
const DETAIL_CANVAS_SIZE = 1024;
const DETAIL_RADIUS_TILES = 3;
const DETAIL_MAX_CAM_DIST = 2.1 * MOON_CONFIG.RADIUS;
const DETAIL_MAX_CACHE_ENTRIES = 64;
const DETAIL_REQUEST_THROTTLE_MS = 180;
const RADIAL_SEGMENTS = 16;
const ANGULAR_SEGMENTS = 72;

/**
 * Builds a spherical cap mesh for the North ('NP') or South ('SP') lunar pole
 * with planar Polar Stereographic UVs so there is zero equirectangular pole pinch.
 */
function buildPolarCapGeometry(pole, radius, capRange) {
  const poleSign = pole === 'NP' ? 1 : -1;
  const minX = capRange.minMeters;
  const maxX = capRange.maxMeters;
  const minY = capRange.minMeters;
  const maxY = capRange.maxMeters;
  const spanX = maxX - minX;
  const spanY = maxY - minY;

  const ringStride = ANGULAR_SEGMENTS + 1;
  const vertexCount = 1 + RADIAL_SEGMENTS * ringStride;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);

  // Center vertex at ±90° pole
  positions[0] = 0;
  positions[1] = poleSign * radius;
  positions[2] = 0;
  normals[0] = 0;
  normals[1] = poleSign;
  normals[2] = 0;
  const [polePx, polePy] = imageryCoordinates(poleSign * 90, 0, pole);
  uvs[0] = (polePx - minX) / spanX;
  uvs[1] = (polePy - minY) / spanY;

  let vIdx = 1;
  for (let r = 1; r <= RADIAL_SEGMENTS; r++) {
    const t = r / RADIAL_SEGMENTS;
    const absLatDeg = 90 - t * (90 - POLAR_CAP_MIN_ABS_LAT);
    const latDeg = poleSign * absLatDeg;
    const latRad = THREE.MathUtils.degToRad(latDeg);
    const cosLat = Math.cos(latRad);
    const sinLat = Math.sin(latRad);

    for (let a = 0; a <= ANGULAR_SEGMENTS; a++) {
      const lonDeg = -180 + (a / ANGULAR_SEGMENTS) * 360;
      const lonRad = THREE.MathUtils.degToRad(lonDeg);
      const nx = -cosLat * Math.cos(lonRad);
      const ny = sinLat;
      const nz = cosLat * Math.sin(lonRad);

      const pOff = vIdx * 3;
      positions[pOff] = radius * nx;
      positions[pOff + 1] = radius * ny;
      positions[pOff + 2] = radius * nz;
      normals[pOff] = nx;
      normals[pOff + 1] = ny;
      normals[pOff + 2] = nz;

      const [px, py] = imageryCoordinates(latDeg, lonDeg, pole);
      const uvOff = vIdx * 2;
      uvs[uvOff] = (px - minX) / spanX;
      uvs[uvOff + 1] = (py - minY) / spanY;
      vIdx++;
    }
  }

  const indices = [];
  // Pole fan
  for (let a = 0; a < ANGULAR_SEGMENTS; a++) {
    const i1 = 1 + a;
    const i2 = 1 + a + 1;
    if (pole === 'NP') {
      indices.push(0, i1, i2);
    } else {
      indices.push(0, i2, i1);
    }
  }
  // Concentric quad rings
  for (let r = 1; r < RADIAL_SEGMENTS; r++) {
    const row0 = 1 + (r - 1) * ringStride;
    const row1 = 1 + r * ringStride;
    for (let a = 0; a < ANGULAR_SEGMENTS; a++) {
      const i00 = row0 + a;
      const i01 = row0 + a + 1;
      const i10 = row1 + a;
      const i11 = row1 + a + 1;
      if (pole === 'NP') {
        indices.push(i00, i10, i11, i00, i11, i01);
      } else {
        indices.push(i00, i11, i10, i00, i01, i11);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  return geometry;
}

async function fetchTileBitmap(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Polar tile HTTP ${response.status}`);
  }
  const blob = await response.blob();
  return createImageBitmap(blob);
}

class MoonPolarCap {
  constructor(manager, parentGroup, pole) {
    this.manager = manager;
    this.parentGroup = parentGroup;
    this.pole = pole;
    this.poleSign = pole === 'NP' ? 1 : -1;

    this.capRange = polarCapTileRange(BASE_ZOOM, POLAR_CAP_MIN_ABS_LAT);
    this.poleNormal = new THREE.Vector3(0, this.poleSign, 0);
    const midColatRad = THREE.MathUtils.degToRad((90 - POLAR_CAP_MIN_ABS_LAT) * 0.5);
    this.boundingCenter = new THREE.Vector3(
      0,
      this.poleSign * MOON_CONFIG.RADIUS * Math.cos(midColatRad),
      0
    );
    this.boundingRadius =
      MOON_CONFIG.RADIUS * Math.sin(THREE.MathUtils.degToRad(90 - POLAR_CAP_MIN_ABS_LAT)) * 1.15;

    this.baseCanvas = document.createElement('canvas');
    this.baseCanvas.width = BASE_CANVAS_SIZE;
    this.baseCanvas.height = BASE_CANVAS_SIZE;
    this.detailCanvas = null;

    this.texture = new THREE.CanvasTexture(this.baseCanvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.texture.magFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = true;

    const geometry = buildPolarCapGeometry(
      pole,
      MOON_CONFIG.RADIUS + POLAR_CAP_SURFACE_OFFSET,
      this.capRange
    );
    const material = manager.createTileMaterial(this.texture, true, BASE_ZOOM, true, null, {
      polarFeather: true,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.rotation.y = Math.PI;
    this.mesh.renderOrder = 10;
    this.mesh.visible = false;
    this.parentGroup.add(this.mesh);

    this.isBaseLoading = false;
    this.isBaseReady = false;
    this.baseFailed = false;
    this._baseAbort = null;

    this._detailAbort = null;
    this._detailTiles = new Map();
    this._lastDetailCenter = null;
    this._detailTimer = null;
    this._lastDetailRequestMs = 0;
    this._pendingCamDir = new THREE.Vector3();
    this._disposed = false;
  }

  _getDetailTile(key) {
    const entry = this._detailTiles.get(key);
    if (!entry) return null;
    this._detailTiles.delete(key);
    this._detailTiles.set(key, entry);
    return entry;
  }

  _setDetailTile(key, bounds, bitmap) {
    if (this._detailTiles.has(key)) {
      const existing = this._detailTiles.get(key);
      this._detailTiles.delete(key);
      if (existing?.bitmap && existing.bitmap !== bitmap) {
        existing.bitmap.close?.();
      }
    }
    this._detailTiles.set(key, { bounds, bitmap });
    while (this._detailTiles.size > DETAIL_MAX_CACHE_ENTRIES) {
      const oldestKey = this._detailTiles.keys().next().value;
      const oldest = this._detailTiles.get(oldestKey);
      this._detailTiles.delete(oldestKey);
      oldest?.bitmap?.close?.();
    }
  }

  _clearDetailTimer() {
    if (this._detailTimer !== null) {
      clearTimeout(this._detailTimer);
      this._detailTimer = null;
    }
  }

  _drawTileToCanvas(ctx, canvasSize, tileBounds, image) {
    const capSpan = this.capRange.maxMeters - this.capRange.minMeters;
    const dx = ((tileBounds.minX - this.capRange.minMeters) / capSpan) * canvasSize;
    const dy = ((this.capRange.maxMeters - tileBounds.maxY) / capSpan) * canvasSize;
    const dw = (tileBounds.span / capSpan) * canvasSize;
    const dh = (tileBounds.span / capSpan) * canvasSize;
    ctx.drawImage(image, dx, dy, dw, dh);
  }

  _startBaseLoad() {
    if (this.isBaseLoading || this.isBaseReady || this.baseFailed || this._disposed) return;
    this.isBaseLoading = true;
    this._baseAbort = new AbortController();

    const tiles = [];
    for (let y = this.capRange.minY; y <= this.capRange.maxY; y++) {
      for (let x = this.capRange.minX; x <= this.capRange.maxX; x++) {
        tiles.push({
          x,
          y,
          bounds: polarTileBounds(BASE_ZOOM, x, y),
        });
      }
    }

    const ctx = this.baseCanvas.getContext('2d');
    loadImageryBatch(
      tiles,
      async (tile, signal) => {
        const bitmap = await fetchTileBitmap(polarTileUrl(this.pole, BASE_ZOOM, tile.x, tile.y), signal);
        try {
          if (!this._disposed && ctx) {
            this._drawTileToCanvas(ctx, BASE_CANVAS_SIZE, tile.bounds, bitmap);
          }
        } finally {
          bitmap.close();
        }
      },
      () => {},
      {
        signal: this._baseAbort.signal,
        budgetMs: 12000,
        attemptMs: 4500,
        concurrency: 4,
      }
    )
      .then((res) => {
        this.isBaseLoading = false;
        if (this._disposed) return;
        if (res.received > 0) {
          this.isBaseReady = true;
          this.texture.needsUpdate = true;
        } else {
          this.baseFailed = true;
        }
      })
      .catch(() => {
        this.isBaseLoading = false;
      });
  }

  _compositeDetailCanvas() {
    if (!this.detailCanvas) {
      this.detailCanvas = document.createElement('canvas');
      this.detailCanvas.width = DETAIL_CANVAS_SIZE;
      this.detailCanvas.height = DETAIL_CANVAS_SIZE;
    }
    const ctx = this.detailCanvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(this.baseCanvas, 0, 0, DETAIL_CANVAS_SIZE, DETAIL_CANVAS_SIZE);
    for (const entry of this._detailTiles.values()) {
      this._drawTileToCanvas(ctx, DETAIL_CANVAS_SIZE, entry.bounds, entry.bitmap);
    }

    if (this.texture.image !== this.detailCanvas) {
      this.texture.image = this.detailCanvas;
    }
    this.texture.needsUpdate = true;
  }

  _scheduleDetailRequest(camDir) {
    const now = performance.now();
    const elapsed = now - this._lastDetailRequestMs;
    if (elapsed >= DETAIL_REQUEST_THROTTLE_MS) {
      this._clearDetailTimer();
      this._lastDetailRequestMs = now;
      this._requestDetail(camDir);
      return;
    }

    this._pendingCamDir.copy(camDir);
    if (this._detailTimer === null) {
      this._detailTimer = setTimeout(() => {
        this._detailTimer = null;
        if (this._disposed || !this.mesh?.visible) return;
        this._lastDetailRequestMs = performance.now();
        this._requestDetail(this._pendingCamDir);
      }, DETAIL_REQUEST_THROTTLE_MS - elapsed);
    }
  }

  _requestDetail(camDir) {
    if (!this.isBaseReady || this._disposed) return;

    const rawLat = THREE.MathUtils.radToDeg(Math.asin(THREE.MathUtils.clamp(camDir.y, -1, 1)));
    const focusLat =
      this.pole === 'NP'
        ? Math.max(POLAR_CAP_MIN_ABS_LAT, rawLat)
        : Math.min(-POLAR_CAP_MIN_ABS_LAT, rawLat);
    const focusLon = THREE.MathUtils.radToDeg(Math.atan2(-camDir.z, camDir.x));

    const plan = polarDetailWindow(
      this.pole,
      focusLat,
      focusLon,
      DETAIL_RADIUS_TILES,
      DETAIL_ZOOM,
      POLAR_CAP_MIN_ABS_LAT
    );

    if (
      this._lastDetailCenter &&
      Math.abs(this._lastDetailCenter.cx - plan.cx) < 2 &&
      Math.abs(this._lastDetailCenter.cy - plan.cy) < 2
    ) {
      return;
    }
    this._lastDetailCenter = { cx: plan.cx, cy: plan.cy };

    const missing = [];
    for (const t of plan.tiles) {
      const key = `${t.x}:${t.y}`;
      if (!this._getDetailTile(key)) {
        missing.push(t);
      }
    }
    if (missing.length === 0) {
      return;
    }

    if (this._detailAbort) {
      this._detailAbort.abort();
    }
    const abort = new AbortController();
    this._detailAbort = abort;

    let addedCount = 0;
    loadImageryBatch(
      missing,
      async (tile, signal) => {
        const bitmap = await fetchTileBitmap(
          polarTileUrl(this.pole, DETAIL_ZOOM, tile.x, tile.y),
          signal
        );
        if (this._disposed || signal.aborted) {
          bitmap.close?.();
          return;
        }
        this._setDetailTile(`${tile.x}:${tile.y}`, tile.bounds, bitmap);
        addedCount += 1;
      },
      () => {},
      {
        signal: abort.signal,
        budgetMs: 14000,
        attemptMs: 5000,
        concurrency: 6,
      }
    )
      .then(() => {
        if (this._disposed || abort.signal.aborted) return;
        if (addedCount > 0) {
          this._compositeDetailCanvas();
        }
      })
      .catch(() => {});
  }

  update(camDir, camDist, horizonCos, frustum, boundingSphere, highLodBlocked) {
    if (this._disposed) return;

    const dot = this.poleNormal.dot(camDir);
    if (dot < horizonCos - 0.32) {
      this.mesh.visible = false;
      this._clearDetailTimer();
      return;
    }

    boundingSphere.center.copy(this.boundingCenter);
    boundingSphere.radius = this.boundingRadius;
    if (!frustum.intersectsSphere(boundingSphere)) {
      this.mesh.visible = false;
      this._clearDetailTimer();
      return;
    }

    if (!this.isBaseReady && !this.isBaseLoading && !this.baseFailed) {
      this._startBaseLoad();
    }

    if (!this.isBaseReady) {
      this.mesh.visible = false;
      this._clearDetailTimer();
      return;
    }

    this.mesh.visible = true;

    if (!highLodBlocked && camDist <= DETAIL_MAX_CAM_DIST && dot > horizonCos - 0.15) {
      this._scheduleDetailRequest(camDir);
    } else {
      this._clearDetailTimer();
    }
  }

  dispose() {
    this._disposed = true;
    this._clearDetailTimer();
    this._baseAbort?.abort();
    this._detailAbort?.abort();
    for (const entry of this._detailTiles.values()) {
      entry.bitmap?.close?.();
    }
    this._detailTiles.clear();
    if (this.mesh) {
      this.parentGroup.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
    }
    this.texture?.dispose();
    this.texture = null;
    this.baseCanvas = null;
    this.detailCanvas = null;
  }
}

export class MoonPolarCapManager {
  constructor(tileManager, parentGroup) {
    this.north = new MoonPolarCap(tileManager, parentGroup, 'NP');
    this.south = new MoonPolarCap(tileManager, parentGroup, 'SP');
    this._boundingSphere = new THREE.Sphere();
  }

  update(camDir, camDist, horizonCos, frustum, highLodBlocked) {
    this.north.update(camDir, camDist, horizonCos, frustum, this._boundingSphere, highLodBlocked);
    this.south.update(camDir, camDist, horizonCos, frustum, this._boundingSphere, highLodBlocked);
  }

  getSurfaceOffsetForBounds(minLat, maxLat) {
    const touchesNorth = maxLat > POLAR_CAP_MIN_ABS_LAT && this.north.mesh?.visible;
    const touchesSouth = minLat < -POLAR_CAP_MIN_ABS_LAT && this.south.mesh?.visible;
    return touchesNorth || touchesSouth ? POLAR_CAP_SURFACE_OFFSET : 0;
  }

  dispose() {
    this.north.dispose();
    this.south.dispose();
  }
}
