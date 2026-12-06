import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EarthBuilder } from '../core/earthBuilder.js';
import { createCrispStarfield } from '../core/celestialEnvironment.js';

const COLOR_DEFAULT = 0x4db5ff;
const COLOR_SELECTED = 0xffffff;
const COLOR_ACTIVE_MISSION = 0x22c55e;
const COLOR_HOVER = 0x93c5fd;

/**
 * Converts geographic (lat, lon) in degrees to a 3D position on a sphere of given radius,
 * matching Three.js SphereGeometry equirectangular UV mapping.
 */
export function latLonToEarthLocal(latDeg, lonDeg, radius = 1) {
  const latRad = THREE.MathUtils.degToRad(Number(latDeg) || 0);
  const lonRad = THREE.MathUtils.degToRad(Number(lonDeg) || 0);
  return new THREE.Vector3(
    Math.cos(latRad) * Math.cos(lonRad),
    Math.sin(latRad),
    -Math.cos(latRad) * Math.sin(lonRad)
  )
    .normalize()
    .multiplyScalar(radius);
}

/**
 * Interactive 3D Earth globe for browsing and selecting launch spaceports.
 */
export class EarthSpaceportViewer {
  constructor({ container, onSelectSpaceport = null, onHoverSpaceport = null } = {}) {
    this.container = container;
    this.onSelectSpaceport = onSelectSpaceport;
    this.onHoverSpaceport = onHoverSpaceport;

    this._isActive = false;
    this._isDisposed = false;
    this._rafId = null;
    this._startTime = performance.now();
    this._autoRotate = false;
    this._lightingEnabled = true;
    this._defaultCamPos = new THREE.Vector3(0.45, 0.95, 2.95);

    this._spaceports = [];
    this._selectedId = null;
    this._activeMissionSpaceportId = null;
    this._hoveredId = null;

    this._markerRecords = new Map();
    this._hitTargets = [];
    this._raycaster = new THREE.Raycaster();
    this._pointerNdc = new THREE.Vector2();
    this._pointerDownPos = null;

    this._flyAnim = null;
    this._flyQuat = new THREE.Quaternion();
    this._flyQuatIdentity = new THREE.Quaternion();
    this._flyInterpDir = new THREE.Vector3();
    this._sunDir = new THREE.Vector3(1.4, 0.55, 1.1).normalize();
    this._tempVec = new THREE.Vector3();
    this._tempNormal = new THREE.Vector3();

    this._initScene();
    this._bindEvents();
  }

  _initScene() {
    if (!this.container) return;

    this.scene = new THREE.Scene();

    const width = Math.max(1, this.container.clientWidth || 640);
    const height = Math.max(1, this.container.clientHeight || 480);

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 100);
    this.camera.position.set(0.45, 0.95, 2.95);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      logarithmicDepthBuffer: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.domElement.className = 'spaceports-earth-canvas';
    this.container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.075;
    this.controls.enablePan = false;
    this.controls.minDistance = 1.38;
    this.controls.maxDistance = 5.8;
    this.controls.rotateSpeed = 0.65;
    this.controls.zoomSpeed = 0.85;
    this.controls.autoRotate = this._autoRotate;
    this.controls.autoRotateSpeed = 0.65;
    this.controls.addEventListener('start', () => {
      this._flyAnim = null;
    });

    this.earthGroup = EarthBuilder.build({
      radius: 1,
      segments: 160,
      axialTiltDeg: 0,
    });
    this.earthGroup.userData.update(this._sunDir, 0);
    this.scene.add(this.earthGroup);

    this._markerGroup = new THREE.Group();
    this._markerGroup.name = 'SpaceportMarkers';
    this.earthGroup.userData.surfaceMesh.add(this._markerGroup);

    this._stars = createCrispStarfield({
      count: 1400,
      minRadius: 22,
      maxRadius: 48,
      minSize: 1.4,
      sizeSpan: 6.0,
      minBrightness: 0.16,
      brightnessSpan: 0.72,
    });
    this.scene.add(this._stars);

