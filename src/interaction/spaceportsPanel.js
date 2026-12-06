import './spaceportsPanel.css';
import {
  getCompatibleRocketsForSpaceport,
  getTrajectoryCatalog,
} from '../api/trajectory.js';
import { formatCoords } from '../data/missionModel.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatLaunchLimits(sp) {
  if (!sp) return 'All suitable spaceports';
  const parts = [];
  if (Number.isFinite(Number(sp.azimuth_min_deg)) && Number.isFinite(Number(sp.azimuth_max_deg))) {
    parts.push(`Az ${Number(sp.azimuth_min_deg).toFixed(0)}°–${Number(sp.azimuth_max_deg).toFixed(0)}°`);
  }
  if (
    Number.isFinite(Number(sp.inclination_min_deg)) &&
    Number.isFinite(Number(sp.inclination_max_deg))
  ) {
    parts.push(
      `Inc ${Number(sp.inclination_min_deg).toFixed(0)}°–${Number(sp.inclination_max_deg).toFixed(0)}°`
    );
  }
  if (Array.isArray(sp.allowed_inclinations_deg) && sp.allowed_inclinations_deg.length > 0) {
    parts.push(`Inc [${sp.allowed_inclinations_deg.map((v) => `${v}°`).join(', ')}]`);
  }
  return parts.length ? parts.join(' · ') : 'Unrestricted Eastward';
}

export class SpaceportsPanel {
  constructor({
    container,
    getActiveMission = null,
    getActiveSpaceportId = null,
    onCatalogLoaded = null,
    onSelectSpaceport = null,
    onUseForMission = null,
    onApplyAndRecalculate = null,
    onSearchChange = null,
  } = {}) {
    this.container = container;
    this.getActiveMission = getActiveMission;
    this.getActiveSpaceportId = getActiveSpaceportId;
    this.onCatalogLoaded = onCatalogLoaded;
    this.onSelectSpaceport = onSelectSpaceport;
    this.onUseForMission = onUseForMission;
    this.onApplyAndRecalculate = onApplyAndRecalculate;
    this.onSearchChange = onSearchChange;

    this._spaceports = [];
    this._rockets = [];
    this._catalogAvailable = false;
    this._isLoading = false;
    this._errorMsg = '';
    this._searchQuery = '';
    this._countryFilter = 'ALL';
    // '' represents Auto (Compare All); null means not yet initialized
    this._selectedId = '';
    this._feedbackMsg = '';
    this._feedbackWarn = false;
    this._abortCtrl = null;

    this._root = document.createElement('div');
    this._root.className = 'spaceports-panel';
    this.container?.appendChild(this._root);

    this._bindEvents();
    this.render();
  }

  _bindEvents() {
    this._root.addEventListener('input', (e) => {
      const target = e.target;
      if (target?.dataset?.spField === 'search') {
        this._searchQuery = target.value || '';
        this._renderListAndInspector();
        this.onSearchChange?.(this._searchQuery);
      }
    });

    this._root.addEventListener('change', (e) => {
      const target = e.target;
      if (target?.dataset?.spField === 'country') {
        this._countryFilter = target.value || 'ALL';
        this._renderListAndInspector();
      }
    });

    this._root.addEventListener('click', (e) => {
      const btn = e.target?.closest('[data-sp-action]');
      if (!btn) return;
      const action = btn.dataset.spAction;

      if (action === 'refresh') {
        this.loadCatalog({ force: true });
        return;
      }

      if (action === 'select-auto') {
        this._selectedId = '';
        this._feedbackMsg = '';
        this.render();
        this.onSelectSpaceport?.(null);
        return;
      }

      if (action === 'select-spaceport') {
        const id = btn.dataset.spId || '';
        this.selectSpaceport(id, { notify: true });
        return;
      }

      if (action === 'use-for-mission') {
        this.useSpaceportForMission(this._selectedId);
        return;
      }

      if (action === 'apply-recalc') {
        const sp = this._getSpaceportById(this._selectedId);
        const res = this.onApplyAndRecalculate?.(this._selectedId || null, sp);
        if (res?.recalculated) {
          this._feedbackWarn = false;
          this._feedbackMsg = sp
            ? `Recalculating trajectory from ${sp.name || sp.id}...`
            : 'Recalculating trajectory (Auto compare all)...';
        } else if (res?.applied && !res?.hasLandingSite) {
          this._feedbackWarn = true;
          this._feedbackMsg = 'Spaceport saved, but mission has no landing site yet.';
        } else {
          this._feedbackWarn = true;
          this._feedbackMsg = 'No active mission with a landing site.';
        }
        this.render();
      }
    });
  }

