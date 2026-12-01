import './lunarHorizonModal.css';

const DAY_MS = 86400000;
const MIN_SIM_MS = Date.UTC(2000, 0, 1, 0, 0, 0);
const MAX_START_MS = Date.UTC(2100, 10, 30, 23, 59, 0);
const DEFAULT_MISSION_DAYS = 30;
const DEFAULT_OBSERVER_HEIGHT_M = 1.7;
const DEFAULT_DARK_LIMIT_DAYS = 3;

function formatUtcLocalInput(ms) {
  return new Date(ms).toISOString().slice(0, 16);
}

export class LunarHorizonModal {
  constructor() {
    this.isOpen = false;
    this.currentUrl = '';
    this._openSeq = 0;
    this._closeResetTimer = null;
    this._lastTargetData = null;
    this.onOpenCallback = null;
    this.onCloseCallback = null;
    this._buildDOM();
    this._bindEvents();
  }

  _buildDOM() {
    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'lh-modal-backdrop';
    this.backdropEl.setAttribute('role', 'region');
    this.backdropEl.setAttribute('aria-label', 'Lunar Horizon Surface Simulator');

    this.backdropEl.innerHTML = `
      <div class="lh-modal-frame-wrap">
        <iframe
          class="lh-modal-iframe"
          title="Lunar Horizon Surface Simulator"
          allow="fullscreen"
          allowfullscreen
        ></iframe>
      </div>
    `;

    this.iframeEl = this.backdropEl.querySelector('.lh-modal-iframe');

    document.body.appendChild(this.backdropEl);
  }

  onOpen(callback) {
    this.onOpenCallback = callback;
  }

  onClose(callback) {
    this.onCloseCallback = callback;
  }

  _bindEvents() {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isOpen) {
        this.close();
      }
    });
  }

  _clearTimers() {
    if (this._closeResetTimer) {
      clearTimeout(this._closeResetTimer);
      this._closeResetTimer = null;
    }
  }

  postMessage(payload) {
    const win = this.iframeEl?.contentWindow;
    if (!win || !this.isOpen) return;
    win.postMessage(payload, window.location.origin);
  }

  buildUrl(targetData = {}, options = {}) {
    const lat = Math.max(-90, Math.min(90, Number(targetData.lat) || 0));
    const lon = Math.max(-180, Math.min(180, Number(targetData.lon) || 0));
    const height = Number.isFinite(options.height) ? options.height : DEFAULT_OBSERVER_HEIGHT_M;
    const durationDays = Number.isFinite(options.durationDays)
      ? options.durationDays
      : DEFAULT_MISSION_DAYS;
    const darkLimit = Number.isFinite(options.darkLimit)
      ? options.darkLimit
      : DEFAULT_DARK_LIMIT_DAYS;

    const rawStartMs = targetData.date instanceof Date
      ? targetData.date.getTime()
      : Date.parse(targetData.isoDate || '') || Date.now();
    const startMs = Math.max(MIN_SIM_MS, Math.min(MAX_START_MS, rawStartMs));
    const endMs = Math.min(Date.UTC(2100, 11, 31, 23, 0, 0), startMs + durationDays * DAY_MS);

    const params = new URLSearchParams({
      lat: lat.toFixed(5),
      lon: lon.toFixed(5),
      height: String(height),
      start: formatUtcLocalInput(startMs),
      end: formatUtcLocalInput(endMs),
      darkLimit: String(darkLimit),
    });

    if (targetData.missionId) {
      params.set('missionId', String(targetData.missionId));
    }
    if (targetData.pointName) {
      params.set('pointName', String(targetData.pointName));
    }
    if (options.embed !== false) {
      params.set('embed', '1');
    }
    if (typeof options.leftCollapsed === 'boolean') {
      params.set('leftCollapsed', options.leftCollapsed ? '1' : '0');
    }

    const base = import.meta.env?.BASE_URL || '/';
    const normalizedBase = base.endsWith('/') ? base : `${base}/`;
    return `${normalizedBase}lunar-horizon/index.html?${params.toString()}`;
  }

  open(targetData = {}, options = {}) {
    this._clearTimers();
    this._openSeq += 1;

    const url = this.buildUrl(targetData, { ...options, embed: true });
    this.currentUrl = url;
    this._lastTargetData = targetData;

    this.backdropEl.classList.add('open');
    this.iframeEl.src = url;
    this.isOpen = true;
    this.onOpenCallback?.(targetData);
  }

  close({ silent = false } = {}) {
    if (!this.isOpen) return;
    const seq = ++this._openSeq;
    this._clearTimers();
    this.backdropEl.classList.remove('open');
    this.isOpen = false;
    this._closeResetTimer = setTimeout(() => {
      if (seq === this._openSeq && !this.isOpen) {
        this.iframeEl.src = 'about:blank';
      }
    }, 280);
    if (!silent) {
      this.onCloseCallback?.(this._lastTargetData);
    }
  }
}
