import * as THREE from 'three';
import { createSkyVisuals } from '../lunar-horizon/sky-render.js';
import { imageryPlan, loadImageryBatch } from '../lunar-horizon/imagery.js';
import {
  DAY,
  MINUTE,
  effectiveStep,
  solarMargin,
  darknessIntervals,
  longestDarkness,
  earliestWindow,
} from '../lunar-horizon/mission.js';
import { createLander, seatLander } from '../lunar-horizon/lander.js';
import { landingSurface } from '../lunar-horizon/terrain-mesh.js';
import {
  direction,
  interpolate,
  horizonAt,
  D,
  integrate,
  integrateOverlap,
  landerOrbitPosition,
} from '../lunar-horizon/math.js';
import { GLOBAL_WIDTH, GLOBAL_HEIGHT, loadPackedDem } from '../lunar-horizon/dem.js';

const IS_LITTLE_ENDIAN = new Uint16Array(new Uint8Array([1, 0]).buffer)[0] === 1;
const MIN_SIM_MS = Date.UTC(2000, 0, 1, 0, 0, 0);
const MAX_START_MS = Date.UTC(2100, 10, 30, 23, 59, 0);
const MAX_END_MS = Date.UTC(2100, 11, 31, 23, 0, 0);

const fmt = (v, n = 1) =>
  new Intl.NumberFormat('en-GB', {
    maximumFractionDigits: n,
    minimumFractionDigits: n,
  }).format(v);
const deg = (v) => `${fmt(v)}°`;
const dateLabel = (time, full = false) =>
  new Date(time).toLocaleString('en-GB', {
    timeZone: 'UTC',
    day: '2-digit',
    month: '2-digit',
    ...(full ? { year: 'numeric', hour: '2-digit', minute: '2-digit' } : {}),
  });