  _getSpaceportById(id) {
    if (!id) return null;
    return this._spaceports.find((sp) => sp.id === id) || null;
  }

  _getFilteredSpaceports() {
    const q = this._searchQuery.trim().toLowerCase();
    return this._spaceports.filter((sp) => {
      if (this._countryFilter !== 'ALL' && (sp.country || '') !== this._countryFilter) {
        return false;
      }
      if (!q) return true;
      const padsText = Array.isArray(sp.pads) ? sp.pads.join(' ') : '';
      const haystack = `${sp.id || ''} ${sp.name || ''} ${sp.country || ''} ${padsText}`.toLowerCase();
      return haystack.includes(q);
    });
  }

  async onTabActivated() {
    const activeId = this.getActiveSpaceportId?.() || '';
    if (!this._spaceports.length && !this._isLoading) {
      await this.loadCatalog();
    } else {
      if (activeId && this._getSpaceportById(activeId) && !this._selectedId) {
        this._selectedId = activeId;
      }
      this.render();
    }
    const selectedSp = this._getSpaceportById(this._selectedId);
    if (selectedSp) {
      this.onSelectSpaceport?.(selectedSp);
    }
  }

  async loadCatalog({ force = false } = {}) {
    this._abortCtrl?.abort();
    const ctrl = new AbortController();
    this._abortCtrl = ctrl;

    this._isLoading = true;
    this._errorMsg = '';
    this.render();

    try {
      const catalog = await getTrajectoryCatalog({ force, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;

      this._spaceports = Array.isArray(catalog?.spaceports) ? catalog.spaceports : [];
      this._rockets = Array.isArray(catalog?.rockets) ? catalog.rockets : [];
      this._catalogAvailable = Boolean(catalog?.available);

      const activeId = this.getActiveSpaceportId?.() || '';
      if (activeId && this._getSpaceportById(activeId)) {
        this._selectedId = activeId;
      } else if (this._selectedId && !this._getSpaceportById(this._selectedId)) {
        this._selectedId = '';
      }

      this.onCatalogLoaded?.(this._spaceports, this._rockets);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      this._errorMsg = err?.message || 'Failed to load spaceports catalog.';
    } finally {
      if (this._abortCtrl === ctrl) {
        this._isLoading = false;
        this.render();
      }
    }
  }

  selectSpaceport(spaceportId, { notify = false, scrollIntoView = false } = {}) {
    this._selectedId = spaceportId || '';
    this._feedbackMsg = '';
    this.render();

    if (scrollIntoView && this._selectedId) {
      const itemEl = this._root.querySelector(
        `[data-sp-action="select-spaceport"][data-sp-id="${CSS.escape(this._selectedId)}"]`
      );
      itemEl?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }

    if (notify) {
      const sp = this._getSpaceportById(this._selectedId);
      this.onSelectSpaceport?.(sp);
    }
  }

  syncActiveMission() {
    this.render();
  }

  getSearchQuery() {
    return this._searchQuery;
  }

  setSearchQuery(query = '') {
    const next = String(query ?? '');
    if (this._searchQuery === next) return;
    this._searchQuery = next;
    const inputEl = this._root.querySelector('[data-sp-field="search"]');
    if (inputEl && inputEl.value !== next) {
      inputEl.value = next;
    }
    this._renderListAndInspector();
  }

  getFilteredSpaceports() {
    return this._getFilteredSpaceports();
  }

  getSelectedSpaceport() {
    return this._getSpaceportById(this._selectedId);
  }

  getSpaceportById(id) {
    return this._getSpaceportById(id);
  }

  getCompatibleRocketsCount(spaceportId) {
    if (!spaceportId) return this._rockets.length;
    return getCompatibleRocketsForSpaceport(this._rockets, spaceportId).length;
  }

  useSpaceportForMission(spaceportId = this._selectedId) {
    const targetId = spaceportId || '';
    if (targetId && this._selectedId !== targetId) {
      this._selectedId = targetId;
    }
    const sp = this._getSpaceportById(targetId);
    const res = this.onUseForMission?.(targetId || null, sp);
    if (res?.applied) {
      this._feedbackWarn = false;
      this._feedbackMsg = sp
        ? `Pinned ${sp.name || sp.id} to active mission.`
        : 'Set active mission to Auto (Compare All).';
    } else {
      this._feedbackWarn = true;
      this._feedbackMsg = 'No active mission selected.';
    }
    this.render();
    return res;
  }

  _renderListAndInspector() {
    const listEl = this._root.querySelector('[data-sp-slot="list"]');
    const countEl = this._root.querySelector('[data-sp-slot="count"]');
    const inspectorEl = this._root.querySelector('[data-sp-slot="inspector"]');
    if (!listEl || !inspectorEl) {
      this.render();
      return;
    }

    const filtered = this._getFilteredSpaceports();
    if (countEl) {
      countEl.textContent = `${filtered.length}/${this._spaceports.length}`;
    }
    listEl.innerHTML = this._buildListHtml(filtered);
    inspectorEl.innerHTML = this._buildInspectorHtml();
  }

  _buildListHtml(filtered) {
    if (this._isLoading && !this._spaceports.length) {
      return `<div class="sp-state-box">Loading cosmoports from Trajectory API...</div>`;
    }
    if (this._errorMsg && !this._spaceports.length) {
      return `
        <div class="sp-state-box">
          <span>${escapeHtml(this._errorMsg)}</span>
          <button type="button" class="sp-action-btn" data-sp-action="refresh">Retry Catalog</button>
        </div>
      `;
    }
    if (!filtered.length) {
      return `<div class="sp-state-box">No cosmoports match the current filter.</div>`;
    }

    const activeSpaceportId = this.getActiveSpaceportId?.() || '';
    return filtered
      .map((sp) => {
        const isSelected = sp.id === this._selectedId;
        const isActive = sp.id === activeSpaceportId;
        const pads = Array.isArray(sp.pads) && sp.pads.length ? sp.pads.join(', ') : '—';
        const coords =
          Number.isFinite(Number(sp.lat_deg)) && Number.isFinite(Number(sp.lon_deg))
            ? formatCoords(sp.lat_deg, sp.lon_deg)
            : '—';

        return `
          <button
            type="button"
            class="sp-item ${isSelected ? 'selected' : ''}"
            data-sp-action="select-spaceport"
            data-sp-id="${escapeHtml(sp.id)}"
          >
            <div class="sp-item-top">
              <span class="sp-item-name">${escapeHtml(sp.name || sp.id)}</span>
              <div class="sp-item-badges">
                ${isActive ? '<span class="sp-badge sp-badge--active">ACTIVE</span>' : ''}
                <span class="sp-badge sp-badge--id">${escapeHtml(sp.id)}</span>
              </div>
            </div>
            <div class="sp-item-meta">
              <span>${escapeHtml(sp.country || 'International')} · ${escapeHtml(pads)}</span>
              <span class="sp-item-coords">${escapeHtml(coords)}</span>
            </div>
          </button>
        `;
      })
      .join('');
  }

  _buildInspectorHtml() {
    const activeMission = this.getActiveMission?.();
    const hasMission = Boolean(activeMission);
    const hasLandingSite = Boolean(activeMission?.landingSite);
    const sp = this._getSpaceportById(this._selectedId);

    if (!sp) {
      const allRockets = this._rockets;
      return `
        <div class="sp-inspector-header">
          <div>
            <span class="sp-inspector-eyebrow">LAUNCH MODE</span>
            <div class="sp-inspector-title">Auto (Compare All Cosmoports)</div>
          </div>
          <span class="sp-badge">${this._spaceports.length} SITES</span>
        </div>
        <div class="sp-source-note">
          Solver evaluates all ${this._spaceports.length} catalog spaceports and ${allRockets.length} launch vehicles to pick the minimum-Δv or best-window transfer.
        </div>
        <div class="sp-actions">
          <button type="button" class="sp-action-btn" data-sp-action="use-for-mission" ${hasMission ? '' : 'disabled'}>
            Use Auto for Mission
          </button>
          <button
            type="button"
            class="sp-action-btn sp-action-btn--primary"
            data-sp-action="apply-recalc"
            ${hasMission && hasLandingSite ? '' : 'disabled'}
            title="${hasLandingSite ? 'Apply Auto spaceport selection and run trajectory solver' : 'Set a landing site on the active mission first'}"
          >
            Apply &amp; Recalculate Trajectory
          </button>
          ${this._feedbackMsg ? `<div class="sp-feedback ${this._feedbackWarn ? 'sp-feedback--warn' : ''}">${escapeHtml(this._feedbackMsg)}</div>` : ''}
        </div>
      `;
    }

    const pads = Array.isArray(sp.pads) ? sp.pads : [];
    const compatibleRockets = getCompatibleRocketsForSpaceport(sp.id, this._rockets);
    const coords =
      Number.isFinite(Number(sp.lat_deg)) && Number.isFinite(Number(sp.lon_deg))
        ? formatCoords(sp.lat_deg, sp.lon_deg)
        : '—';
    const limitsText = formatLaunchLimits(sp);

    const padsHtml = pads.length
      ? pads.map((pad) => `<span class="sp-chip">${escapeHtml(pad)}</span>`).join('')
      : '<span class="sp-chip">Unspecified</span>';

    const rocketsHtml = compatibleRockets.length
      ? compatibleRockets
          .map((rk) => {
            const cfg = rk?.resolved?.config || rk;
            const name = cfg?.name || rk.id;
            const tliKg = Number(cfg?.params?.payload_tli_kg);
            const tliLabel = Number.isFinite(tliKg) && tliKg > 0 ? ` · ${Math.round(tliKg).toLocaleString()} kg` : '';
            return `<span class="sp-chip sp-chip--rocket">${escapeHtml(name + tliLabel)}</span>`;
          })
          .join('')
      : '<span class="sp-chip">No compatible rockets listed</span>';

    return `
      <div class="sp-inspector-header">
        <div>
          <span class="sp-inspector-eyebrow">${escapeHtml(sp.country || 'SPACEPORT')} · ${escapeHtml(String(sp.id).toUpperCase())}</span>
          <div class="sp-inspector-title">${escapeHtml(sp.name || sp.id)}</div>
        </div>
      </div>

      <div class="sp-inspector-grid">
        <div class="sp-kv">
          <span class="sp-k">COORDINATES</span>
          <span class="sp-v">${escapeHtml(coords)}</span>
        </div>
        <div class="sp-kv">
          <span class="sp-k">LAUNCH LIMITS</span>
          <span class="sp-v">${escapeHtml(limitsText)}</span>
        </div>
        <div class="sp-kv sp-kv--full">
          <span class="sp-k">LAUNCH PADS (${pads.length})</span>
          <div class="sp-chips-wrap">${padsHtml}</div>
        </div>
        <div class="sp-kv sp-kv--full">
          <span class="sp-k">COMPATIBLE ROCKETS (${compatibleRockets.length})</span>
          <div class="sp-chips-wrap">${rocketsHtml}</div>
        </div>
      </div>

      ${sp.limits_source ? `<div class="sp-source-note">${escapeHtml(sp.limits_source)}</div>` : ''}

      <div class="sp-actions">
        <button type="button" class="sp-action-btn" data-sp-action="use-for-mission" ${hasMission ? '' : 'disabled'}>
          Use for Mission
        </button>
        <button
          type="button"
          class="sp-action-btn sp-action-btn--primary"
          data-sp-action="apply-recalc"
          ${hasMission && hasLandingSite ? '' : 'disabled'}
          title="${hasLandingSite ? 'Pin this spaceport and recalculate mission trajectory' : 'Set a landing site on the active mission first'}"
        >
          Apply &amp; Recalculate Trajectory
        </button>
        ${this._feedbackMsg ? `<div class="sp-feedback ${this._feedbackWarn ? 'sp-feedback--warn' : ''}">${escapeHtml(this._feedbackMsg)}</div>` : ''}
      </div>
    `;
  }

  render() {
    const activeSpaceportId = this.getActiveSpaceportId?.() || '';
    const countries = Array.from(
      new Set(this._spaceports.map((sp) => sp.country).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b));

    const countryOptionsHtml = [
      `<option value="ALL" ${this._countryFilter === 'ALL' ? 'selected' : ''}>All Countries (${this._spaceports.length})</option>`,
      ...countries.map(
        (c) =>
          `<option value="${escapeHtml(c)}" ${this._countryFilter === c ? 'selected' : ''}>${escapeHtml(c)}</option>`
      ),
    ].join('');

    const filtered = this._getFilteredSpaceports();
    const isAutoSelected = !this._selectedId;
    const isAutoActive = !activeSpaceportId;

    this._root.innerHTML = `
      <div class="sp-toolbar">
        <div class="sp-search-row">
          <input
            type="search"
            class="sp-search-input"
            data-sp-field="search"
            placeholder="Search cosmoport, ID, pad, country..."
            value="${escapeHtml(this._searchQuery)}"
          />
          <button
            type="button"
            class="sp-refresh-btn"
            data-sp-action="refresh"
            title="Refresh Spaceports Catalog"
            aria-label="Refresh Spaceports Catalog"
            ${this._isLoading ? 'disabled' : ''}
          >
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8">
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <path d="M21 3v6h-6" />
            </svg>
          </button>
        </div>
        <div class="sp-filter-row">
          <select class="sp-country-select" data-sp-field="country" aria-label="Filter by country">
            ${countryOptionsHtml}
          </select>
          <span class="sp-count-pill" data-sp-slot="count">${filtered.length}/${this._spaceports.length}</span>
        </div>
      </div>

      <button
        type="button"
        class="sp-auto-card ${isAutoSelected ? 'selected' : ''}"
        data-sp-action="select-auto"
      >
        <div class="sp-auto-main">
          <span class="sp-auto-title">Auto (Compare All)</span>
          <span class="sp-auto-sub">Let trajectory solver choose optimal spaceport</span>
        </div>
        <div class="sp-item-badges">
          ${isAutoActive ? '<span class="sp-badge sp-badge--active">ACTIVE</span>' : ''}
          <span class="sp-badge">AUTO</span>
        </div>
      </button>

      <div class="sp-list-scroll" data-sp-slot="list">
        ${this._buildListHtml(filtered)}
      </div>

      <div class="sp-inspector" data-sp-slot="inspector">
        ${this._buildInspectorHtml()}
      </div>
    `;
  }

  dispose() {
    this._abortCtrl?.abort();
    this._root.remove();
  }
}