    this._hudBar = document.createElement('div');
    this._hudBar.className = 'spaceports-earth-hud';
    this._hudBar.innerHTML = `
      <span class="spaceports-earth-hud-dot"></span>
      <span>3D EARTH LAUNCH SITES</span>
      <span class="spaceports-earth-hud-sep">·</span>
      <span class="spaceports-earth-hud-hint">DRAG TO ORBIT · CLICK PIN TO SELECT</span>
    `;
    this.container.appendChild(this._hudBar);

    this._pinTooltipEl = document.createElement('div');
    this._pinTooltipEl.className = 'spaceports-earth-pin-label';
    this._pinTooltipEl.hidden = true;
    this.container.appendChild(this._pinTooltipEl);

    // Shared marker geometries
    this._dotGeom = new THREE.SphereGeometry(0.0115, 20, 20);
    this._ringGeom = new THREE.RingGeometry(0.017, 0.025, 40);
    this._outerRingGeom = new THREE.RingGeometry(0.029, 0.034, 40);
    this._hitGeom = new THREE.SphereGeometry(0.05, 12, 12);
    this._hitMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
  }

  _bindEvents() {
    if (!this.renderer?.domElement || !this.container) return;

    this._onPointerDown = (e) => {
      if (e.button !== 0) return;
      this._pointerDownPos = { x: e.clientX, y: e.clientY };
    };

    this._onPointerMove = (e) => {
      if (!this._isActive) return;
      const hitId = this._pickSpaceportAtClient(e.clientX, e.clientY);
      if (hitId !== this._hoveredId) {
        this._hoveredId = hitId;
        this.renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
        this._refreshMarkerStyles();
        this.onHoverSpaceport?.(this.getHoveredSpaceport());
      }
    };

    this._onPointerUp = (e) => {
      if (e.button !== 0 || !this._pointerDownPos) return;
      const dx = e.clientX - this._pointerDownPos.x;
      const dy = e.clientY - this._pointerDownPos.y;
      this._pointerDownPos = null;
      if (Math.hypot(dx, dy) > 5) return;

      const hitId = this._pickSpaceportAtClient(e.clientX, e.clientY);
      if (hitId) {
        this.selectSpaceport(hitId, { flyTo: true });
        this.onSelectSpaceport?.(hitId);
      }
    };

    this._onPointerLeave = () => {
      if (this._hoveredId) {
        this._hoveredId = null;
        this._refreshMarkerStyles();
        this.onHoverSpaceport?.(null);
      }
      if (this.renderer?.domElement) {
        this.renderer.domElement.style.cursor = 'grab';
      }
    };

    const canvas = this.renderer.domElement;
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', this._onPointerDown);
    canvas.addEventListener('pointermove', this._onPointerMove);
    canvas.addEventListener('pointerup', this._onPointerUp);
    canvas.addEventListener('pointerleave', this._onPointerLeave);

    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this._resize();
      });
      this._resizeObserver.observe(this.container);
    }
    this._onWindowResize = () => this._resize();
    window.addEventListener('resize', this._onWindowResize);
  }

  _pickSpaceportAtClient(clientX, clientY) {
    if (!this.renderer || !this.camera || !this._hitTargets.length) return null;
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this._pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this._pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this._raycaster.setFromCamera(this._pointerNdc, this.camera);
    const hits = this._raycaster.intersectObjects(this._hitTargets, false);
    if (!hits.length) return null;

    // Ensure picked marker is on the front-facing hemisphere
    const camDir = this._tempVec.copy(this.camera.position).normalize();
    for (const hit of hits) {
      const id = hit.object?.userData?.spaceportId;
      const rec = id ? this._markerRecords.get(id) : null;
      if (!rec) continue;
      rec.root.getWorldPosition(this._tempNormal).normalize();
      if (this._tempNormal.dot(camDir) > -0.05) {
        return id;
      }
    }
    return null;
  }

  setSpaceports(spaceports = []) {
    this._spaceports = Array.isArray(spaceports) ? spaceports : [];
    this._rebuildMarkers();
  }

  setActiveMissionSpaceport(spaceportId) {
    this._activeMissionSpaceportId = spaceportId || null;
    this._refreshMarkerStyles();
  }

  selectSpaceport(spaceportId, { flyTo = false } = {}) {
    this._selectedId = spaceportId || null;
    this._refreshMarkerStyles();
    if (flyTo && this._selectedId) {
      const rec = this._markerRecords.get(this._selectedId);
      if (rec) {
        this.flyToLatLon(rec.spaceport.lat_deg, rec.spaceport.lon_deg);
      }
    }
  }

  getSelectedSpaceport() {
    if (!this._selectedId) return null;
    return this._markerRecords.get(this._selectedId)?.spaceport || null;
  }

  getHoveredSpaceport() {
    if (!this._hoveredId) return null;
    return this._markerRecords.get(this._hoveredId)?.spaceport || null;
  }

  resetView() {
    if (!this.camera) return;
    const startDir = this.camera.position.clone().normalize();
    const startDist = this.camera.position.length();
    const endDir = this._defaultCamPos.clone().normalize();
    const endDist = this._defaultCamPos.length();
    const angularDist = startDir.angleTo(endDir);
    const durationMs = THREE.MathUtils.clamp(380 + (angularDist / Math.PI) * 380, 380, 760);

    this._flyAnim = {
      startDir,
      endDir,
      startDist,
      endDist,
      startTime: performance.now(),
      durationMs,
    };
  }

  setAutoRotate(enabled) {
    this._autoRotate = Boolean(enabled);
    if (this.controls) {
      this.controls.autoRotate = this._autoRotate && !this._flyAnim;
      this.controls.autoRotateSpeed = 0.65;
    }
    return this._autoRotate;
  }

  isAutoRotate() {
    return this._autoRotate;
  }

  setLightingEnabled(enabled) {
    this._lightingEnabled = Boolean(enabled);
    if (this.earthGroup?.userData?.update && this.camera) {
      const sunDir = this._lightingEnabled
        ? this._sunDir
        : this._tempVec.copy(this.camera.position).normalize();
      this.earthGroup.userData.update(sunDir, (performance.now() - this._startTime) / 1000);
    }
    return this._lightingEnabled;
  }

  isLightingEnabled() {
    return this._lightingEnabled;
  }

  flyToLatLon(latDeg, lonDeg) {
    if (!this.camera || !this.earthGroup) return;
    const localNormal = latLonToEarthLocal(latDeg, lonDeg, 1);
    const surfaceMesh = this.earthGroup.userData.surfaceMesh;
    surfaceMesh.updateWorldMatrix(true, false);
    const worldNormal = localNormal
      .clone()
      .applyQuaternion(surfaceMesh.getWorldQuaternion(new THREE.Quaternion()))
      .normalize();

    const startDir = this.camera.position.clone().normalize();
    const currentDist = this.camera.position.length();
    const targetDist = THREE.MathUtils.clamp(currentDist, 1.85, 2.55);
    const angularDist = startDir.angleTo(worldNormal);
    const durationMs = THREE.MathUtils.clamp(420 + (angularDist / Math.PI) * 440, 420, 860);

    this._flyAnim = {
      startDir,
      endDir: worldNormal,
      startDist: currentDist,
      endDist: targetDist,
      startTime: performance.now(),
      durationMs,
    };
  }

  _clearMarkers() {
    for (const rec of this._markerRecords.values()) {
      rec.dotMat.dispose();
      rec.ringMat.dispose();
      rec.outerRingMat.dispose();
      this._markerGroup.remove(rec.root);
    }
    this._markerRecords.clear();
    this._hitTargets = [];
  }

  _rebuildMarkers() {
    if (!this._markerGroup) return;
    this._clearMarkers();

    const zAxis = new THREE.Vector3(0, 0, 1);
    for (const sp of this._spaceports) {
      const lat = Number(sp?.lat_deg);
      const lon = Number(sp?.lon_deg);
      if (!sp?.id || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;

      const normal = latLonToEarthLocal(lat, lon, 1);
      const root = new THREE.Group();
      root.position.copy(normal).multiplyScalar(1.0035);
      root.quaternion.setFromUnitVectors(zAxis, normal);

      const dotMat = new THREE.MeshBasicMaterial({ color: COLOR_DEFAULT });
      const dotMesh = new THREE.Mesh(this._dotGeom, dotMat);
      root.add(dotMesh);

      const ringMat = new THREE.MeshBasicMaterial({
        color: COLOR_DEFAULT,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const ringMesh = new THREE.Mesh(this._ringGeom, ringMat);
      ringMesh.position.z = 0.0025;
      root.add(ringMesh);

      const outerRingMat = new THREE.MeshBasicMaterial({
        color: COLOR_DEFAULT,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const outerRingMesh = new THREE.Mesh(this._outerRingGeom, outerRingMat);
      outerRingMesh.position.z = 0.002;
      root.add(outerRingMesh);

      const hitMesh = new THREE.Mesh(this._hitGeom, this._hitMat);
      hitMesh.userData = { spaceportId: sp.id };
      root.add(hitMesh);

      this._markerGroup.add(root);
      this._hitTargets.push(hitMesh);
      this._markerRecords.set(sp.id, {
        spaceport: sp,
        root,
        dotMesh,
        dotMat,
        ringMesh,
        ringMat,
        outerRingMesh,
        outerRingMat,
      });
    }

    this._refreshMarkerStyles();
  }

  _refreshMarkerStyles() {
    for (const [id, rec] of this._markerRecords.entries()) {
      const isSelected = id === this._selectedId;
      const isActiveMission = id === this._activeMissionSpaceportId;
      const isHovered = id === this._hoveredId;

      let color = COLOR_DEFAULT;
      let scale = 1.0;
      let ringOpacity = 0.7;
      let outerRingOpacity = 0.0;

      if (isSelected) {
        color = COLOR_SELECTED;
        scale = 1.42;
        ringOpacity = 1.0;
        outerRingOpacity = 0.55;
      } else if (isActiveMission) {
        color = COLOR_ACTIVE_MISSION;
        scale = 1.28;
        ringOpacity = 0.95;
        outerRingOpacity = 0.35;
      } else if (isHovered) {
        color = COLOR_HOVER;
        scale = 1.24;
        ringOpacity = 0.92;
        outerRingOpacity = 0.28;
      }

      rec.dotMat.color.setHex(color);
      rec.ringMat.color.setHex(color);
      rec.ringMat.opacity = ringOpacity;
      rec.outerRingMat.color.setHex(color);
      rec.outerRingMat.opacity = outerRingOpacity;
      rec.outerRingMesh.scale.setScalar(1.0);
      rec.root.scale.setScalar(scale);
    }
  }

  _updatePinTooltip() {
    if (!this._pinTooltipEl || !this.camera || !this.renderer) return;
    const focusId = this._hoveredId || this._selectedId;
    const rec = focusId ? this._markerRecords.get(focusId) : null;
    if (!rec) {
      this._pinTooltipEl.hidden = true;
      return;
    }

    rec.root.getWorldPosition(this._tempVec);
    const camDir = this._tempNormal.copy(this.camera.position).normalize();
    const markerDir = this._tempVec.clone().normalize();

    if (markerDir.dot(camDir) < 0.08) {
      this._pinTooltipEl.hidden = true;
      return;
    }

    const projected = this._tempVec.clone().project(this.camera);
    if (projected.z > 1) {
      this._pinTooltipEl.hidden = true;
      return;
    }

    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;
    const x = (projected.x * 0.5 + 0.5) * width;
    const y = (-projected.y * 0.5 + 0.5) * height;

    const sp = rec.spaceport;
    const tag = `${String(sp.id).toUpperCase()} · ${sp.name || sp.id}`;
    if (this._pinTooltipEl.textContent !== tag) {
      this._pinTooltipEl.textContent = tag;
    }
    this._pinTooltipEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y - 16)}px, 0) translate(-50%, -100%)`;
    this._pinTooltipEl.hidden = false;
  }

  _resize() {
    if (this._isDisposed || !this.container || !this.renderer || !this.camera) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    if (width <= 1 || height <= 1) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  activate() {
    if (this._isDisposed || this._isActive) return;
    this._isActive = true;
    this.container?.setAttribute('aria-hidden', 'false');
    requestAnimationFrame(() => {
      if (!this._isActive || this._isDisposed) return;
      this._resize();
    });
    this._tick();
  }

  deactivate() {
    if (!this._isActive) return;
    this._isActive = false;
    this.container?.setAttribute('aria-hidden', 'true');
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._pinTooltipEl) {
      this._pinTooltipEl.hidden = true;
    }
  }

  _tick = () => {
    if (!this._isActive || this._isDisposed) return;
    this._rafId = requestAnimationFrame(this._tick);

    const now = performance.now();
    const elapsedSec = (now - this._startTime) / 1000;

    if (this._flyAnim) {
      if (this.controls) this.controls.autoRotate = false;
      const t = Math.min(1, (now - this._flyAnim.startTime) / this._flyAnim.durationMs);
      const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this._flyQuat.setFromUnitVectors(this._flyAnim.startDir, this._flyAnim.endDir);
      this._flyQuatIdentity.identity().slerp(this._flyQuat, ease);
      this._flyInterpDir
        .copy(this._flyAnim.startDir)
        .applyQuaternion(this._flyQuatIdentity)
        .normalize();
      const dist = THREE.MathUtils.lerp(this._flyAnim.startDist, this._flyAnim.endDist, ease);
      this.camera.position.copy(this._flyInterpDir.multiplyScalar(dist));
      this.controls?.target.set(0, 0, 0);
      if (t >= 1) {
        this._flyAnim = null;
        if (this.controls) this.controls.autoRotate = this._autoRotate;
      }
    } else if (this.controls && this.controls.autoRotate !== this._autoRotate) {
      this.controls.autoRotate = this._autoRotate;
    }

    this.controls?.update();
    const activeSunDir = this._lightingEnabled
      ? this._sunDir
      : this._tempVec.copy(this.camera.position).normalize();
    this.earthGroup?.userData?.update(activeSunDir, elapsedSec);

    if (this._selectedId) {
      const rec = this._markerRecords.get(this._selectedId);
      if (rec) {
        const pulse = (elapsedSec * 0.75) % 1;
        rec.outerRingMesh.scale.setScalar(0.95 + pulse * 0.65);
        rec.outerRingMat.opacity = (1 - pulse) * 0.65;
      }
    }

    this._updatePinTooltip();
    this.renderer?.render(this.scene, this.camera);
  };

  dispose() {
    if (this._isDisposed) return;
    this._isDisposed = true;
    this.deactivate();

    this._resizeObserver?.disconnect();
    window.removeEventListener('resize', this._onWindowResize);

    const canvas = this.renderer?.domElement;
    if (canvas) {
      canvas.removeEventListener('pointerdown', this._onPointerDown);
      canvas.removeEventListener('pointermove', this._onPointerMove);
      canvas.removeEventListener('pointerup', this._onPointerUp);
      canvas.removeEventListener('pointerleave', this._onPointerLeave);
    }

    this._clearMarkers();
    this._dotGeom?.dispose();
    this._ringGeom?.dispose();
    this._outerRingGeom?.dispose();
    this._hitGeom?.dispose();
    this._hitMat?.dispose();

    this.earthGroup?.userData?.dispose?.();
    if (this._stars) {
      this._stars.geometry.dispose();
      this._stars.material.dispose();
    }

    this.controls?.dispose();
    this.renderer?.dispose();
    canvas?.remove();
    this._hudBar?.remove();
    this._pinTooltipEl?.remove();
  }
}