function formatSignedDeg(value) {
  const rounded = Math.abs(value) < 0.05 ? 0 : value;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${fmt(Math.abs(rounded), 1)}°`;
}

function resolutionText(res) {
  if (res === 3790) return 'Overview DEM · ≈3.8 km grid';
  if (res === 20) return 'Polar LOLA DEM · 20 m grid';
  if (res === 60) return 'Stereo terrain · SLDEM2015 · ≈60 m grid';
  if (res === 30) return 'Landing-site LOLA DEM · ≈30 m grid';
  if (res === 118) return 'Detailed LOLA DEM · ≈118 m grid';
  if (res === 474) return 'Regional LOLA DEM · ≈474 m grid';
  return `Polar DEM · ${res} m/pixel`;
}

/**
 * Native 3D Lunar Surface Simulator viewport integrated into Main UI (#surface-viewport).
 * Manages Three.js terrain, sky visuals, lander inspection, ephemeris analysis, and
 * synchronization with TimelineController, #surface-top-hud, #panel-surface-params, and #panel-info.
 */
export class SurfaceViewport {
  constructor({
    container,
    paramsContainer = null,
    timelineContainer = null,
    onHudStateChange = null,
    onTelemetryChange = null,
    onTimeChange = null,
    onStatusChange = null,
  } = {}) {
    this.container = container;
    this.paramsContainer = paramsContainer;
    this.timelineContainer = timelineContainer;
    this.onHudStateChange = onHudStateChange;
    this.onTelemetryChange = onTelemetryChange;
    this.onTimeChange = onTimeChange;
    this.onStatusChange = onStatusChange;

    this._isActive = false;
    this._isDisposed = false;
    this._initialized = false;
    this._rafId = null;
    this._playing = false;
    this._lastFrame = 0;

    this._webglAvailable = true;
    this._scene = null;
    this._camera = null;
    this._renderer = null;
    this._ambientLight = null;
    this._light = null;
    this._reliefKey = null;
    this._reliefFill = null;
    this._skyVisuals = null;
    this._sunGlow = null;
    this._lander = null;
    this._resizeObserver = null;
    this._timelineResizeObserver = null;

    this._reliefLighting = false;
    this._solarIntensity = 0;
    this._imageryEnabled = true;
    this._wireframeEnabled = false;
    this._discMagnification = 3;
    this._showSkyElevations = false;
    this._inspectingLander = false;
    this._cameraBaseHeight = 1.7;
    this._az = 0;
    this._pitch = 4;
    this._orbitAzimuth = 140;
    this._orbitElevation = 24;
    this._orbitRadius = 9.5;
    this._observerView = null;
    this._drag = null;

    this._mesh = null;
    this._overview = null;
    this._orbitalTexture = null;
    this._orbitalDetailTexture = null;
    this._imageryRequest = null;
    this._imageryLabel = '';

    this._globalDem = null;
    this._near = null;
    this._far = null;
    this._nm = null;
    this._fm = null;
    this._polarDemRequest = null;
    this._detailTileCache = new Map();

    this._terrainWorker = null;
    this._nextWorkerJobId = 1;
    this._workerJobs = new Map();
    this._workerCacheState = { global: null, near: null, far: null };

    this._terrain = null;
    this._ephem = null;
    this._analysis = [];
    this._mission = null;
    this._recommendedWindow = null;
    this._t = Date.now();
    this._version = 0;
    this._landerSurface = null;
    this._landerBounds = new THREE.Sphere();
    this._skyBodyReadouts = { sun: null, earth: null };
    this._discCenter = new THREE.Vector3();
    this._projectedDisc = new THREE.Vector3();

    this._dom = {};
    this._paramDom = {};
    this._timelineDom = {};
    this._bottomDom = {};
    this._activeMissionMeta = null;

    this._onLoop = this._loop.bind(this);
  }

  _initOnce() {
    if (this._initialized || !this.container) return;
    this._initialized = true;

    this._buildViewportDOM();
    this._buildParamsDOM();
    this._buildTimelineDOM();
    this._bindBottomDockDom();
    this._initThree();
    this._bindEvents();
  }

  _buildViewportDOM() {
    this.container.innerHTML = `
      <div class="surface-canvas-host" data-surface="canvas-host"></div>
      <div class="surface-sky-label" data-surface="sun-label" style="display:none">SUN</div>
      <div class="surface-sky-label" data-surface="earth-label" style="display:none">EARTH</div>
      <div class="surface-viewport-toolbar" aria-label="Surface Camera and Display Tools">
        <button
          type="button"
          class="surface-toolbar-collapse-btn right-toolbar-collapse-btn section-arrow-btn"
          data-surface="toolbar-collapse"
          title="Collapse / Expand Camera & Display Tools"
          aria-expanded="true"
        >
          <svg viewBox="0 0 16 16" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.8">
            <path d="M4 6l4 4 4-4" />
          </svg>
        </button>
        <div class="surface-toolbar-body right-toolbar-body" data-surface="toolbar-body">
          <div class="lunar-compass" title="Camera Heading / Sun Bearing">
            <span class="compass-n">N</span>
            <svg data-surface="compass-needle" viewBox="0 0 24 24" width="20" height="20">
              <path d="M12 3l2.8 9H9.2L12 3z" fill="#ef4444" />
              <path d="M12 21l-2.8-9h5.6L12 21z" fill="#525f70" />
            </svg>
            <span data-surface="compass-sun-dot" class="compass-sun-dot" title="Sun Bearing" hidden></span>
          </div>
          <span class="compass-heading-pill" data-surface="compass" title="Observer Heading">N · 000°</span>

          <div class="right-btn-stack">
            <button type="button" class="right-tool-btn" data-surface="look-sun" title="Find & Look at Sun">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1" />
              </svg>
            </button>
            <button type="button" class="right-tool-btn" data-surface="look-earth" title="Find & Look at Earth">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6">
                <circle cx="12" cy="12" r="9" />
                <path d="M3.6 9h16.8M3.6 15h16.8M12 3a13 13 0 0 1 0 18" />
              </svg>
            </button>
            <button type="button" class="right-tool-btn" data-surface="look-north" title="Face North (000°)">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
            </button>
            <button type="button" class="right-tool-btn right-tool-text" data-surface="inspect-lander" aria-pressed="false" title="Orbit around the lander / Observer view">LND</button>
            <button type="button" class="right-tool-btn right-tool-text active" data-surface="imagery" aria-pressed="true" title="Toggle LRO WAC Orbital Imagery">IMG</button>
            <button type="button" class="right-tool-btn right-tool-text" data-surface="relief-light" aria-pressed="false" title="Toggle Terrain Relief Lighting">LIT</button>
            <button type="button" class="right-tool-btn right-tool-text" data-surface="wireframe" aria-pressed="false" title="Toggle Terrain Wireframe">WIR</button>
            <button type="button" class="right-tool-btn right-tool-text active" data-surface="disc-scale" aria-pressed="true" title="Toggle between 3× display and true angular size">×3</button>
            <button type="button" class="right-tool-btn right-tool-text" data-surface="sky-elevation" aria-pressed="false" title="Show Sun & Earth elevation angles above horizon (°)">EL°</button>
          </div>
        </div>
      </div>
    `;

    const q = (sel) => this.container.querySelector(`[data-surface="${sel}"]`);
    this._dom = {
      canvasHost: q('canvas-host'),
      sunLabel: q('sun-label'),
      earthLabel: q('earth-label'),
      toolbarCollapse: q('toolbar-collapse'),
      toolbarBody: q('toolbar-body'),
      compassNeedle: q('compass-needle'),
      compassSunDot: q('compass-sun-dot'),
      compass: q('compass'),
      inspectLander: q('inspect-lander'),
      lookSun: q('look-sun'),
      lookEarth: q('look-earth'),
      lookNorth: q('look-north'),
      reliefLight: q('relief-light'),
      imagery: q('imagery'),
      wireframe: q('wireframe'),
      discScale: q('disc-scale'),
      skyElevation: q('sky-elevation'),
    };
  }

  _buildTimelineDOM() {
    const mount = this.timelineContainer || document.getElementById('surface-timeline-mount');
    if (!mount) return;
    mount.innerHTML = `
      <section class="surface-scene-console" data-st="console" aria-label="Surface mission timeline">
        <div class="surface-timeline-bar">
          <div class="surface-timeline-controls-box">
            <div class="surface-timeline-transport-row">
              <div class="surface-timeline-btn-group">
                <button type="button" class="tl-btn" data-st="play" disabled aria-label="Play">▶</button>
                <select class="tl-speed-select" data-st="speed" aria-label="Playback speed">
                  <option value="3600">1 hr/s</option>
                  <option value="21600" selected>6 hr/s</option>
                  <option value="86400">1 d/s</option>
                </select>
              </div>
              <span class="tl-duration-pill" data-st="duration">—</span>
            </div>
            <div class="surface-timeline-date-row">
              <span class="timeline-utc-readout" data-st="current-time">— UTC</span>
            </div>
          </div>

          <div class="surface-timeline-track-area" data-st="track-area">
            <div class="timeline-scrubber-row">
              <span class="time-bound" data-st="start-label">Landing</span>
              <input type="range" data-st="time" min="0" max="1000" value="0" disabled aria-label="Mission time scrubber" />
              <span class="time-bound" data-st="end-label">Mission end</span>
            </div>
            <div class="timeline-tracks">
              <span class="track-name sun-track">SUN</span>
              <canvas class="track-bar sun-track" data-st="sun-track" height="10" aria-label="Sunlight intervals"></canvas>
              <span class="track-total sun-track" data-st="sun-total">—</span>
              <span class="track-name earth-track">EARTH</span>
              <canvas class="track-bar earth-track" data-st="earth-track" height="10" aria-label="Earth visibility intervals"></canvas>
              <span class="track-total earth-track" data-st="earth-total">—</span>
              <div class="track-marker-area" aria-hidden="true">
                <span class="surface-track-time-marker" data-st="marker" hidden></span>
              </div>
            </div>
          </div>
        </div>
      </section>
    `;

    const q = (sel) => mount.querySelector(`[data-st="${sel}"]`);
    this._timelineDom = {
      console: q('console'),
      play: q('play'),
      speed: q('speed'),
      duration: q('duration'),
      currentTime: q('current-time'),
      trackArea: q('track-area'),
      startLabel: q('start-label'),
      endLabel: q('end-label'),
      time: q('time'),
      sunTrack: q('sun-track'),
      sunTotal: q('sun-total'),
      earthTrack: q('earth-track'),
      earthTotal: q('earth-total'),
      marker: q('marker'),
    };
  }

  _bindBottomDockDom() {
    this._bottomDom = {
      cameraLift: document.getElementById('surface-camera-lift'),
      eyeLabel: document.getElementById('surface-eye-label'),
      lookDown: document.getElementById('surface-look-down'),
      resetLift: document.getElementById('surface-reset-lift'),
      missionLoading: document.getElementById('surface-mission-loading-row'),
      missionProgress: document.getElementById('surface-mission-progress'),
      missionProgressCount: document.getElementById('surface-mission-progress-count'),
      imageryLoading: document.getElementById('surface-imagery-loading-row'),
      imageryProgress: document.getElementById('surface-imagery-progress'),
      imageryProgressCount: document.getElementById('surface-imagery-progress-count'),
    };
  }

  _buildParamsDOM() {
    if (!this.paramsContainer) return;
    const nowMs = Date.now();
    const startDefault = new Date(nowMs).toISOString().slice(0, 16);
    const endDefault = new Date(nowMs + 30 * DAY).toISOString().slice(0, 16);

    this.paramsContainer.innerHTML = `
      <form class="surface-params-form" data-sp="form">
        <div class="surface-params-section">
          <div class="surface-params-header">SITE &amp; OBSERVER</div>
          <div class="surface-params-grid">
            <label class="surface-field">
              <span>LATITUDE (°)</span>
              <input type="text" data-sp="lat" value="-89.45000" inputmode="decimal" />
            </label>
            <label class="surface-field">
              <span>LONGITUDE (°E)</span>
              <input type="text" data-sp="lon" value="222.40000" inputmode="decimal" />
            </label>
            <label class="surface-field">
              <span>OBSERVER HEIGHT (m)</span>
              <input type="number" data-sp="height" min="0.1" max="100" step="0.1" value="1.7" />
            </label>
            <label class="surface-field">
              <span>DARK LIMIT (days)</span>
              <input type="number" data-sp="dark-limit" min="0" max="365" step="0.25" value="3" />
            </label>
          </div>
        </div>

        <div class="surface-params-section">
          <div class="surface-params-header">SIMULATION WINDOW (UTC)</div>
          <div class="surface-params-stack">
            <label class="surface-field">
              <span>START UTC</span>
              <input type="datetime-local" data-sp="start" value="${startDefault}" />
            </label>
            <label class="surface-field">
              <span>END UTC</span>
              <input type="datetime-local" data-sp="end" value="${endDefault}" />
            </label>
            <label class="surface-field">
              <span>EPHEMERIS STEP</span>
              <select data-sp="step">
                <option value="5">5 min</option>
                <option value="15">15 min</option>
                <option value="30" selected>30 min</option>
                <option value="60">60 min</option>
                <option value="180">180 min</option>
              </select>
            </label>
          </div>
        </div>

        <div class="surface-params-actions">
          <button type="submit" class="surface-calc-btn" data-sp="calculate">CALCULATE SURFACE ↗</button>
          <button type="button" class="surface-export-btn" data-sp="export" disabled>EXPORT CSV</button>
        </div>

        <div class="surface-progress-block" data-sp="mission-loading" hidden>
          <progress data-sp="mission-progress" max="100" value="0"></progress>
          <span data-sp="mission-progress-count"></span>
        </div>
        <div class="surface-progress-block" data-sp="imagery-loading" hidden>
          <progress data-sp="imagery-progress" max="100" value="0"></progress>
          <span data-sp="imagery-progress-count"></span>
        </div>
        <div class="surface-status-line" data-sp="status">Ready for surface terrain calculation.</div>

        <div class="surface-suitability-card" data-sp="suitability-card">
          <div class="surface-params-header">HORIZON SUITABILITY</div>
          <div class="surface-suitability-title" data-sp="suitability-title">Mission suitability</div>
          <div class="surface-suitability-meta" data-sp="date-range">—</div>
          <p class="surface-suitability-text" data-sp="dark-result">Waiting for calculation.</p>
          <p class="surface-suitability-text" data-sp="earth-outage"></p>
          <p class="surface-suitability-text surface-suitability-alt" data-sp="alternative"></p>
          <div class="surface-suitability-actions">
            <button type="button" class="surface-mini-btn" data-sp="apply-window" hidden>APPLY WINDOW</button>
            <button type="button" class="surface-mini-btn" data-sp="retry-window" hidden>RETRY</button>
          </div>
          <div class="surface-totals-grid">
            <div class="surface-total-item">
              <span>SUNLIT</span>
              <strong data-sp="sun-total">—</strong>
            </div>
            <div class="surface-total-item">
              <span>EARTH VIS</span>
              <strong data-sp="earth-total">—</strong>
            </div>
            <div class="surface-total-item">
              <span>BOTH</span>
              <strong data-sp="both-total">—</strong>
            </div>
          </div>
        </div>
      </form>
    `;

    const q = (sel) => this.paramsContainer.querySelector(`[data-sp="${sel}"]`);
    this._paramDom = {
      form: q('form'),
      lat: q('lat'),
      lon: q('lon'),
      height: q('height'),
      darkLimit: q('dark-limit'),
      start: q('start'),
      end: q('end'),
      step: q('step'),
      calculate: q('calculate'),
      exportBtn: q('export'),
      missionLoading: q('mission-loading'),
      missionProgress: q('mission-progress'),
      missionProgressCount: q('mission-progress-count'),
      imageryLoading: q('imagery-loading'),
      imageryProgress: q('imagery-progress'),
      imageryProgressCount: q('imagery-progress-count'),
      status: q('status'),
      suitabilityCard: q('suitability-card'),
      suitabilityTitle: q('suitability-title'),
      dateRange: q('date-range'),
      darkResult: q('dark-result'),
      earthOutage: q('earth-outage'),
      alternative: q('alternative'),
      applyWindow: q('apply-window'),
      retryWindow: q('retry-window'),
      sunTotal: q('sun-total'),
      earthTotal: q('earth-total'),
      bothTotal: q('both-total'),
    };
  }

  _initThree() {
    this._scene = new THREE.Scene();
    this._scene.background = new THREE.Color('#030508');
    this._camera = new THREE.PerspectiveCamera(65, 1, 0.15, 2000000);
    this._camera.rotation.order = 'YXZ';

    try {
      this._renderer = new THREE.WebGLRenderer({
        antialias: true,
        logarithmicDepthBuffer: true,
        powerPreference: 'high-performance',
      });
      this._renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this._renderer.setClearColor(0x030508);
      this._renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this._renderer.toneMappingExposure = 1.25;
    } catch {
      this._webglAvailable = false;
      const canvas = document.createElement('canvas');
      this._renderer = {
        domElement: canvas,
        capabilities: { getMaxAnisotropy: () => 1 },
        setSize(w, h) {
          canvas.width = w;
          canvas.height = h;
        },
        render() {},
        dispose() {},
      };
      const notice = document.createElement('div');
      notice.className = 'surface-webgl-notice';
      notice.innerHTML =
        '<strong>WebGL 2 is required for the 3D surface view</strong><span>Mission calculations remain available in Surface Controls.</span>';
      this.container.appendChild(notice);
    }

    this._dom.canvasHost.appendChild(this._renderer.domElement);

    this._ambientLight = new THREE.AmbientLight(0x8b9eaf, 0.19);
    this._light = new THREE.DirectionalLight(0xfff0da, 3.1);
    this._reliefKey = new THREE.DirectionalLight(0xffeed8, 1.9);
    this._reliefFill = new THREE.DirectionalLight(0xb9d1f0, 0.38);
    this._reliefKey.position.set(-9, 3, -6);
    this._reliefFill.position.set(6, 4, 8);
    this._scene.add(this._ambientLight, this._light, this._light.target, this._reliefKey, this._reliefFill);
    this._applyLighting();

    this._skyVisuals = createSkyVisuals(this._scene, this._webglAvailable);

    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = glowCanvas.height = 128;
    const ctx = glowCanvas.getContext('2d');
    const halo = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    halo.addColorStop(0, 'rgba(255,241,173,0.95)');
    halo.addColorStop(0.16, 'rgba(255,196,77,0.65)');
    halo.addColorStop(0.47, 'rgba(255,137,31,0.16)');
    halo.addColorStop(1, 'rgba(255,110,0,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 128, 128);
    const glowTexture = new THREE.CanvasTexture(glowCanvas);
    glowTexture.colorSpace = THREE.SRGBColorSpace;
    this._sunGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture,
        blending: THREE.AdditiveBlending,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      })
    );
    this._sunGlow.visible = false;
    this._scene.add(this._sunGlow);

    this._lander = createLander();
    this._lander.visible = false;
    this._scene.add(this._lander);

    this._resizeObserver = new ResizeObserver(() => this._handleResize());
    this._resizeObserver.observe(this._dom.canvasHost);
    this._handleResize();
    this._orient();
  }

  _handleResize() {
    if (!this._dom.canvasHost || !this._renderer || !this._camera) return;
    const w = this._dom.canvasHost.clientWidth;
    const h = this._dom.canvasHost.clientHeight;
    if (!w || !h) return;
    this._renderer.setSize(w, h, false);
    this._camera.aspect = w / h;
    this._camera.updateProjectionMatrix();
    if (this._inspectingLander && !this._overview) this._orientLanderOrbit();
  }

  _bindEvents() {
    const el = this._renderer.domElement;
    el.addEventListener('pointerdown', (event) => {
      this._drag = {
        id: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        azimuth: this._inspectingLander ? this._orbitAzimuth : this._az,
        elevation: this._inspectingLander ? this._orbitElevation : this._pitch,
      };
      el.setPointerCapture?.(event.pointerId);
    });

    el.addEventListener('pointermove', (event) => {
      if (this._drag?.id !== event.pointerId) return;
      const dx = (event.clientX - this._drag.x) * 0.15;
      const dy = (event.clientY - this._drag.y) * 0.15;
      if (this._inspectingLander) {
        if (this._overview) return;
        this._orbitAzimuth = (this._drag.azimuth + dx) % 360;
        this._orbitElevation = Math.max(5, Math.min(85, this._drag.elevation + dy));
        this._orientLanderOrbit();
      } else {
        this._az = (this._drag.azimuth - dx) % 360;
        this._pitch = Math.max(-85, Math.min(85, this._drag.elevation + dy));
        this._orient();
      }
    });

    const endDrag = (event) => {
      if (this._drag?.id === event.pointerId) this._drag = null;
    };
    for (const evt of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      el.addEventListener(evt, endDrag);
    }

    el.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        const minimum = this._inspectingLander ? 30 : 5;
        this._setFieldOfView(Math.max(minimum, Math.min(95, this._camera.fov + event.deltaY * 0.035)));
        if (this._inspectingLander && !this._overview) this._orientLanderOrbit();
      },
      { passive: false }
    );

    this._dom.toolbarCollapse?.addEventListener('click', () => {
      const body = this._dom.toolbarBody;
      const btn = this._dom.toolbarCollapse;
      if (!body || !btn) return;
      const collapsed = body.classList.toggle('collapsed');
      btn.classList.toggle('collapsed', collapsed);
      btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    });

    this._dom.inspectLander?.addEventListener('click', () => this.toggleLanderView());
    this._dom.lookSun?.addEventListener('click', () => this.look('sun'));
    this._dom.lookEarth?.addEventListener('click', () => this.look('earth'));
    this._dom.lookNorth?.addEventListener('click', () => this.focusNorth());
    this._dom.reliefLight?.addEventListener('click', () => this.toggleReliefLighting());
    this._dom.imagery?.addEventListener('click', () => this.toggleImagery());
    this._dom.wireframe?.addEventListener('click', () => this.toggleWireframe());
    this._dom.discScale?.addEventListener('click', () => this.toggleDiscScale());
    this._dom.skyElevation?.addEventListener('click', () => this.toggleSkyElevations());
    this._bottomDom.cameraLift?.addEventListener('input', () => {
      if (this._inspectingLander) this._setLanderView(false);
      else this._updateCameraLift();
    });
    this._bottomDom.lookDown?.addEventListener('click', () => this.lookDown());
    this._bottomDom.resetLift?.addEventListener('click', () => this.resetLift());

    this._timelineDom.play?.addEventListener('click', () => {
      if (!this._mission || !this._ephem) return;
      if (!this._playing && this._t >= this._mission.end) {
        this._t = this._mission.start;
      }
      this._setPlaying(!this._playing);
      this._updateSceneAtTime();
      this.onTimeChange?.(new Date(this._t));
    });

    this._timelineDom.time?.addEventListener('input', () => {
      if (!this._mission || !this._ephem) return;
      this._setPlaying(false);
      const frac = Number(this._timelineDom.time.valueAsNumber || 0) / 1000;
      this._t = this._mission.start + frac * (this._mission.end - this._mission.start);
      this._updateSceneAtTime();
      this.onTimeChange?.(new Date(this._t));
    });

    if (this._timelineDom.trackArea) {
      this._timelineResizeObserver = new ResizeObserver(() => this._drawTracks());
      this._timelineResizeObserver.observe(this._timelineDom.trackArea);
    }

    this._paramDom.form?.addEventListener('submit', (e) => {
      e.preventDefault();
      void this.calculate();
    });
    this._paramDom.exportBtn?.addEventListener('click', () => this._exportCsv());
    this._paramDom.retryWindow?.addEventListener('click', () => {
      if (this._mission && this._terrain) void this._assessMission(this._mission, this._terrain, this._version);
    });
    this._paramDom.applyWindow?.addEventListener('click', () => {
      if (!this._recommendedWindow) return;
      this._paramDom.start.value = new Date(this._recommendedWindow.start).toISOString().slice(0, 16);
      this._paramDom.end.value = new Date(this._recommendedWindow.end).toISOString().slice(0, 16);
      void this.calculate();
    });
  }

  async activate(targetData = {}) {
    this._initOnce();
    this._isActive = true;
    this.container.setAttribute('aria-hidden', 'false');
    this._handleResize();

    if (!this._rafId) {
      this._lastFrame = 0;
      this._rafId = requestAnimationFrame(this._onLoop);
    }
    requestAnimationFrame(() => this._drawTracks());

    const hasTarget = Number.isFinite(Number(targetData?.lat)) && Number.isFinite(Number(targetData?.lon));
    if (hasTarget) {
      this._applyTargetInputs(targetData);
    }

    this._emitHudState();

    if (!this._globalDem) {
      this._setStatus('Loading global lunar elevation model…');
      this._setBusy(true);
      try {
        this._globalDem = await loadPackedDem('/lunar-horizon/global-dem.bin', GLOBAL_WIDTH, GLOBAL_HEIGHT);
      } catch (err) {
        this._setStatus(`Could not load global DEM: ${err.message}`, true);
        this._setBusy(false);
        return;
      }
    }

    const latVal = this._readCoordSafe(this._paramDom.lat);
    const lonVal = this._readCoordSafe(this._paramDom.lon);
    const sameSite =
      this._terrain &&
      latVal !== null &&
      lonVal !== null &&
      Math.abs(this._terrain.lat - latVal) < 1e-4 &&
      Math.abs(this._terrain.lon - lonVal) < 1e-4;

    if (!sameSite || !this._ephem) {
      await this.calculate();
    } else if (targetData?.date instanceof Date && Number.isFinite(targetData.date.getTime())) {
      this.setTime(targetData.date);
    }
  }

  deactivate() {
    this._isActive = false;
    this._setPlaying(false);
    this.container?.setAttribute('aria-hidden', 'true');
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  _applyTargetInputs(targetData) {
    if (!this._paramDom.lat) return;
    if (Number.isFinite(Number(targetData.lat))) {
      this._paramDom.lat.value = Math.max(-90, Math.min(90, Number(targetData.lat))).toFixed(5);
    }
    if (Number.isFinite(Number(targetData.lon))) {
      this._paramDom.lon.value = Math.max(-180, Math.min(180, Number(targetData.lon))).toFixed(5);
    }
    if (targetData.date instanceof Date && Number.isFinite(targetData.date.getTime())) {
      const startMs = Math.max(MIN_SIM_MS, Math.min(MAX_START_MS, targetData.date.getTime()));
      const curStart = Date.parse(`${this._paramDom.start.value}Z`);
      const curEnd = Date.parse(`${this._paramDom.end.value}Z`);
      const dur =
        Number.isFinite(curStart) && Number.isFinite(curEnd) && curEnd > curStart && curEnd - curStart <= 365 * DAY
          ? curEnd - curStart
          : 30 * DAY;
      const endMs = Math.min(MAX_END_MS, startMs + dur);
      this._paramDom.start.value = new Date(startMs).toISOString().slice(0, 16);
      this._paramDom.end.value = new Date(endMs).toISOString().slice(0, 16);
    }
    if (targetData.missionName || targetData.pointName) {
      this._activeMissionMeta = {
        missionName: targetData.missionName || this._activeMissionMeta?.missionName || '',
        pointName: targetData.pointName || '',
      };
    }
  }

  setMissionMeta(meta) {
    this._activeMissionMeta = meta || null;
    this._emitHudState();
  }

  getMissionWindow() {
    return this._mission ? { start: this._mission.start, end: this._mission.end } : null;
  }

  setTime(date) {
    if (!this._ephem || !this._terrain || !this._mission) return;
    const ms = date instanceof Date ? date.getTime() : Number(date);
    if (!Number.isFinite(ms)) return;
    this._t = Math.max(this._mission.start, Math.min(this._mission.end, ms));
    this._updateSceneAtTime();
  }

  selectPoint({ lat, lon, pointName = '', date = null } = {}) {
    if (!this._initialized) return;
    this._applyTargetInputs({ lat, lon, pointName, date });
    if (this._isActive) {
      void this.calculate();
    }
  }

  toggleLanderView() {
    this._setLanderView(!this._inspectingLander);
  }

  _setLanderView(on) {
    if (this._overview || on === this._inspectingLander || (on && !this._terrain)) return;
    this._drag = null;
    this._inspectingLander = on;
    const btn = this._dom.inspectLander;
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      btn.classList.toggle('active', on);
      btn.textContent = on ? 'OBS' : 'LND';
      btn.title = on ? 'Return to Observer surface view' : 'Orbit around the lander';
    }
    if (on) {
      this._observerView = { az: this._az, pitch: this._pitch, fov: this._camera.fov };
      this._orbitAzimuth = 140;
      this._orbitElevation = 24;
      this._setFieldOfView(55);
      this._orientLanderOrbit();
    } else if (this._observerView) {
      this._az = this._observerView.az;
      this._pitch = this._observerView.pitch;
      this._setFieldOfView(this._observerView.fov);
      this._camera.position.x = 0;
      this._camera.position.z = 0;
      this._orient();
      this._updateCameraLift();
    }
  }

  toggleReliefLighting() {
    this._reliefLighting = !this._reliefLighting;
    this._applyLighting();
  }

  _applyLighting() {
    if (!this._ambientLight) return;
    this._ambientLight.intensity = this._reliefLighting ? 0.66 : 0.19;
    this._light.intensity = this._reliefLighting ? 0 : this._solarIntensity;
    this._reliefKey.visible = this._reliefFill.visible = this._reliefLighting;
    if (this._dom.reliefLight) {
      this._dom.reliefLight.setAttribute('aria-pressed', String(this._reliefLighting));
      this._dom.reliefLight.classList.toggle('active', this._reliefLighting);
    }
  }

  toggleImagery() {
    this._imageryEnabled = !this._imageryEnabled;
    this._applyImagery();
  }

  _applyImagery() {
    if (this._dom.imagery) {
      this._dom.imagery.setAttribute('aria-pressed', String(this._imageryEnabled));
      this._dom.imagery.classList.toggle('active', this._imageryEnabled);
    }
    if (!this._mesh) return;
    this._mesh.material.map = this._imageryEnabled && this._orbitalTexture ? this._orbitalTexture : null;
    this._mesh.material.color.set(this._mesh.material.map ? 0xffffff : 0x898783);
    this._mesh.material.needsUpdate = true;
  }

  toggleWireframe() {
    this._wireframeEnabled = !this._wireframeEnabled;
    if (this._dom.wireframe) {
      this._dom.wireframe.setAttribute('aria-pressed', String(this._wireframeEnabled));
      this._dom.wireframe.classList.toggle('active', this._wireframeEnabled);
    }
    if (this._mesh) this._mesh.material.wireframe = this._wireframeEnabled;
  }

  toggleDiscScale() {
    this._discMagnification = this._discMagnification === 3 ? 1 : 3;
    const btn = this._dom.discScale;
    if (btn) {
      btn.textContent = this._discMagnification === 3 ? '×3' : '1:1';
      btn.setAttribute('aria-pressed', String(this._discMagnification === 3));
      btn.classList.toggle('active', this._discMagnification === 3);
    }
    if (this._ephem && this._terrain && !this._overview) {
      this._updateSkyObjects(this._evaluate(this._t));
    }
  }

  toggleSkyElevations() {
    this._showSkyElevations = !this._showSkyElevations;
    if (this._dom.skyElevation) {
      this._dom.skyElevation.setAttribute('aria-pressed', String(this._showSkyElevations));
      this._dom.skyElevation.classList.toggle('active', this._showSkyElevations);
    }
    this._refreshSkyLabels();
    if (this._ephem && this._terrain && !this._overview) {
      this._updateSkyObjects(this._evaluate(this._t));
    } else {
      this._skyVisuals?.updateGuides({ show: false });
    }
  }

  focusNorth() {
    if (this._inspectingLander) this._setLanderView(false);
    this._az = 0;
    this._pitch = 4;
    this._orient();
  }

  lookDown() {
    if (this._inspectingLander) this._setLanderView(false);
    if (this._bottomDom.cameraLift && !this._bottomDom.cameraLift.valueAsNumber) {
      this._bottomDom.cameraLift.value = this._bottomDom.cameraLift.max;
    }
    this._updateCameraLift();
    this._pitch = -85;
    this._orient();
  }

  resetLift() {
    if (this._inspectingLander) this._setLanderView(false);
    if (this._bottomDom.cameraLift) this._bottomDom.cameraLift.value = '0';
    this._updateCameraLift();
    this._pitch = 4;
    this._orient();
  }

  look(body) {
    if (!this._ephem || this._overview) return;
    if (this._inspectingLander) this._setLanderView(false);
    this._updateSkyObjects(this._evaluate(this._t));
    const target = body === 'sun' ? this._skyVisuals.sun : this._skyVisuals.earth;
    const relative = target.position.clone().sub(this._camera.position);
    this._az = (Math.atan2(relative.x, -relative.z) / D + 360) % 360;
    this._pitch = Math.atan2(relative.y, Math.hypot(relative.x, relative.z)) / D;
    this._orient();
  }

  _setFieldOfView(value) {
    this._camera.fov = value;
    this._camera.updateProjectionMatrix();
    this._emitHudState();
  }

  _updateCameraLift(updateSky = true) {
    const lift = Number(this._bottomDom.cameraLift?.value || 0);
    if (this._bottomDom.eyeLabel) {
      this._bottomDom.eyeLabel.textContent = lift < 1000 ? `${fmt(lift, 0)} m` : `${fmt(lift / 1000, 2)} km`;
    }
    if (this._terrain && !this._overview) {
      this._camera.position.y = this._cameraBaseHeight + lift;
      if (updateSky && this._ephem) this._updateSkyObjects(this._evaluate(this._t));
    }
  }

  _orient() {
    this._camera.rotation.set(this._pitch * D, -this._az * D, 0);
    this._updateCompass(this._az);
  }

  _orientLanderOrbit() {
    const target = this._landerBounds.center;
    this._camera.position.fromArray(
      landerOrbitPosition(
        target.toArray(),
        this._orbitAzimuth,
        this._orbitElevation,
        this._orbitRadius,
        this._landerBounds.radius,
        this._camera.fov,
        this._camera.aspect,
        this._landerSurface.heightAt
      )
    );
    this._camera.lookAt(target);
    this._updateCompass(this._orbitAzimuth + 180);
    if (this._ephem) this._updateSkyObjects(this._evaluate(this._t));
  }

  _updateCompass(heading, sunAz = NaN) {
    const angle = ((heading % 360) + 360) % 360;
    if (this._dom.compass) {
      const dir = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(angle / 45) % 8];
      this._dom.compass.textContent = `${dir} · ${String(Math.round(angle) % 360).padStart(3, '0')}°`;
    }
    if (this._dom.compassNeedle) {
      this._dom.compassNeedle.style.transform = `rotate(${-angle}deg)`;
    }
    if (this._dom.compassSunDot) {
      const resolvedSunAz = Number.isFinite(sunAz)
        ? sunAz
        : this._ephem
          ? interpolate(this._ephem.sun, this._t)[1]
          : NaN;
      if (Number.isFinite(resolvedSunAz)) {
        const relDeg = (resolvedSunAz - angle + 360) % 360;
        this._dom.compassSunDot.hidden = false;
        this._dom.compassSunDot.style.transform = `translate(-50%, -50%) rotate(${relDeg}deg) translateY(-16px)`;
      } else {
        this._dom.compassSunDot.hidden = true;
      }
    }
  }

  _emitHudState() {
    const lat = this._terrain?.lat ?? this._readCoordSafe(this._paramDom.lat);
    const lon = this._terrain?.lon ?? this._readCoordSafe(this._paramDom.lon);
    const coordsText =
      lat !== null && lon !== null ? `${fmt(lat, 4)}° / ${fmt(lon, 4)}° E` : '—';
    const fovText = `FIELD OF VIEW ${Math.round(this._camera?.fov || 65)}°`;
    const dataBadge = this._overview
      ? 'Terrain overview · loading detail'
      : this._terrain
        ? `${this._terrain.resolution === 60 ? 'SLDEM2015' : 'LOLA'} + JPL · Real data`
        : 'Real DEM · 3D';

    this.onHudStateChange?.({
      missionName: this._activeMissionMeta?.missionName || '',
      coordsText,
      dataBadge,
      fovText,
    });
  }

  _setStatus(text, error = false) {
    if (this._paramDom.status) {
      this._paramDom.status.textContent = text;
      this._paramDom.status.title = text;
      this._paramDom.status.style.color = error ? '#ef4444' : '#f4f7fa';
    }
    this.onStatusChange?.({ text, error });
  }

  _showProgress(kind, complete, total, note = '') {
    const targets = [
      kind === 'mission'
        ? [this._bottomDom.missionLoading, this._bottomDom.missionProgress, this._bottomDom.missionProgressCount]
        : [this._bottomDom.imageryLoading, this._bottomDom.imageryProgress, this._bottomDom.imageryProgressCount],
      kind === 'mission'
        ? [this._paramDom.missionLoading, this._paramDom.missionProgress, this._paramDom.missionProgressCount]
        : [this._paramDom.imageryLoading, this._paramDom.imageryProgress, this._paramDom.imageryProgressCount],
    ];
    for (const [row, bar, count] of targets) {
      if (!row || !bar) continue;
      row.hidden = false;
      if (total) {
        bar.max = total;
        bar.value = complete;
      } else {
        bar.removeAttribute('value');
      }
      if (count) count.textContent = note;
    }
  }

  _setBusy(busy) {
    if (this._bottomDom.missionLoading) this._bottomDom.missionLoading.hidden = !busy;
    if (this._paramDom.missionLoading) this._paramDom.missionLoading.hidden = !busy;
    if (this._paramDom.calculate) {
      this._paramDom.calculate.disabled = busy;
      this._paramDom.calculate.textContent = busy ? 'CALCULATING…' : 'CALCULATE SURFACE ↗';
    }
  }

  _readCoordSafe(input) {
    const raw = (input?.value || '').trim().replace(/^−/, '-').replace(',', '.');
    const val = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw) ? Number(raw) : NaN;
    return Number.isFinite(val) ? val : null;
  }

  _readCoordinate(input, limit, label) {
    const normalized = (input?.value || '').trim().replace(/^−/, '-').replace(',', '.');
    const value = /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized) ? Number(normalized) : NaN;
    if (!Number.isFinite(value) || Math.abs(value) > limit) {
      input?.focus();
      throw new Error(`${label}: enter a number from −${limit} to ${limit}.`);
    }
    return value;
  }

  _getTerrainWorker() {
    if (this._terrainWorker) return this._terrainWorker;
    const worker = new Worker(new URL('../lunar-horizon/terrain-worker.js', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = ({ data }) => {
      const job = this._workerJobs.get(data.jobId);
      if (!job) return;
      if (data.phase === 'horizon') {
        job.onProgress?.(data.complete, data.total);
        return;
      }
      if (data.phase === 'ground') {
        job.onGround?.(data.ground);
        return;
      }
      this._workerJobs.delete(data.jobId);
      if (data.error) job.reject(new Error(data.error));
      else job.resolve(data);
    };
    worker.onerror = (error) => {
      const err = new Error(error.message || 'Terrain worker error.');
      for (const job of this._workerJobs.values()) job.reject(err);
      this._workerJobs.clear();
      worker.terminate();
      this._terrainWorker = null;
      this._workerCacheState = { global: null, near: null, far: null };
    };
    this._terrainWorker = worker;
    return worker;
  }

  _terrainJob(m, detailTile, fineTile, landingTile, { preview = false, onGround, onProgress } = {}) {
    return new Promise((resolve, reject) => {
      const worker = this._getTerrainWorker();
      const cacheUpdate = {};
      let hasCacheUpdate = false;
      if (this._globalDem && this._workerCacheState.global !== this._globalDem) {
        cacheUpdate.global = this._globalDem;
        this._workerCacheState.global = this._globalDem;
        hasCacheUpdate = true;
      }
      if (this._near && this._workerCacheState.near !== this._near) {
        cacheUpdate.near = this._near;
        cacheUpdate.nm = this._nm;
        this._workerCacheState.near = this._near;
        hasCacheUpdate = true;
      }
      if (this._far && this._workerCacheState.far !== this._far) {
        cacheUpdate.far = this._far;
        cacheUpdate.fm = this._fm;
        this._workerCacheState.far = this._far;
        hasCacheUpdate = true;
      }
      if (hasCacheUpdate) {
        worker.postMessage({ type: 'cache', ...cacheUpdate });
      }
      const jobId = this._nextWorkerJobId++;
      this._workerJobs.set(jobId, { resolve, reject, onGround, onProgress });
      worker.postMessage({
        jobId,
        ...m,
        detailTile,
        fineTile,
        landingTile,
        preview,
        reportGround: Boolean(onGround),
        reportProgress: Boolean(onProgress),
      });
    });
  }

  _loadPolarDem() {
    if (!this._polarDemRequest) {
      const load = async (name) => {
        const res = await fetch(`/lunar-horizon/${name}.json`);
        if (!res.ok) throw new Error('Could not load polar terrain metadata.');
        const meta = await res.json();
        const grid = await loadPackedDem(`/lunar-horizon/${name}.packed`, meta.width, meta.height, 0.5);
        return { meta, grid };
      };
      this._polarDemRequest = Promise.all([load('terrain'), load('far')])
        .then(([local, regional]) => {
          this._nm = local.meta;
          this._near = local.grid;
          this._fm = regional.meta;
          this._far = regional.grid;
        })
        .catch(() => {
          this._polarDemRequest = undefined;
        });
    }
    return this._polarDemRequest;
  }

  async _fetchDetail({ lat, lon }, layer, { timeoutMs = 50000 } = {}) {
    const latKey = lat.toFixed(3);
    const lonKey = lon.toFixed(3);
    const cacheKey = `${latKey}:${lonKey}:${layer || 'regional'}`;
    if (this._detailTileCache.has(cacheKey)) {
      const cached = this._detailTileCache.get(cacheKey);
      this._detailTileCache.delete(cacheKey);
      this._detailTileCache.set(cacheKey, cached);
      return cached;
    }
    const query = new URLSearchParams({ lat: latKey, lon: lonKey });
    if (layer) query.set('detail', layer);
    const response = await fetch(`/api/lunar-horizon/terrain-detail?${query}`, {
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.status === 204) {
      this._detailTileCache.set(cacheKey, undefined);
      return undefined;
    }
    if (!response.ok) throw new Error('LOLA elevation data is temporarily unavailable.');
    const [firstRow, firstColumn, rows, columns, density = 64] = (
      response.headers.get('X-LOLA-Grid') || ''
    )
      .split(',')
      .map(Number);
    const buffer = await response.arrayBuffer();
    const stereo = response.headers.get('X-DEM-Format') === 'float32-km';
    const count = rows * columns;
    if (!rows || !columns || buffer.byteLength !== count * (stereo ? 4 : 2)) {
      throw new Error('Incomplete LOLA elevation data.');
    }

    let values;
    if (stereo) {
      values = new Float32Array(count);
      if (IS_LITTLE_ENDIAN) {
        const raw = new Float32Array(buffer);
        for (let i = 0; i < count; i++) {
          const m = raw[i] * 1000;
          if (!Number.isFinite(m) || Math.abs(m) > 15000) throw new Error('Invalid elevation sample.');
          values[i] = m;
        }
      } else {
        const bytes = new DataView(buffer);
        for (let i = 0; i < count; i++) {
          const m = bytes.getFloat32(i * 4, true) * 1000;
          if (!Number.isFinite(m) || Math.abs(m) > 15000) throw new Error('Invalid elevation sample.');
          values[i] = m;
        }
      }
    } else if (IS_LITTLE_ENDIAN) {
      values = new Int16Array(buffer);
    } else {
      values = new Int16Array(count);
      const bytes = new DataView(buffer);
      for (let i = 0; i < count; i++) values[i] = bytes.getInt16(i * 2, true);
    }

    const tile = {
      firstRow,
      firstColumn,
      rows,
      columns,
      density,
      values,
      scale: stereo ? 1 : 0.5,
      source: stereo ? 'SLDEM2015' : 'LOLA',
      blendCells: stereo ? 48 : 8,
    };
    if (this._detailTileCache.size >= 32) {
      this._detailTileCache.delete(this._detailTileCache.keys().next().value);
    }
    this._detailTileCache.set(cacheKey, tile);
    return tile;
  }

  _showTerrainOverview(data, observerHeight) {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    const colors = new Float32Array(data.normals.length);
    for (let i = 0; i < colors.length; i += 3) {
      const shade =
        0.06 +
        0.23 * Math.max(0, -0.65 * data.normals[i] + 0.45 * data.normals[i + 1] - 0.61 * data.normals[i + 2]);
      colors.fill(shade, i, i + 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const object = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
    const { sun, earth, guideFrame } = this._skyVisuals;
    this._overview = {
      object,
      camera: this._camera.position.clone(),
      visibility: [this._mesh, this._lander, sun, this._sunGlow, earth, guideFrame]
        .filter(Boolean)
        .map((obj) => [obj, obj.visible]),
      ranges: data.drawRanges,
      startedAt: performance.now(),
    };
    for (const [obj] of this._overview.visibility) obj.visible = false;
    geometry.setDrawRange(0, this._overview.ranges[0]);
    this._scene.add(object);
    this._camera.position.set(0, Math.max(observerHeight, 4), 0);
    this._emitHudState();
  }

  _advanceTerrainOverview(now) {
    if (!this._overview?.ranges) return;
    const next = Math.max(0, Math.floor((now - this._overview.startedAt) / 45));
    this._overview.object.geometry.setDrawRange(
      0,
      this._overview.ranges[Math.min(next, this._overview.ranges.length - 1)]
    );
    if (next >= this._overview.ranges.length - 1) this._overview.ranges = undefined;
  }

  _clearTerrainOverview() {
    if (!this._overview) return;
    this._scene.remove(this._overview.object);
    this._overview.object.geometry.dispose();
    this._overview.object.material.dispose();
    this._camera.position.copy(this._overview.camera);
    for (const [obj, visible] of this._overview.visibility) obj.visible = visible;
    this._overview = null;
    this._emitHudState();
  }

  _positionLander(data, observerHeight) {
    this._landerSurface = landingSurface(data);
    seatLander(this._lander, this._landerSurface);
    this._lander.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this._lander, true);
    box.getBoundingSphere(this._landerBounds);
    this._cameraBaseHeight = Math.max(observerHeight, box.max.y + 0.75);
    this._lander.visible = true;
  }

  _renderTerrain(data, height) {
    this._clearTerrainOverview();
    const newSite = this._terrain?.lat !== data.lat || this._terrain?.lon !== data.lon;
    this._terrain = data;
    this._imageryRequest?.abort();
    if (this._orbitalTexture) {
      this._orbitalTexture.dispose();
      this._orbitalTexture = null;
    }
    if (this._orbitalDetailTexture) {
      this._orbitalDetailTexture.dispose();
      this._orbitalDetailTexture = null;
    }
    if (this._mesh) {
      this._scene.remove(this._mesh);
      this._mesh.geometry.dispose();
      this._mesh.material.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    g.setIndex(new THREE.BufferAttribute(data.indices, 1));
    g.setAttribute('normal', new THREE.BufferAttribute(data.normals, 3));
    this._mesh = new THREE.Mesh(
      g,
      new THREE.MeshStandardMaterial({
        color: 0x898783,
        roughness: 1,
        metalness: 0,
        side: THREE.FrontSide,
      })
    );
    this._mesh.material.wireframe = this._wireframeEnabled;
    this._scene.add(this._mesh);
    void this._loadOrbitalImagery(data, this._mesh).catch(() => {});
    this._positionLander(data, height);
    if (newSite && this._bottomDom.cameraLift) this._bottomDom.cameraLift.value = '0';
    if (this._inspectingLander) this._setLanderView(false);
    else {
      this._camera.position.set(0, this._cameraBaseHeight, 0);
      this._updateCameraLift(false);
    }
    this._emitHudState();
  }

  async _loadOrbitalImagery(data, target) {
    const request = new AbortController();
    this._imageryRequest = request;
    this._imageryLabel = 'Loading orbital imagery…';
    this._applyImagery();

    const makeAtlas = (detail) => {
      const plan = imageryPlan(data.lat, data.lon, detail);
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = plan.count * 256;
      return { plan, canvas, context: canvas.getContext('2d') };
    };
    const wide = makeAtlas(false);
    const near = makeAtlas(true);
    const tiles = [near, wide].flatMap((atlas) => {
      const { plan } = atlas;
      return Array.from({ length: plan.count ** 2 }, (_, index) => {
        const col = index % plan.count;
        const row = Math.floor(index / plan.count);
        const rawX = plan.firstX + col;
        const x = plan.projection === 'EQ' ? ((rawX % plan.width) + plan.width) % plan.width : rawX;
        return {
          atlas,
          col,
          row,
          query: new URLSearchParams({
            x,
            y: plan.firstY + row,
            z: plan.z,
            projection: plan.projection,
          }),
        };
      }).sort((a, b) => {
        const center = (plan.count - 1) / 2;
        return Math.hypot(a.col - center, a.row - center) - Math.hypot(b.col - center, b.row - center);
      });
    });

    const makeTexture = (canvas) => {
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = this._webglAvailable ? this._renderer.capabilities.getMaxAnisotropy() : 1;
      return texture;
    };

    const showTextures = () => {
      if (this._orbitalTexture) {
        this._orbitalTexture.needsUpdate = true;
        this._orbitalDetailTexture.needsUpdate = true;
        return;
      }
      const [wx, wy, ww, wh] = wide.plan.bounds;
      const [nx, ny, nw, nh] = near.plan.bounds;
      this._orbitalTexture = makeTexture(wide.canvas);
      this._orbitalDetailTexture = makeTexture(near.canvas);
      this._orbitalTexture.repeat.set(1 / ww, 1 / wh);
      this._orbitalTexture.offset.set(-wx / ww, -wy / wh);
      const detailImagery = { value: this._orbitalDetailTexture };
      const detailTransform = { value: new THREE.Vector4(ww / nw, wh / nh, (wx - nx) / nw, (wy - ny) / nh) };
      target.material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, { detailImagery, detailTransform });
        shader.fragmentShader =
          'uniform sampler2D detailImagery;\nuniform vec4 detailTransform;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
          #ifdef USE_MAP
            vec4 overview = texture2D(map, vMapUv);
            vec2 detailUv = vMapUv * detailTransform.xy + detailTransform.zw;
            vec4 detail = texture2D(detailImagery, detailUv);
            float edge = min(min(detailUv.x, detailUv.y), min(1.0 - detailUv.x, 1.0 - detailUv.y));
            float blend = smoothstep(0.0, 0.18, edge) * detail.a;
            vec3 base = mix(vec3(0.216), overview.rgb, overview.a);
            diffuseColor.rgb *= mix(base, detail.rgb, blend);
          #endif
        `
        );
      };
      target.material.customProgramCacheKey = () => 'lunar-multiscale-imagery-v5';
      this._applyImagery();
    };

    let lastUpload = -Infinity;
    this._showProgress('imagery', 0, tiles.length, `Orbital tiles: 0 / ${tiles.length}`);
    const result = await loadImageryBatch(
      tiles,
      async ({ atlas, col, row, query }, signal) => {
        const response = await fetch(`/api/lunar-horizon/imagery?${query}`, { signal });
        if (!response.ok) throw new Error('Imagery unavailable');
        const bitmap = await createImageBitmap(await response.blob());
        try {
          signal.throwIfAborted();
          atlas.context.drawImage(bitmap, col * 256, row * 256, 256, 256);
        } finally {
          bitmap.close();
        }
        const now = performance.now();
        if (now - lastUpload >= 250) {
          showTextures();
          lastUpload = now;
        }
      },
      ({ checked, received }) => {
        this._showProgress('imagery', checked, tiles.length, `Orbital tiles: ${received} / ${tiles.length}`);
      },
      { signal: request.signal, concurrency: 12 }
    );

    if (request.signal.aborted || this._mesh !== target) return;
    if (this._bottomDom.imageryLoading) this._bottomDom.imageryLoading.hidden = true;
    if (this._paramDom.imageryLoading) this._paramDom.imageryLoading.hidden = true;
    if (result.received) showTextures();
    this._imageryLabel =
      result.received === result.total
        ? 'LRO WAC · fixed photo lighting'
        : result.received
          ? `Partial imagery · ${result.received} / ${result.total} tiles`
          : 'Imagery unavailable · terrain only';
    this._applyImagery();
  }

  async _terrainForMission(m, isCurrent, showQuickView, onGround) {
    if (
      this._terrain?.hasOnlineDetail &&
      this._mission &&
      m.lat === this._mission.lat &&
      m.lon === this._mission.lon &&
      m.height === this._mission.height
    ) {
      this._setStatus('Using cached terrain for this site…');
      onGround(this._terrain.ground);
      return this._terrain;
    }

    this._setStatus(
      Math.abs(m.lat) <= 59.3
        ? 'Loading Kaguya + LOLA stereo terrain…'
        : 'Loading detailed LOLA terrain…'
    );
    if (this._webglAvailable && (this._terrain?.lat !== m.lat || this._terrain?.lon !== m.lon)) {
      void this._terrainJob(m, undefined, undefined, undefined, { preview: true })
        .then((data) => {
          if (showQuickView()) this._showTerrainOverview(data, m.height);
        })
        .catch(() => {});
    }

    const polarReady = m.lat < -55 ? this._loadPolarDem() : undefined;
    const useStereo = Math.abs(m.lat) <= 59.3;
    const layers = [undefined, 'fine', useStereo ? 'stereo' : 'landing'];
    let layersChecked = 0;
    let landingFallbackPromise = null;
    let stereoSettled = !useStereo;
    let pdsLayersPending = 2;

    const startLandingFallback = () => {
      if (useStereo && !stereoSettled && !landingFallbackPromise && isCurrent()) {
        landingFallbackPromise = this._fetchDetail(m, 'landing', { timeoutMs: 65000 }).catch(() => undefined);
      }
    };

    this._showProgress('mission', 0, layers.length, `Elevation sources: 0 / ${layers.length}`);
    const [regionalResult, fineResult, landingResult] = await Promise.allSettled(
      layers.map((layer) =>
        this._fetchDetail(m, layer, { timeoutMs: layer === 'stereo' ? 85000 : 65000 }).finally(() => {
          if (layer === 'stereo') stereoSettled = true;
          else if (useStereo && --pdsLayersPending === 0) startLandingFallback();
          if (isCurrent()) {
            this._showProgress(
              'mission',
              ++layersChecked,
              layers.length,
              `Elevation sources: ${layersChecked} / ${layers.length}`
            );
          }
        })
      )
    );
    if (!isCurrent()) return null;

    const detailTile = regionalResult.status === 'fulfilled' ? regionalResult.value : undefined;
    const fineTile = fineResult.status === 'fulfilled' ? fineResult.value : undefined;
    let landingTile = landingResult.status === 'fulfilled' ? landingResult.value : undefined;
    if (!landingTile && useStereo) {
      this._setStatus('Stereo terrain unavailable. Loading LOLA fallback…');
      this._showProgress('mission');
      try {
        landingTile = await (landingFallbackPromise || this._fetchDetail(m, 'landing', { timeoutMs: 65000 }));
      } catch {}
    }
    if (!detailTile && !fineTile && !landingTile) {
      this._setStatus('Detailed DEM unavailable. Using overview elevation data…');
    }
    if (!isCurrent()) return null;

    this._setStatus('Building detailed terrain and horizon…');
    this._showProgress('mission');
    await polarReady;
    if (!isCurrent()) return null;

    const result = await this._terrainJob(m, detailTile, fineTile, landingTile, {
      onGround,
      onProgress: (complete, total) => {
        if (isCurrent()) {
          this._showProgress('mission', complete, total, `Horizon: ${complete} / ${total} directions`);
        }
      },
    });
    result.hasOnlineDetail = Boolean(detailTile || fineTile || landingTile);
    return result;
  }

  _ephemerisQuery(m, ground) {
    return new URLSearchParams({
      lat: m.lat,
      lon: m.lon,
      alt: (ground + m.height) / 1000,
      start: new Date(m.start).toISOString(),
      end: new Date(m.end).toISOString(),
      step: m.step,
      view: 'sky-v1',
    });
  }

  async _loadEphemeris(m, ground) {
    const query = this._ephemerisQuery(m, ground);
    const key = `lunar-sky-v1:${query}`;
    try {
      const stored = sessionStorage.getItem(key);
      if (stored) return JSON.parse(stored);
    } catch {}
    const response = await fetch(`/api/lunar-horizon/ephemeris?${query}`);
    const data = await response.json();
    if (!response.ok || data.error) throw new Error(data.error || 'Could not retrieve ephemerides.');
    try {
      sessionStorage.setItem(key, JSON.stringify(data));
    } catch {}
    return data;
  }

  _evaluate(time) {
    const s = interpolate(this._ephem.sun, time);
    const e = interpolate(this._ephem.earth, time, [5, 7, 9]);
    const { incidence: inc, margin: sm } = solarMargin(s, this._terrain);
    const em = e[2] - horizonAt(this._terrain.horizon, e[1]);
    return { t: time, s, e, inc, sm, em, bm: Math.min(sm, em) };
  }

  _analyze() {
    const times = [...new Set([...this._ephem.sun.map((r) => r[0]), this._mission.end])]
      .sort((a, b) => a - b)
      .filter((v) => v >= this._mission.start && v <= this._mission.end);
    this._analysis = times.map((time) => this._evaluate(time));
    const all = this._mission.end - this._mission.start;
    const totals = {};
    for (const [key, domEl] of [
      ['sm', this._paramDom.sunTotal],
      ['em', this._paramDom.earthTotal],
      ['bm', this._paramDom.bothTotal],
    ]) {
      const ms =
        key === 'bm'
          ? integrateOverlap(this._analysis, 'sm', 'em')
          : integrate(this._analysis, key);
      const label = `${fmt(ms / 36e5, 1)} hr · ${fmt((ms / all) * 100, 0)}%`;
      totals[key] = label;
      if (domEl) domEl.textContent = label;
    }
    if (this._timelineDom.sunTotal) this._timelineDom.sunTotal.textContent = totals.sm || '—';
    if (this._timelineDom.earthTotal) this._timelineDom.earthTotal.textContent = totals.em || '—';
    this._totals = totals;
    this._drawTracks();
  }

  _setPlaying(playing) {
    this._playing = Boolean(playing);
    if (this._timelineDom.play) {
      this._timelineDom.play.textContent = this._playing ? '⏸' : '▶';
      this._timelineDom.play.setAttribute('aria-label', this._playing ? 'Pause' : 'Play');
    }
  }

  _drawTracks() {
    if (!this._analysis.length || !this._mission) return;
    const span = this._mission.end - this._mission.start;
    if (span <= 0) return;

    for (const [canvas, key, color] of [
      [this._timelineDom.sunTrack, 'sm', '#f59e0b'],
      [this._timelineDom.earthTrack, 'em', '#0095ff'],
    ]) {
      if (!canvas) continue;
      const width = canvas.clientWidth;
      if (!width) continue;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      canvas.width = Math.max(100, width * 2);
      canvas.height = 20;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(0, 0, canvas.width, 20);
      ctx.fillStyle = color;
      for (let i = 1; i < this._analysis.length; i++) {
        const a = this._analysis[i - 1];
        const b = this._analysis[i];
        let left = a.t;
        let right = b.t;
        if (a[key] <= 0 && b[key] <= 0) continue;
        if (a[key] <= 0) left = a.t + ((b.t - a.t) * -a[key]) / (b[key] - a[key]);
        if (b[key] <= 0) right = a.t + ((b.t - a.t) * a[key]) / (a[key] - b[key]);
        ctx.fillRect(
          ((left - this._mission.start) / span) * canvas.width,
          0,
          Math.max(0.4, ((right - left) / span) * canvas.width),
          20
        );
      }
    }
  }

  _updateTimelineUI() {
    if (!this._mission) return;
    if (this._timelineDom.currentTime) {
      this._timelineDom.currentTime.textContent = `${dateLabel(this._t, true)} UTC`;
    }
    const span = this._mission.end - this._mission.start;
    const progress = span > 0 ? Math.max(0, Math.min(1, (this._t - this._mission.start) / span)) : 0;
    if (this._timelineDom.time) {
      this._timelineDom.time.value = String(progress * 1000);
    }
    if (this._timelineDom.marker) {
      this._timelineDom.marker.style.left = `${progress * 100}%`;
      this._timelineDom.marker.hidden = false;
    }
  }

  async _assessMission(m, tr, current) {
    const card = this._paramDom.suitabilityCard;
    if (!card) return;
    const limit = m.darkDays * DAY;
    const dur = m.end - m.start;
    this._paramDom.dateRange.textContent = `${dateLabel(m.start, true)} — ${dateLabel(m.end, true)} UTC`;
    const intervals = darknessIntervals(this._analysis);
    const longest = longestDarkness(intervals, m.start, m.end);
    const darkness = longest.end - longest.start;
    const pass = darkness <= limit;
    card.dataset.result = pass ? 'pass' : 'fail';
    this._paramDom.suitabilityTitle.textContent = pass
      ? 'Within darkness endurance'
      : 'Darkness endurance exceeded';
    let darkText = `Longest darkness: ${fmt(darkness / DAY, 2)} days (${fmt(darkness / 36e5, 1)} hr). Endurance: ${fmt(m.darkDays, 2)} days.`;
    if (darkness > 0) {
      darkText += ` Shadow: ${dateLabel(longest.start, true)} — ${dateLabel(longest.end, true)} UTC.`;
    }
    this._paramDom.darkResult.textContent = darkText;

    const outage = longestDarkness(darknessIntervals(this._analysis, 'em'), m.start, m.end);
    const outageLength = outage.end - outage.start;
    this._paramDom.earthOutage.textContent =
      outageLength > 0
        ? `Longest loss of Earth visibility: ${fmt(outageLength / DAY, 2)} days (${fmt(outageLength / 36e5, 1)} hr). ${dateLabel(outage.start, true)} — ${dateLabel(outage.end, true)} UTC.`
        : 'Earth remained directly visible throughout the mission.';
    if (pass) return;

    const extension = Math.min(m.end + 365 * DAY, MAX_END_MS);
    if (extension < m.end + MINUTE) {
      this._paramDom.alternative.textContent = 'No later window can be checked within supported dates.';
      return;
    }
    this._paramDom.alternative.textContent = 'Searching for nearest later suitable window…';
    this._paramDom.retryWindow.hidden = true;
    try {
      const query = this._ephemerisQuery(
        { ...m, start: m.end, end: extension, step: effectiveStep(extension - m.end, m.step) },
        tr.ground
      );
      query.set('target', 'sun');
      const response = await fetch(`/api/lunar-horizon/ephemeris?${query}`, {
        signal: AbortSignal.timeout(135000),
      });
      const data = await response.json();
      if (!response.ok || !data.sun?.length) throw new Error('Could not retrieve future ephemerides.');
      if (current !== this._version) return;
      const future = data.sun
        .filter((row) => row[0] > m.end)
        .map((row) => ({ t: row[0], sm: solarMargin(row, tr).margin }));
      const allDarkness = darknessIntervals([...this._analysis, ...future]);
      const next = earliestWindow(allDarkness, m.start + MINUTE, extension - dur, dur, limit);
      if (next === null) {
        this._paramDom.alternative.textContent = `By ${dateLabel(extension - dur, true)} UTC no suitable start was found.`;
        return;
      }
      this._recommendedWindow = { start: next, end: next + dur };
      const candidate = longestDarkness(allDarkness, next, next + dur);
      this._paramDom.alternative.textContent = `Nearest suitable window: ${dateLabel(next, true)} — ${dateLabel(next + dur, true)} UTC (darkness ≈ ${fmt((candidate.end - candidate.start) / DAY, 2)} days).`;
      this._paramDom.applyWindow.hidden = false;
    } catch {
      if (current !== this._version) return;
      this._paramDom.alternative.textContent = 'Could not check later dates. Please retry.';
      this._paramDom.retryWindow.hidden = false;
    }
  }

  _updateSceneAtTime() {
    if (!this._ephem || !this._terrain) return;
    const v = this._evaluate(this._t);
    this._updateTimelineUI();
    this._updateSkyObjects(v);
    this._updateCompass(this._inspectingLander ? this._orbitAzimuth + 180 : this._az, v.s[1]);
    const dir = direction(v.s[1], v.s[2]);
    this._light.position.set(dir[0] * 10000, dir[1] * 10000, dir[2] * 10000);
    this._solarIntensity = v.s[2] > -2 ? 3.1 : 0;
    this._applyLighting();

    const oneWaySec = v.e[4] / 299792.458;
    this.onTelemetryChange?.({
      lat: this._terrain.lat,
      lon: this._terrain.lon,
      timeMs: this._t,
      resolution: this._terrain.resolution,
      resolutionLabel: resolutionText(this._terrain.resolution),
      hasOnlineDetail: Boolean(this._terrain.hasOnlineDetail),
      sun: {
        azDeg: v.s[1],
        elDeg: v.s[2],
        diamDeg: v.s[3],
        lit: v.sm > 0,
        marginDeg: v.sm,
      },
      earth: {
        azDeg: v.e[1],
        elDeg: v.e[2],
        diamDeg: v.e[3],
        distanceKm: v.e[4],
        visible: v.em > 0,
        marginDeg: v.em,
      },
      incidenceDeg: v.inc,
      oneWaySec,
      roundTripSec: oneWaySec * 2,
      totals: this._totals || {},
    });
  }

  _updateSkyObjects({ s, e }) {
    this._skyVisuals.update({
      time: this._t,
      lat: this._terrain.lat,
      lon: this._terrain.lon,
      earthRow: e,
      sunRow: s,
    });
    const observerHeight = this._mission?.height ?? Number(this._paramDom.height?.value || 1.7);
    const lift = Math.max(0, this._camera.position.y - observerHeight);
    const { sun, earth } = this._skyVisuals;

    for (const [object, row, key] of [
      [sun, s, 'sun'],
      [earth, e, 'earth'],
    ]) {
      const distance = 1000000;
      const relative = new THREE.Vector3(...direction(row[1], row[2])).multiplyScalar(row[4] * 1000);
      relative.y += observerHeight;
      relative.sub(this._camera.position);
      const range = relative.length();
      const elevation = Math.asin(relative.y / range) / D;
      object.position.copy(relative).multiplyScalar(distance / range).add(this._camera.position);

      const physicalRadius = row[4] * 1000 * Math.sin((row[3] * D) / 2);
      const sceneRadius = (physicalRadius * distance) / range;
      const angularRadius = Math.asin(sceneRadius / distance);
      object.scale.setScalar(distance * Math.sin(angularRadius * this._discMagnification));

      const groundHorizon = horizonAt(this._terrain.horizon, row[1]);
      const sphereDip = -Math.acos(1737400 / (1737400 + lift)) / D;
      const horizon = Math.min(groundHorizon, sphereDip);
      const effectiveHorizon = lift === 0 ? groundHorizon : horizon;
      object.visible = elevation + row[3] / 2 >= effectiveHorizon;

      this._skyBodyReadouts[key] = {
        azDeg: row[1],
        elDeg: elevation,
        horizonDeg: effectiveHorizon,
        aboveHorizonDeg: elevation - effectiveHorizon,
      };
    }

    this._sunGlow.position.copy(sun.position);
    this._sunGlow.scale.setScalar(sun.scale.x * 7);
    this._sunGlow.visible = sun.visible;
    this._refreshSkyLabels();
    this._skyVisuals.updateGuides({
      show: this._showSkyElevations && !this._overview,
      sun: { visible: sun.visible, ...this._skyBodyReadouts.sun },
      earth: { visible: earth.visible, ...this._skyBodyReadouts.earth },
    });
  }

  _refreshSkyLabels() {
    const renderLabel = (el, name, readout) => {
      if (!el) return;
      if (!this._showSkyElevations || !readout) {
        el.classList.remove('has-elevation');
        el.textContent = name;
        return;
      }
      el.classList.add('has-elevation');
      el.innerHTML =
        `<span class="object-label-main">${name} · ${formatSignedDeg(readout.elDeg)}</span>` +
        `<span class="object-label-sub">TERRAIN ${formatSignedDeg(readout.aboveHorizonDeg)}</span>`;
    };
    renderLabel(this._dom.sunLabel, 'SUN', this._skyBodyReadouts.sun);
    renderLabel(this._dom.earthLabel, 'EARTH', this._skyBodyReadouts.earth);
  }

  async calculate() {
    const current = ++this._version;
    let showOverview = true;
    try {
      this._setBusy(true);
      this._showProgress('mission');
      this._clearTerrainOverview();
      this._recommendedWindow = null;
      if (this._paramDom.applyWindow) this._paramDom.applyWindow.hidden = true;
      if (this._paramDom.retryWindow) this._paramDom.retryWindow.hidden = true;
      this._paramDom.suitabilityCard?.removeAttribute('data-result');
      if (this._paramDom.dateRange) this._paramDom.dateRange.textContent = '';
      if (this._paramDom.suitabilityTitle) this._paramDom.suitabilityTitle.textContent = 'Mission suitability';
      if (this._paramDom.darkResult) this._paramDom.darkResult.textContent = 'Waiting for calculation.';
      if (this._paramDom.earthOutage) this._paramDom.earthOutage.textContent = '';
      if (this._paramDom.alternative) this._paramDom.alternative.textContent = '';

      const m = {
        lat: this._readCoordinate(this._paramDom.lat, 90, 'Latitude'),
        lon: this._readCoordinate(this._paramDom.lon, 180, 'Longitude'),
        height: Number(this._paramDom.height.value),
        darkDays: this._readCoordinate(this._paramDom.darkLimit, 365, 'Endurance'),
        start: Date.parse(`${this._paramDom.start.value}Z`),
        end: Date.parse(`${this._paramDom.end.value}Z`),
        step: Number(this._paramDom.step.value),
      };
      if (
        !Object.values(m).every(Number.isFinite) ||
        m.height < 0.1 ||
        m.height > 100 ||
        m.start >= m.end ||
        m.end - m.start > 365 * DAY ||
        m.darkDays < 0 ||
        m.start < MIN_SIM_MS ||
        m.end >= Date.parse('2101-01-01')
      ) {
        throw new Error('Check observer height (0.1–100 m), dates (2000–2100), and duration (≤365 days).');
      }

      const requestedStep = m.step;
      m.step = effectiveStep(m.end - m.start, requestedStep);
      if (this._paramDom.exportBtn) this._paramDom.exportBtn.disabled = true;

      let ephemerisRequest;
      const tr = await this._terrainForMission(
        m,
        () => current === this._version,
        () => showOverview && current === this._version,
        (ground) => {
          if (current === this._version) {
            ephemerisRequest = this._loadEphemeris(m, ground).then(
              (data) => ({ data }),
              (error) => ({ error })
            );
          }
        }
      );
      if (!tr || current !== this._version) return;

      if (!this._ephem) {
        showOverview = false;
        this._renderTerrain(tr, m.height);
      }

      this._setStatus('Retrieving Sun and Earth ephemerides from JPL Horizons…');
      this._showProgress('mission');
      const { data, error } = await ephemerisRequest;
      if (error) throw error;
      if (current !== this._version) return;

      this._mission = m;
      this._ephem = data;
      if (this._terrain !== tr) this._renderTerrain(tr, m.height);

      this._t = m.start;
      this._setPlaying(false);
      this._analyze();
      this._updateSceneAtTime();
      this.look('earth');
      this.onTimeChange?.(new Date(this._t), { mission: m });

      if (this._timelineDom.startLabel) this._timelineDom.startLabel.textContent = dateLabel(m.start, true);
      if (this._timelineDom.endLabel) this._timelineDom.endLabel.textContent = dateLabel(m.end, true);
      if (this._timelineDom.duration) this._timelineDom.duration.textContent = `${fmt((m.end - m.start) / 864e5, 1)} days`;
      if (this._timelineDom.play) this._timelineDom.play.disabled = false;
      if (this._timelineDom.time) this._timelineDom.time.disabled = false;
      requestAnimationFrame(() => this._drawTracks());

      if (this._paramDom.exportBtn) this._paramDom.exportBtn.disabled = false;
      this._emitHudState();
      this._setStatus(
        `Calculated · ${this._ephem.sun.length.toLocaleString('en-GB')} samples · step ${m.step} min` +
          (m.step > requestedStep ? ' (auto-adjusted)' : '') +
          (tr.hasOnlineDetail ? '' : ' · bundled DEM')
      );
      void this._assessMission(m, tr, current);
    } catch (e) {
      if (this._paramDom.darkResult) {
        this._paramDom.darkResult.textContent = 'These parameters have not been assessed.';
      }
      this._setStatus(
        e.message + (this._mission && this._ephem ? ' Showing previous calculation.' : ''),
        true
      );
      if (this._mission && this._ephem && this._paramDom.exportBtn) {
        this._paramDom.exportBtn.disabled = false;
      }
    } finally {
      showOverview = false;
      if (current === this._version) {
        this._clearTerrainOverview();
        this._setBusy(false);
      }
    }
  }

  _exportCsv() {
    if (!this._mission || !this._terrain || !this._analysis.length) return;
    const meta = [
      ['# Lunar Horizon Surface Simulator'],
      ['# NASA LOLA DEM; JPL Horizons; center-of-disk visibility; no eclipses'],
      ['# UTC; MOON_ME; horizon radius 250 km; angular step 0.5 degrees'],
      [
        '# latitude',
        this._mission.lat,
        'longitude_east',
        this._mission.lon,
        'eye_height_m',
        this._mission.height,
        'dem_spacing_m',
        this._terrain.resolution,
        'step_min',
        this._mission.step,
      ],
    ];
    const rows = [
      ...meta,
      [
        'utc',
        'sun_az_deg',
        'sun_el_deg',
        'incidence_deg',
        'sun_center_visible_and_front_lit',
        'earth_az_deg',
        'earth_el_deg',
        'earth_center_visible',
        'earth_distance_km',
        'one_way_s',
        'round_trip_s',
      ],
      ...this._analysis.map((v) => [
        new Date(v.t).toISOString(),
        v.s[1],
        v.s[2],
        v.inc,
        v.sm > 0 ? 1 : 0,
        v.e[1],
        v.e[2],
        v.em > 0 ? 1 : 0,
        v.e[4],
        v.e[4] / 299792.458,
        (v.e[4] / 299792.458) * 2,
      ]),
    ];
    const blob = new Blob([`\uFEFF${rows.map((r) => r.join(',')).join('\n')}`], {
      type: 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lunar-surface-mission.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  _positionLabel(object, label) {
    const host = this._dom.canvasHost;
    if (!host || !label) return;
    const projected = this._projectedDisc.copy(object.position).project(this._camera);
    const visible =
      object.visible &&
      projected.z > -1 &&
      projected.z < 1 &&
      Math.abs(projected.x) < 0.9 &&
      Math.abs(projected.y) < 0.95;
    if (!visible) {
      label.style.display = 'none';
      return;
    }

    const center = this._discCenter.copy(object.position).applyMatrix4(this._camera.matrixWorldInverse);
    const bearing = Math.atan2(center.y, -center.z);
    const radius = Math.asin(object.scale.y / Math.hypot(center.y, center.z));
    const verticalScale = this._camera.projectionMatrix.elements[5];
    const topAngle = bearing + radius;
    const bottomAngle = bearing - radius;
    const edgeY = (angle) => ((1 - Math.tan(angle) * verticalScale) * host.clientHeight) / 2;
    const top = topAngle >= Math.PI / 2 ? -Infinity : edgeY(topAngle) - 7;
    const bottom = bottomAngle <= -Math.PI / 2 ? Infinity : edgeY(bottomAngle) + 7;
    const minMargin = this._showSkyElevations ? 34 : 18;
    const above = top >= minMargin;
    if (!above && bottom > host.clientHeight - minMargin) {
      label.style.display = 'none';
      return;
    }
    label.classList.toggle('below-disc', !above);
    label.style.left = `${((projected.x + 1) / 2) * host.clientWidth}px`;
    label.style.top = `${above ? top : bottom}px`;
    label.style.display = 'block';
  }

  _loop(now) {
    if (!this._isActive || this._isDisposed) {
      this._rafId = null;
      return;
    }
    this._rafId = requestAnimationFrame(this._onLoop);
    const delta = this._lastFrame ? Math.min((now - this._lastFrame) / 1000, 0.1) : 0;
    this._lastFrame = now;
    if (this._playing && this._mission && this._ephem) {
      const speedSecPerSec = Number(this._timelineDom.speed?.value || 21600);
      this._t = Math.min(this._mission.end, this._t + delta * speedSecPerSec * 1000);
      if (this._t >= this._mission.end) {
        this._setPlaying(false);
      }
      this._updateSceneAtTime();
      this.onTimeChange?.(new Date(this._t));
    }
    this._advanceTerrainOverview(now);
    this._skyVisuals.followCamera(this._camera.position);
    this._renderer.render(this._scene, this._camera);
    if (this._ephem && this._webglAvailable) {
      this._positionLabel(this._skyVisuals.earth, this._dom.earthLabel);
      this._positionLabel(this._skyVisuals.sun, this._dom.sunLabel);
    }
  }

  dispose() {
    this._isDisposed = true;
    this.deactivate();
    this._imageryRequest?.abort();
    this._resizeObserver?.disconnect();
    this._timelineResizeObserver?.disconnect();
    this._terrainWorker?.terminate();
    this._terrainWorker = null;
    this._renderer?.dispose?.();
  }
}
