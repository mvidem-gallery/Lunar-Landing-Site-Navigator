import * as THREE from 'three';
import {
  LOD_CONFIG,
  MAP_LAYERS,
  MOON_CONFIG,
  TRAJECTORY_CONFIG,
  VIEW_MODES,
} from '../config/constants.js';
import {
  formatCoords,
  formatTransitDuration,
  formatUtcCompact,
} from '../data/missionModel.js';

const TAB_TITLES = {
  missions: { title: 'Mission', badge: 'MISSION' },
  sites: { title: 'Landing Sites', badge: 'CATALOG' },
  spaceports: { title: 'Spaceports', badge: 'LAUNCH SITES' },
  layers: { title: 'Map Layers', badge: 'LAYERS' },
  info: { title: 'Telemetry & Info', badge: 'METADATA' },
  ai: { title: 'Report', badge: 'DSS' },
  'surface-params': { title: 'Surface Controls', badge: 'SURFACE' },
};

const LAYER_DESCRIPTIONS = {
  LRO_WAC_LOCAL: {
    title: 'LRO WAC (Z2–Z8) + Kaguya TC (Z9–Z12)',
    desc: 'Local LRO WAC base tiles (up to 83 m/px) with automatic transition to Kaguya TC Ortho 4096ppd (NASA Moon Trek / USGS WMS) when zooming in.',
  },
  KAGUYA_TC_GLOBAL: {
    title: 'Kaguya TC Ortho 4096ppd (Z2–Z12)',
    desc: 'High-resolution global orthophoto mosaic from the SELENE/Kaguya Terrain Camera.',
  },
};

export class UIController {
  constructor() {
    this.leftDock = document.getElementById('left-dock');
    this.leftCollapseBtn = document.getElementById('left-collapse-btn');
    this.leftDrawerTitle = document.getElementById('left-drawer-title');
    this.leftDrawerBadge = document.getElementById('left-drawer-badge');
    this.reportCloseBtn = document.getElementById('report-close-btn');
    this.railTabBtns = Array.from(document.querySelectorAll('[data-rail-tab]'));
    this.tabPanes = {
      missions: document.getElementById('tab-missions'),
      sites: document.getElementById('tab-sites'),
      spaceports: document.getElementById('panel-spaceports'),
      layers: document.getElementById('tab-layers'),
      info: document.getElementById('panel-info'),
      ai: document.getElementById('tab-ai'),
      'surface-params': document.getElementById('panel-surface-params'),
    };

    this.topFloatingBar = document.getElementById('top-floating-bar');
    this.topMissionPill = document.getElementById('top-mission-pill');
    this.topMissionNameEl = document.getElementById('top-mission-name');
    this.viewModeBtns = Array.from(document.querySelectorAll('[data-view-mode]'));
    this.bottomDock = document.getElementById('bottom-dock');
    this.surfaceTopHud = document.getElementById('surface-top-hud');
    this.surfaceQuickPointsEl = document.getElementById('surface-quick-points');
    this.surfaceCoordsPillEl = document.getElementById('surface-coords-pill');
    this.surfaceDemBadgeEl = document.getElementById('surface-dem-badge');
    this.surfaceFovBadgeEl = document.getElementById('surface-fov-badge');

    // Легенда кольорів фаз траєкторії у нижній панелі (Cislunar View)
    this.trajPhaseLegendEl = document.getElementById('traj-phase-legend');

    // Пошук
    this.searchInput = document.getElementById('global-search-input');
    this.searchClearBtn = document.getElementById('global-search-clear');
    this.searchResultsEl = document.getElementById('global-search-results');

    // Шари та оверлеї
    this.layerSelector = document.getElementById('layer-selector');
    this.activeLayerNameEl = document.getElementById('active-layer-name');
    this.activeLayerDescEl = document.getElementById('active-layer-desc');
    this.toggleEarthDisk = document.getElementById('toggle-earth-disk');
    this.toggleSolarLighting = document.getElementById('toggle-solar-lighting');
    this.toggleHeatmap = document.getElementById('toggle-illumination-heatmap');
    this.toggleCoordGrid = document.getElementById('toggle-coord-grid');
    this.heatmapLegend = document.getElementById('heatmap-legend');

    this.hamburgerMenuBtn = document.getElementById('hamburger-menu-btn');
    this.quickMenuPopover = document.getElementById('quick-menu-popover');
    this.overlaysCollapseBtn = document.getElementById('overlays-collapse-btn');
    this.overlaysBody = document.getElementById('overlays-body');
    this.collapseSectionBtns = Array.from(document.querySelectorAll('[data-collapse-target]'));
    this.overlayChips = {
      grid: document.querySelector('[data-overlay-toggle="grid"]'),
      solar: document.querySelector('[data-overlay-toggle="solar"]'),
      heatmap: document.querySelector('[data-overlay-toggle="heatmap"]'),
      earth: document.querySelector('[data-overlay-toggle="earth"]'),
    };

    // Права панель та швидкі кнопки
    this.rightInfoToggleBtn = document.getElementById('right-info-toggle-btn');
    this.rightInfoCloseBtn = document.getElementById('right-info-close-btn');
    this.homeViewBtn = document.getElementById('home-view-btn');
    this.quickSolarBtn = document.getElementById('quick-solar-btn');
    this.rightRulerBtn = document.getElementById('ruler-toggle-btn');
    this.simpleTrajectoryBtn = document.getElementById('simple-trajectory-btn');
    this.railDashboardBtn = document.getElementById('rail-dashboard-btn');

    // Телеметрія (права панель + нижня стрічка)
    this.cameraStatus = document.getElementById('camera-status');
    this.solarStatus = document.getElementById('solar-status');
    this.telemetryContent = document.getElementById('telemetry-content');
    this.rightMissionSummary = document.getElementById('right-mission-summary');

    // Info tab (#panel-info)
    this.infoDemResolutionEl = document.getElementById('info-dem-resolution');
    this.infoMissionNameEl = document.getElementById('info-mission-name');
    this.infoSiteNameEl = document.getElementById('info-site-name');
    this.infoSiteCoordsEl = document.getElementById('info-site-coords');
    this.infoMissionWindowEl = document.getElementById('info-mission-window');
    this.infoViewModeEl = document.getElementById('info-view-mode');
    this.infoViewportLayerEl = document.getElementById('info-viewport-layer');
    this.infoViewportLodEl = document.getElementById('info-viewport-lod');
    this.infoViewportAltEl = document.getElementById('info-viewport-alt');
    this.infoViewportResEl = document.getElementById('info-viewport-res');
    this.infoOvSolarEl = document.getElementById('info-ov-solar');
    this.infoOvEarthEl = document.getElementById('info-ov-earth');
    this.infoOvHeatmapEl = document.getElementById('info-ov-heatmap');
    this.infoTrajPhaseEl = document.getElementById('info-traj-phase');
    this.infoTrajSpaceportEl = document.getElementById('info-traj-spaceport');
    this.infoTrajVehicleEl = document.getElementById('info-traj-vehicle');
    this.infoTrajTransferEl = document.getElementById('info-traj-transfer');
    this.infoTrajLaunchEl = document.getElementById('info-traj-launch');
    this.infoTrajLandingEl = document.getElementById('info-traj-landing');
    this.infoTrajDurationEl = document.getElementById('info-traj-duration');
    this.infoTrajDeltaVEl = document.getElementById('info-traj-deltav');
    this.infoTrajElapsedEl = document.getElementById('info-traj-elapsed');
    this.infoTrajDistanceEl = document.getElementById('info-traj-distance');
    this.infoSunSourceEl = document.getElementById('info-sun-source');
    this.infoSunLatLonEl = document.getElementById('info-sun-latlon');
    this.infoEphemUtcEl = document.getElementById('info-ephem-utc');
    this.infoEarthLatLonEl = document.getElementById('info-earth-latlon');
    this.infoEarthStatusEl = document.getElementById('info-earth-status');

    this.btsStatusIcon = document.getElementById('bts-status-icon');
    this.btsLat = document.getElementById('bts-lat');
    this.btsLon = document.getElementById('bts-lon');
    this.btsIllum = document.getElementById('bts-illum');
    this.btsRes = document.getElementById('bts-res');
    this.btsAlt = document.getElementById('bts-alt');

    this.scaleLabel = document.getElementById('scale-label');
    this.scaleLine = document.getElementById('scale-line');

    this.compassNeedleEl = document.getElementById('compass-needle');
    this.compassSunDotEl = document.getElementById('compass-sun-dot');

    this.modeTransitionHud = document.getElementById('mode-transition-hud');
    this.modeTransitionFromEl = document.getElementById('mode-transition-from');
    this.modeTransitionToEl = document.getElementById('mode-transition-to');
    this.modeTransitionTitleEl = document.getElementById('mode-transition-title');
    this.modeTransitionSubtitleEl = document.getElementById('mode-transition-subtitle');
    this.modeTransitionFillEl = document.getElementById('mode-transition-progress-fill');

    this.layerChangeCallback = null;
    this.diskToggleCallback = null;
    this.lightingToggleCallback = null;
    this.heatmapToggleCallback = null;
    this.coordGridToggleCallback = null;
    this.homeCallback = null;
    this.flyToCallback = null;
    this.viewModeChangeCallback = null;
    this.surfaceModeCallback = null;
    this.surfaceQuickPointCallback = null;
    this.cislunarFocusChangeCallback = null;
    this.searchProvider = null;
    this.topMissionClickCallback = null;
    this.leftTabChangeCallback = null;
    this.dashboardClickCallback = null;

    this.trajectoryToggleCallback = null;
    this.trajectoryFileLoadCallback = null;
    this.trajectoryPlayPauseCallback = null;
    this.trajectoryScrubCallback = null;
    this.simpleTrajectoryToggleCallback = null;
    this._isTrajectoryPlaying = true;
    this._isSimpleTrajectory = true;
    this._isSurfaceModalOpen = false;
    this._currentViewMode = VIEW_MODES.LUNAR;

    this._isRightDrawerOpen = false;
    this._isLeftCollapsed = false;
    this._activeLeftTab = 'missions';
    this._prevLeftTabBeforeReport = 'missions';
    this._prevLeftTabBeforeSpaceports = 'missions';
    this._wasCollapsedBeforeReport = false;
    this._isQuickMenuOpen = false;
    this._modeTransitionSeq = 0;
    this._modeTransitionTimer = null;
    this._camFwd = new THREE.Vector3();
    this._camRight = new THREE.Vector3();
    this._camUp = new THREE.Vector3();
    this._northTangent = new THREE.Vector3();

    this._bindEvents();
    this._syncLayerInfo(LOD_CONFIG.DEFAULT_LAYER);
    this.setViewModeUI(VIEW_MODES.LUNAR);
  }

  _bindEvents() {
    this.viewModeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const rawMode = btn.dataset.viewMode;
        const mode =
          rawMode === VIEW_MODES.SURFACE || rawMode === 'SURFACE_VIEW'
            ? VIEW_MODES.SURFACE
            : rawMode === VIEW_MODES.CISLUNAR || rawMode === 'CISLUNAR_VIEW'
              ? VIEW_MODES.CISLUNAR
              : VIEW_MODES.LUNAR;
        this.viewModeChangeCallback?.(mode);
      });
    });

    this.railTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.railTab;
        if (tab === 'ai' && this._activeLeftTab !== 'ai') {
          this._prevLeftTabBeforeReport = this._activeLeftTab || 'missions';
          this._wasCollapsedBeforeReport = this._isLeftCollapsed;
        }
        if (this._isLeftCollapsed) {
          this.setLeftCollapsed(false);
        }
        this.setLeftTab(tab);
      });
    });

    this.reportCloseBtn?.addEventListener('click', () => {
      this.closeReportPanel();
    });

    this.railDashboardBtn?.addEventListener('click', () => {
      this.dashboardClickCallback?.();
    });

    if (this.leftCollapseBtn) {
      this.leftCollapseBtn.addEventListener('click', () => {
        this.setLeftCollapsed(!this._isLeftCollapsed);
      });
    }

    // Hamburger menu (3 lines) -> Map Overlays popover
    if (this.hamburgerMenuBtn && this.quickMenuPopover) {
      const setMenuOpen = (open) => {
        this._isQuickMenuOpen = Boolean(open);
        this.quickMenuPopover.classList.toggle('open', this._isQuickMenuOpen);
        this.hamburgerMenuBtn.classList.toggle('active', this._isQuickMenuOpen);
        this.hamburgerMenuBtn.setAttribute('aria-expanded', this._isQuickMenuOpen ? 'true' : 'false');
      };

      this.hamburgerMenuBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenuOpen(!this._isQuickMenuOpen);
      });

      window.addEventListener('pointerdown', (e) => {
        if (
          this._isQuickMenuOpen &&
          !this.quickMenuPopover.contains(e.target) &&
          !this.hamburgerMenuBtn.contains(e.target)
        ) {
          setMenuOpen(false);
        }
      });

      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && this._isQuickMenuOpen) {
          setMenuOpen(false);
        }
      });
    }

    // Unified collapsible arrow buttons for HUD sections
    this.collapseSectionBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.collapseTarget;
        const targetEl = targetId ? document.getElementById(targetId) : null;
        if (!targetEl) return;
        const collapsed = targetEl.classList.toggle('collapsed');
        btn.classList.toggle('collapsed', collapsed);
        btn.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        const headerEl = btn.closest('.panel-header--collapsible');
        if (headerEl) {
          headerEl.classList.toggle('is-collapsed', collapsed);
        }
        if (targetId === 'timeline-mount') {
          document.body.classList.toggle('timeline-collapsed', collapsed);
        }
      });
    });

    if (this.layerSelector) {
      this.layerSelector.value = LOD_CONFIG.DEFAULT_LAYER;
      this.layerSelector.addEventListener('change', (e) => {
        this._syncLayerInfo(e.target.value);
        if (this.layerChangeCallback) {
          this.layerChangeCallback(e.target.value);
        }
      });
    }

    // Синхронізація чекбоксів (вкладка Layers) та чіпів (Map Overlays)
    const setSolar = (enabled) => {
      if (this.toggleSolarLighting) this.toggleSolarLighting.checked = enabled;
      if (this.overlayChips.solar) this.overlayChips.solar.classList.toggle('active', enabled);
      if (this.quickSolarBtn) this.quickSolarBtn.classList.toggle('active', enabled);
      this._syncInfoOverlays();
      if (this.lightingToggleCallback) this.lightingToggleCallback(enabled);
    };

    const setEarthDisk = (enabled) => {
      if (this.toggleEarthDisk) this.toggleEarthDisk.checked = enabled;
      if (this.overlayChips.earth) this.overlayChips.earth.classList.toggle('active', enabled);
      this._syncInfoOverlays();
      if (this.diskToggleCallback) this.diskToggleCallback(enabled);
    };

    const setHeatmap = (enabled) => {
      if (this.toggleHeatmap) this.toggleHeatmap.checked = enabled;
      if (this.overlayChips.heatmap) this.overlayChips.heatmap.classList.toggle('active', enabled);
      if (this.heatmapLegend) this.heatmapLegend.style.display = enabled ? 'block' : 'none';
      this._syncInfoOverlays();
      if (this.heatmapToggleCallback) this.heatmapToggleCallback(enabled);
    };

    const setCoordGrid = (enabled) => {
      if (this.toggleCoordGrid) this.toggleCoordGrid.checked = enabled;
      if (this.overlayChips.grid) this.overlayChips.grid.classList.toggle('active', enabled);
      if (this.coordGridToggleCallback) this.coordGridToggleCallback(enabled);
    };

    this._syncInfoOverlays();

    this.toggleSolarLighting?.addEventListener('change', (e) => setSolar(e.target.checked));
    this.overlayChips.solar?.addEventListener('click', () => setSolar(!this.toggleSolarLighting.checked));
    this.quickSolarBtn?.addEventListener('click', () => setSolar(!this.toggleSolarLighting.checked));

    this.toggleEarthDisk?.addEventListener('change', (e) => setEarthDisk(e.target.checked));
    this.overlayChips.earth?.addEventListener('click', () => setEarthDisk(!this.toggleEarthDisk.checked));

    this.toggleHeatmap?.addEventListener('change', (e) => setHeatmap(e.target.checked));
    this.overlayChips.heatmap?.addEventListener('click', () => setHeatmap(!this.toggleHeatmap.checked));

    this.toggleCoordGrid?.addEventListener('change', (e) => setCoordGrid(e.target.checked));
    this.overlayChips.grid?.addEventListener('click', () => setCoordGrid(!this.toggleCoordGrid.checked));

    // Права панель інформації
    this.rightInfoToggleBtn?.addEventListener('click', () => this.toggleRightDrawer());
    this.rightInfoCloseBtn?.addEventListener('click', () => this.setRightDrawerOpen(false));

    this.topMissionPill?.addEventListener('click', () => {
      this.topMissionClickCallback?.();
    });

    this.surfaceQuickPointsEl?.addEventListener('click', (e) => {
      const chip = e.target.closest('[data-lh-point-key]');
      if (chip) {
        this.surfaceQuickPointCallback?.(chip.dataset.lhPointKey);
      }
    });

    // Перемикач спрощеної/натуральної траєкторії
    this.simpleTrajectoryBtn?.addEventListener('click', () => {
      const next = !this._isSimpleTrajectory;
      this.setSimpleTrajectoryUI(next);
      this.simpleTrajectoryToggleCallback?.(next);
    });

    // Кнопка Home
    this.homeViewBtn?.addEventListener('click', () => this.homeCallback?.());

    // Клавіша I для відкриття/закриття правої панелі інформації
    window.addEventListener('keydown', (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyI' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        this.toggleRightDrawer();
      }
    });

    // Глобальний пошук координат і точок
    this._bindSearchEvents();
  }

  _bindSearchEvents() {
    if (!this.searchInput) return;

    const closeResults = () => {
      this.searchResultsEl?.classList.remove('open');
    };

    const parseLatLon = (raw) => {
      const cleaned = raw.trim().replace(/°/g, '');
      const match = cleaned.match(
        /^(-?\d+(?:\.\d+)?)\s*([NSns])?[\s,;]+(-?\d+(?:\.\d+)?)\s*([EWew])?$/
      );
      if (!match) return null;
      let lat = Number.parseFloat(match[1]);
      let lon = Number.parseFloat(match[3]);
      if (match[2] && match[2].toUpperCase() === 'S') lat = -Math.abs(lat);
      if (match[4] && match[4].toUpperCase() === 'W') lon = -Math.abs(lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        return null;
      }
      return { lat, lon };
    };

    const renderResults = () => {
      const q = this.searchInput.value.trim();
      this.searchClearBtn?.classList.toggle('visible', q.length > 0);
      if (!q) {
        closeResults();
        return;
      }

      const items = [];
      const coords = parseLatLon(q);
      if (coords) {
        items.push({
          name: 'Go to coordinates',
          lat: coords.lat,
          lon: coords.lon,
          zoom: 55,
          isDirectCoord: true,
        });
      }

      if (typeof this.searchProvider === 'function') {
        const lower = q.toLowerCase();
        const catalog = this.searchProvider() || [];
        for (const entry of catalog) {
          if (
            entry.name?.toLowerCase().includes(lower) ||
            entry.region?.toLowerCase().includes(lower) ||
            entry.program?.toLowerCase().includes(lower)
          ) {
            items.push({
              name: entry.name,
              lat: entry.lat,
              lon: entry.lon,
              zoom: entry.status === 'planned' ? 45 : 65,
            });
          }
          if (items.length >= 12) break;
        }
      }

      if (items.length === 0) {
        closeResults();
        return;
      }

      const esc = UIController.escapeHtml;
      this.searchResultsEl.innerHTML = items
        .map(
          (item, idx) => `
          <div class="search-result-item" data-search-idx="${idx}">
            <span class="search-result-name">${item.isDirectCoord ? '<span class="search-coord-tag">COORD</span>' : ''}${esc(item.name)}</span>
            <span class="search-result-coords">${item.lat.toFixed(2)}°, ${item.lon.toFixed(2)}°</span>
          </div>
        `
        )
        .join('');

      this._lastSearchItems = items;
      this.searchResultsEl.classList.add('open');
    };

    this.searchInput.addEventListener('input', renderResults);
    this.searchInput.addEventListener('focus', renderResults);
    this.searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const coords = parseLatLon(this.searchInput.value);
        if (coords && this.flyToCallback) {
          this.flyToCallback(coords.lat, coords.lon, 55);
          closeResults();
        } else if (this._lastSearchItems && this._lastSearchItems.length > 0 && this.flyToCallback) {
          const first = this._lastSearchItems[0];
          this.flyToCallback(first.lat, first.lon, first.zoom || 60);
          closeResults();
        }
      } else if (e.key === 'Escape') {
        closeResults();
        this.searchInput.blur();
      }
    });

    this.searchResultsEl?.addEventListener('click', (e) => {
      const row = e.target.closest('[data-search-idx]');
      if (!row || !this._lastSearchItems) return;
      const item = this._lastSearchItems[Number(row.dataset.searchIdx)];
      if (item && this.flyToCallback) {
        this.flyToCallback(item.lat, item.lon, item.zoom || 60);
        closeResults();
      }
    });

    this.searchClearBtn?.addEventListener('click', () => {
      this.searchInput.value = '';
      this.searchClearBtn.classList.remove('visible');
      closeResults();
      this.searchInput.focus();
    });

    window.addEventListener('pointerdown', (e) => {
      if (!this.searchInput.contains(e.target) && !this.searchResultsEl?.contains(e.target)) {
        closeResults();
      }
    });
  }

  setTrajectoryPlayingUI(isPlaying) {
    this._isTrajectoryPlaying = Boolean(isPlaying);
  }

  setLeftTab(tabName) {
    if (!this.tabPanes[tabName]) return;
    if (tabName === 'ai' && this._activeLeftTab !== 'ai') {
      this._prevLeftTabBeforeReport = this._activeLeftTab || 'missions';
    }
    if (tabName === 'spaceports' && this._activeLeftTab !== 'spaceports') {
      this._prevLeftTabBeforeSpaceports = this._activeLeftTab || 'missions';
      if (this._isQuickMenuOpen) {
        this._isQuickMenuOpen = false;
        this.quickMenuPopover?.classList.remove('open');
        this.hamburgerBtn?.setAttribute('aria-expanded', 'false');
      }
    }
    this._activeLeftTab = tabName;

    this.railTabBtns.forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.railTab === tabName);
    });
    Object.entries(this.tabPanes).forEach(([key, pane]) => {
      pane?.classList.toggle('active', key === tabName);
    });

    const meta = TAB_TITLES[tabName] || { title: 'Panel', badge: '' };
    if (this.leftDrawerTitle) this.leftDrawerTitle.textContent = meta.title;
    if (this.leftDrawerBadge) this.leftDrawerBadge.textContent = meta.badge;
    if (this.reportCloseBtn) {
      const isAi = tabName === 'ai';
      this.reportCloseBtn.hidden = !isAi;
      this.reportCloseBtn.setAttribute('aria-hidden', isAi ? 'false' : 'true');
    }
    document.body.classList.toggle('ai-tab-active', tabName === 'ai' && !this._isLeftCollapsed);
    document.body.classList.toggle('spaceports-tab-active', tabName === 'spaceports');
    this.leftTabChangeCallback?.(this._activeLeftTab, { collapsed: this._isLeftCollapsed });
  }

  closeReportPanel() {
    const fallbackTab =
      this._prevLeftTabBeforeReport && this._prevLeftTabBeforeReport !== 'ai'
        ? this._prevLeftTabBeforeReport
        : 'missions';
    const shouldCollapse = Boolean(this._wasCollapsedBeforeReport);
    this._wasCollapsedBeforeReport = false;
    this.setLeftTab(fallbackTab);
    if (shouldCollapse) {
      this.setLeftCollapsed(true);
    }
  }

  exitSpaceports() {
    if (this._activeLeftTab !== 'spaceports') return false;
    const fallbackTab =
      this._prevLeftTabBeforeSpaceports &&
      this._prevLeftTabBeforeSpaceports !== 'spaceports' &&
      this.tabPanes[this._prevLeftTabBeforeSpaceports]
        ? this._prevLeftTabBeforeSpaceports
        : 'missions';
    this.setLeftTab(fallbackTab);
    return true;
  }

  setLeftCollapsed(collapsed) {
    this._isLeftCollapsed = Boolean(collapsed);
    this.leftDock?.classList.toggle('collapsed', this._isLeftCollapsed);
    this.bottomDock?.classList.toggle('left-collapsed', this._isLeftCollapsed);
    this.topFloatingBar?.classList.toggle('left-collapsed', this._isLeftCollapsed);
    document.body.classList.toggle('left-collapsed', this._isLeftCollapsed);
    document.body.classList.toggle(
      'ai-tab-active',
      this._activeLeftTab === 'ai' && !this._isLeftCollapsed
    );
    document.body.classList.toggle(
      'spaceports-tab-active',
      this._activeLeftTab === 'spaceports'
    );
    window.dispatchEvent(new Event('resize'));
    this.leftTabChangeCallback?.(this._activeLeftTab, { collapsed: this._isLeftCollapsed });
  }

  getActiveLeftTab() {
    return this._activeLeftTab;
  }

  isLeftCollapsed() {
    return this._isLeftCollapsed;
  }

  onLeftTabChange(callback) {
    this.leftTabChangeCallback = callback;
  }

  toggleRightDrawer() {
    this.setRightDrawerOpen(!this._isRightDrawerOpen);
  }

  setRightDrawerOpen(open) {
    this._isRightDrawerOpen = Boolean(open);
    document.body.classList.toggle('right-drawer-open', this._isRightDrawerOpen);
    this.rightInfoToggleBtn?.classList.toggle('active', this._isRightDrawerOpen);
  }

  setRulerActiveUI(isActive) {
    this.rightRulerBtn?.classList.toggle('active', isActive);
  }

  setDashboardActiveUI(isOpen) {
    this.railDashboardBtn?.classList.toggle('active', Boolean(isOpen));
  }

  setSurfaceModalActiveUI(isOpen) {
    this._isSurfaceModalOpen = Boolean(isOpen);
    document.body.classList.toggle('surface-mode', this._isSurfaceModalOpen);
    this.viewModeBtns.forEach((btn) => {
      const btnMode = btn.dataset.viewMode;
      if (btnMode === VIEW_MODES.SURFACE) {
        btn.classList.toggle('surface-active', this._isSurfaceModalOpen);
        btn.classList.toggle('active', this._isSurfaceModalOpen);
      } else {
        btn.classList.toggle('active', !this._isSurfaceModalOpen && btnMode === this._currentViewMode);
      }
    });
  }

  onSurfaceQuickPointClick(callback) {
    this.surfaceQuickPointCallback = callback;
  }

  updateSurfaceTelemetry(telemetry) {
    if (!telemetry) return;
    const {
      lat,
      lon,
      timeMs,
      resolutionLabel,
      sun,
      earth,
      incidenceDeg,
      oneWaySec,
      roundTripSec,
    } = telemetry;

    if (this.infoDemResolutionEl && resolutionLabel) {
      this.infoDemResolutionEl.textContent = resolutionLabel;
    }
    if (this.infoViewportResEl && resolutionLabel) {
      this.infoViewportResEl.textContent = resolutionLabel;
    }
    if (this.infoSunSourceEl) {
      this.infoSunSourceEl.textContent = 'JPL HORIZONS';
    }
    if (this.infoEphemUtcEl && Number.isFinite(timeMs)) {
      this.infoEphemUtcEl.textContent = `${formatUtcCompact(new Date(timeMs))} UTC`;
    }
    if (this.infoSunLatLonEl && sun) {
      this.infoSunLatLonEl.textContent = `AZ ${sun.azDeg.toFixed(1)}° / EL ${sun.elDeg.toFixed(1)}°`;
    }
    if (this.infoEarthLatLonEl && earth) {
      this.infoEarthLatLonEl.textContent = `AZ ${earth.azDeg.toFixed(1)}° / EL ${earth.elDeg.toFixed(1)}°`;
    }
    if (this.infoEarthStatusEl && earth) {
      this.infoEarthStatusEl.textContent = earth.visible
        ? `Visible · ${Math.round(earth.distanceKm).toLocaleString('en-GB')} km`
        : 'Occluded by local terrain';
    }
    if (this.solarStatus && sun) {
      this.solarStatus.textContent = `SUN ${sun.lit ? 'SUNLIT' : 'SHADOW'} (${sun.elDeg.toFixed(1)}°) · EARTH ${earth?.visible ? 'VISIBLE' : 'OCCLUDED'}`;
    }
    if (this.cameraStatus && Number.isFinite(lat) && Number.isFinite(lon)) {
      this.cameraStatus.textContent = `SURFACE ${formatCoords(lat, lon)}`;
    }
    if (this.telemetryContent && sun && earth) {
      this.telemetryContent.innerHTML = `
        <div class="tele-row"><span>Site Coords</span><strong>${formatCoords(lat, lon)}</strong></div>
        <div class="tele-row"><span>Sun Az / El</span><strong>${sun.azDeg.toFixed(1)}° / ${sun.elDeg.toFixed(1)}°</strong></div>
        <div class="tele-row"><span>Solar Incidence</span><strong>${incidenceDeg.toFixed(1)}° (${sun.lit ? 'SUNLIT' : 'SHADOW'})</strong></div>
        <div class="tele-row"><span>Earth Az / El</span><strong>${earth.azDeg.toFixed(1)}° / ${earth.elDeg.toFixed(1)}° (${earth.visible ? 'VISIBLE' : 'OCCLUDED'})</strong></div>
        <div class="tele-row"><span>Earth Distance</span><strong>${Math.round(earth.distanceKm).toLocaleString('en-GB')} km</strong></div>
        <div class="tele-row"><span>Light Delay</span><strong>${oneWaySec.toFixed(2)}s / ${roundTripSec.toFixed(2)}s</strong></div>
      `;
    }
  }

  updateSurfaceHud({ missionName, coordsText, dataBadge, fovText, points } = {}) {
    if (missionName && this.topMissionNameEl) {
      this.topMissionNameEl.textContent = missionName;
    }
    if (this.surfaceCoordsPillEl && typeof coordsText === 'string' && coordsText.trim()) {
      this.surfaceCoordsPillEl.textContent = coordsText;
    }
    if (this.surfaceDemBadgeEl && typeof dataBadge === 'string' && dataBadge.trim()) {
      this.surfaceDemBadgeEl.textContent = dataBadge;
    }
    if (this.surfaceFovBadgeEl && typeof fovText === 'string' && fovText.trim()) {
      this.surfaceFovBadgeEl.textContent = fovText;
    }
    if (this.surfaceQuickPointsEl && Array.isArray(points)) {
      this.surfaceQuickPointsEl.replaceChildren();
      for (const pt of points) {
        if (!pt?.key) continue;
        const btn = document.createElement('button');
        btn.type = 'button';
        const kind = pt.kind === 'landing' ? 'landing' : pt.kind === 'custom' ? 'custom' : 'waypoint';
        btn.className = `surface-quick-chip ${kind}${pt.active ? ' active' : ''}`;
        btn.dataset.lhPointKey = pt.key;
        if (pt.title) btn.title = pt.title;

        if (pt.badge) {
          const badgeEl = document.createElement('span');
          badgeEl.className = 'sqp-badge';
          badgeEl.textContent = pt.badge;
          btn.appendChild(badgeEl);
        }
        const nameEl = document.createElement('span');
        nameEl.className = 'sqp-name';
        nameEl.textContent = pt.name || pt.key;
        btn.appendChild(nameEl);

        this.surfaceQuickPointsEl.appendChild(btn);
      }
    }
  }

  setViewModeUI(mode) {
    const activeMode =
      mode === VIEW_MODES.CISLUNAR || mode === 'CISLUNAR_VIEW'
        ? VIEW_MODES.CISLUNAR
        : mode === VIEW_MODES.SURFACE || mode === 'SURFACE_VIEW'
          ? VIEW_MODES.SURFACE
          : VIEW_MODES.LUNAR;
    const isSurface = activeMode === VIEW_MODES.SURFACE;
    if (!isSurface) {
      this._currentViewMode = activeMode;
    }
    this._isSurfaceModalOpen = isSurface;
    const isCislunar = activeMode === VIEW_MODES.CISLUNAR;
    document.body.classList.toggle('cislunar-mode', isCislunar);
    document.body.classList.toggle('surface-mode', isSurface);
    if (!isSurface && this._activeLeftTab === 'surface-params') {
      this.setLeftTab('missions');
    }
    this.topFloatingBar?.classList.toggle('left-collapsed', this._isLeftCollapsed);
    if (this.simpleTrajectoryBtn) {
      this.simpleTrajectoryBtn.hidden = !isCislunar;
      this.simpleTrajectoryBtn.setAttribute('aria-hidden', isCislunar ? 'false' : 'true');
    }
    if (this.infoViewModeEl) {
      this.infoViewModeEl.textContent = isSurface
        ? 'SURFACE_VIEW'
        : isCislunar
          ? 'CISLUNAR_VIEW'
          : 'LUNAR_VIEW';
      this.infoViewModeEl.classList.toggle('is-active', isCislunar || isSurface);
    }
    this.viewModeBtns.forEach((btn) => {
      const btnMode = btn.dataset.viewMode;
      if (btnMode === VIEW_MODES.SURFACE) {
        btn.classList.toggle('surface-active', isSurface);
        btn.classList.toggle('active', isSurface);
      } else {
        btn.classList.toggle('active', !isSurface && btnMode === activeMode);
      }
    });
  }

  showModeTransition({
    fromLabel = '3D MOON',
    toLabel = 'TRAJECTORY',
    title = 'SWITCHING VIEW MODE',
    subtitle = 'Synchronizing orbital telemetry...',
    durationMs = 950,
  } = {}) {
    if (!this.modeTransitionHud) return;
    const seq = ++this._modeTransitionSeq;
    if (this._modeTransitionTimer) {
      clearTimeout(this._modeTransitionTimer);
      this._modeTransitionTimer = null;
    }

    const safeDuration = Math.max(350, Number(durationMs) || 950);
    if (this.modeTransitionFromEl) this.modeTransitionFromEl.textContent = fromLabel;
    if (this.modeTransitionToEl) this.modeTransitionToEl.textContent = toLabel;
    if (this.modeTransitionTitleEl) this.modeTransitionTitleEl.textContent = title;
    if (this.modeTransitionSubtitleEl) this.modeTransitionSubtitleEl.textContent = subtitle;

    this.modeTransitionHud.style.setProperty('--mt-duration', `${safeDuration}ms`);
    if (this.modeTransitionFillEl) {
      this.modeTransitionFillEl.classList.remove('running');
      void this.modeTransitionFillEl.offsetWidth;
      this.modeTransitionFillEl.classList.add('running');
    }

    this.modeTransitionHud.classList.add('active');
    this.modeTransitionHud.setAttribute('aria-hidden', 'false');

    this._modeTransitionTimer = setTimeout(() => {
      if (seq !== this._modeTransitionSeq) return;
      this.hideModeTransition();
    }, safeDuration + 80);
  }

  hideModeTransition() {
    if (this._modeTransitionTimer) {
      clearTimeout(this._modeTransitionTimer);
      this._modeTransitionTimer = null;
    }
    if (!this.modeTransitionHud) return;
    this.modeTransitionHud.classList.remove('active');
    this.modeTransitionHud.setAttribute('aria-hidden', 'true');
    this.modeTransitionFillEl?.classList.remove('running');
  }

  setCislunarFocusUI() {}

  setSimpleTrajectoryUI(simple) {
    this._isSimpleTrajectory = Boolean(simple);
    if (this.simpleTrajectoryBtn) {
      this.simpleTrajectoryBtn.classList.toggle('active', this._isSimpleTrajectory);
      this.simpleTrajectoryBtn.setAttribute('aria-checked', this._isSimpleTrajectory ? 'true' : 'false');
    }
  }

  onSimpleTrajectoryToggle(callback) {
    this.simpleTrajectoryToggleCallback = callback;
  }

  updateTrajectoryInfo(info) {
    if (!info) {
      if (this.trajPhaseLegendEl) {
        this.trajPhaseLegendEl.innerHTML = '';
      }
      return;
    }
    const { segments, isPlaying } = info;
    this._isTrajectoryPlaying = Boolean(isPlaying);

    if (this.trajPhaseLegendEl) {
      const phaseCompressed = new Map();
      for (const seg of segments || []) {
        const prev = phaseCompressed.get(seg.phase) || false;
        phaseCompressed.set(seg.phase, prev || Boolean(seg.isCompressed));
      }
      const items = [];
      for (const [phase, isCompressed] of phaseCompressed.entries()) {
        const cfg = TRAJECTORY_CONFIG.PHASES[phase];
        if (!cfg) continue;
        const swatchStyle = isCompressed
          ? `border-top: 2px dashed ${cfg.css}; background: transparent;`
          : `background: ${cfg.css};`;
        const dashedCls = isCompressed ? ' traj-phase-dot--dashed' : '';
        items.push(
          `<span class="traj-phase-item"><span class="traj-phase-dot${dashedCls}" style="${swatchStyle}"></span><span>${UIController.escapeHtml(cfg.label)}</span></span>`
        );
      }
      this.trajPhaseLegendEl.innerHTML = items.join('');
    }
  }

  updateTrajectoryTelemetry() {}

  setTrajectoryError(message) {
    if (message) {
      console.warn('Trajectory status:', message);
    }
  }

  onTrajectoryToggle(callback) {
    this.trajectoryToggleCallback = callback;
  }

  onTrajectoryFileLoad(callback) {
    this.trajectoryFileLoadCallback = callback;
  }

  onTrajectoryPlayPause(callback) {
    this.trajectoryPlayPauseCallback = callback;
  }

  onTrajectoryScrub(callback) {
    this.trajectoryScrubCallback = callback;
  }

  _syncLayerInfo(layerId) {
    const info = LAYER_DESCRIPTIONS[layerId];
    if (info && this.activeLayerNameEl && this.activeLayerDescEl) {
      this.activeLayerNameEl.textContent = info.title;
      this.activeLayerDescEl.textContent = info.desc;
    }
    if (info && this.infoDemResolutionEl) {
      this.infoDemResolutionEl.textContent = info.title;
    }
    if (info && this.infoViewportLayerEl) {
      this.infoViewportLayerEl.textContent = info.title;
      this.infoViewportLayerEl.title = info.title;
    }
  }

  _syncInfoOverlays() {
    this.infoOvSolarEl?.classList.toggle('is-active', Boolean(this.toggleSolarLighting?.checked));
    this.infoOvEarthEl?.classList.toggle('is-active', Boolean(this.toggleEarthDisk?.checked));
    this.infoOvHeatmapEl?.classList.toggle('is-active', Boolean(this.toggleHeatmap?.checked));
  }

  onLayerChange(callback) {
    this.layerChangeCallback = callback;
  }

  onToggleEarthDisk(callback) {
    this.diskToggleCallback = callback;
  }

  onToggleSolarLighting(callback) {
    this.lightingToggleCallback = callback;
  }

  onToggleIlluminationHeatmap(callback) {
    this.heatmapToggleCallback = callback;
  }

  onToggleCoordGrid(callback) {
    this.coordGridToggleCallback = callback;
  }

  onHomeClick(callback) {
    this.homeCallback = callback;
  }

  onFlyToSearch(callback) {
    this.flyToCallback = callback;
  }

  onViewModeChange(callback) {
    this.viewModeChangeCallback = callback;
  }

  onCislunarFocusChange(callback) {
    this.cislunarFocusChangeCallback = callback;
  }

  setSearchProvider(providerFn) {
    this.searchProvider = providerFn;
  }

  onTopMissionClick(callback) {
    this.topMissionClickCallback = callback;
  }

  onDashboardClick(callback) {
    this.dashboardClickCallback = callback;
  }

  setLoading(isLoading) {
    if (this.btsStatusIcon) {
      this.btsStatusIcon.classList.toggle('loading', Boolean(isLoading));
    }
    if (isLoading && this.solarStatus) {
      this.solarStatus.innerHTML = 'Querying JPL Horizons ephemeris...';
    }
  }

  updateMissionSummary(mission) {
    if (!mission) return;
    if (this.topMissionNameEl) {
      this.topMissionNameEl.textContent = mission.name;
    } else if (this.topMissionPill) {
      this.topMissionPill.textContent = mission.name;
    }
    if (this.topMissionPill) {
      this.topMissionPill.title = `Active Mission: ${mission.name}`;
    }
    if (this.rightMissionSummary) {
      const esc = UIController.escapeHtml;
      const targetText = mission.landingSite
        ? `${mission.landingSite.name} (${formatCoords(mission.landingSite.lat, mission.landingSite.lon)})`
        : 'Unset';
      const landingDateText = formatUtcCompact(mission.flight?.landingDateIso);
      const transitSec = mission.flight?.transitDurationSec ?? mission.trajectory?.meta?.durationSec ?? null;
      const transitText = formatTransitDuration(transitSec);
      const hasTraj = mission.trajectory?.sourceType && mission.trajectory.sourceType !== 'none';
      const trajText = hasTraj
        ? mission.trajectory?.meta?.rocket || mission.trajectory?.fileName || 'Attached'
        : 'None';

      this.rightMissionSummary.innerHTML = `
        <div class="data-row"><span>Mission:</span> <span class="data-val">${esc(mission.name)}</span></div>
        <div class="data-row"><span>Target:</span> <span class="data-val ${mission.landingSite ? 'val-nominal' : 'val-muted'}">${esc(targetText)}</span></div>
        <div class="data-row"><span>Landing UTC:</span> <span class="data-val">${esc(landingDateText)}</span></div>
        <div class="data-row"><span>Transit:</span> <span class="data-val">${esc(transitText)}</span></div>
        <div class="data-row"><span>Trajectory:</span> <span class="data-val ${hasTraj ? 'val-accent' : 'val-muted'}">${esc(trajText)}</span></div>
        <div class="data-row"><span>Surface:</span> <span class="data-val">${mission.points.length + mission.measurements.length} (${mission.points.length} pt · ${mission.measurements.length} rte)</span></div>
      `;
    }
  }

  static escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  updateCompass(camera, sunDir) {
    if (!camera || !this.compassNeedleEl) return;

    camera.getWorldDirection(this._camFwd);
    this._camRight.crossVectors(this._camFwd, camera.up).normalize();
    this._camUp.crossVectors(this._camRight, this._camFwd).normalize();

    // Проєктуємо вісь +Y (Північ Місяця) на площину екрана камери
    const worldNorth = this._northTangent.set(0, 1, 0);
    const nx = worldNorth.dot(this._camRight);
    const ny = worldNorth.dot(this._camUp);
    if (Math.hypot(nx, ny) > 1e-4) {
      const angleRad = Math.atan2(nx, ny);
      const angleDeg = THREE.MathUtils.radToDeg(angleRad);
      this.compassNeedleEl.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
    }

    if (sunDir && this.compassSunDotEl) {
      const sx = sunDir.dot(this._camRight);
      const sy = sunDir.dot(this._camUp);
      const len = Math.hypot(sx, sy) || 1;
      const r = 17;
      const px = (sx / len) * r;
      const py = -(sy / len) * r;
      this.compassSunDotEl.style.transform = `translate(calc(-50% + ${px.toFixed(1)}px), calc(-50% + ${py.toFixed(1)}px))`;
    }
  }

  _calculateTileResolutionMetersPerPixel(estimatedLod) {
    const zoomLevel = Number.parseInt(String(estimatedLod), 10);
    const z = Number.isFinite(zoomLevel) ? zoomLevel : LOD_CONFIG.MIN_ZOOM;

    const currentLayerId = this.layerSelector ? this.layerSelector.value : LOD_CONFIG.DEFAULT_LAYER;
    const layer = MAP_LAYERS[currentLayerId];

    let isWebMercator = Boolean(layer && layer.isWebMercatorQuad);
    if (layer && Array.isArray(layer.overlays)) {
      const baseMax = layer.baseMaxZoom ?? layer.maxZoom ?? 8;
      if (z > baseMax) {
        const activeOverlay = layer.overlays.find(
          (ov) => z >= (ov.minZoom ?? baseMax + 1) && z <= (ov.maxZoom ?? layer.maxZoom)
        );
        if (activeOverlay) {
          isWebMercator = Boolean(activeOverlay.isWebMercatorQuad);
        }
      }
    }

    const cols = isWebMercator ? Math.pow(2, z) : Math.pow(2, z + 1);
    const circumferenceMeters = 2 * Math.PI * MOON_CONFIG.RADIUS_METERS;
    const metersPerPixel = circumferenceMeters / (cols * LOD_CONFIG.TILE_SIZE_PX);

    if (metersPerPixel >= 100) {
      return `${Math.round(metersPerPixel)} m/px`;
    }
    if (metersPerPixel >= 10) {
      return `${metersPerPixel.toFixed(1)} m/px`;
    }
    return `${metersPerPixel.toFixed(2)} m/px`;
  }

  updateCameraZoom({ zoomFactor, altitudeKm, kmPerPixel, estimatedLod }) {
    const formattedZoom = zoomFactor >= 10 ? `${zoomFactor.toFixed(1)}×` : `${zoomFactor.toFixed(2)}×`;
    const formattedAlt =
      altitudeKm < 1
        ? `${Math.max(1, Math.round(altitudeKm * 1000))} m`
        : altitudeKm >= 100
          ? `${Math.round(altitudeKm)} km`
          : `${altitudeKm.toFixed(1)} km`;
    const resolutionText = this._calculateTileResolutionMetersPerPixel(estimatedLod);

    if (this.cameraStatus) {
      this.cameraStatus.innerHTML = `
        <div class="data-row"><span>Zoom:</span> <span class="data-val val-warn">${formattedZoom}</span></div>
        <div class="data-row"><span>Orbit Altitude:</span> <span class="data-val">${formattedAlt}</span></div>
        <div class="data-row"><span>Tile Level (LOD):</span> <span class="data-val">Z${estimatedLod}</span></div>
        <div class="data-row"><span>Resolution:</span> <span class="data-val val-accent">${resolutionText}</span></div>
      `;
    }

    if (this.btsRes) {
      this.btsRes.textContent = resolutionText;
    }
    if (this.btsAlt) {
      this.btsAlt.textContent = formattedAlt;
    }
    if (this.infoViewportLodEl) {
      this.infoViewportLodEl.textContent = `Z${estimatedLod}`;
    }
    if (this.infoViewportAltEl) {
      this.infoViewportAltEl.textContent = formattedAlt;
    }
    if (this.infoViewportResEl) {
      this.infoViewportResEl.textContent = resolutionText;
    }

    if (kmPerPixel && this.scaleLabel && this.scaleLine) {
      this.updateScaleBar(kmPerPixel);
    }
  }

  updateScaleBar(kmPerPixel) {
    const targetWidthPx = 120;
    const rawKm = kmPerPixel * targetWidthPx;

    const magnitude = Math.pow(10, Math.floor(Math.log10(rawKm)));
    const residual = rawKm / magnitude;

    let niceMultiplier = 1;
    if (residual >= 5) {
      niceMultiplier = 5;
    } else if (residual >= 2) {
      niceMultiplier = 2;
    }

    const niceKm = niceMultiplier * magnitude;
    const actualWidthPx = Math.round(niceKm / kmPerPixel);

    this.scaleLine.style.width = `${actualWidthPx}px`;

    if (niceKm >= 1) {
      this.scaleLabel.textContent = `${niceKm >= 10 ? Math.round(niceKm) : niceKm.toFixed(1)} km`;
    } else {
      this.scaleLabel.textContent = `${Math.round(niceKm * 1000)} m`;
    }
  }

  updateInfoPanelMission(mission, trajInfo = null) {
    if (this.infoMissionNameEl) {
      this.infoMissionNameEl.textContent = mission?.name || 'No active mission';
    }
    const site = mission?.landingSite;
    if (this.infoSiteNameEl) {
      this.infoSiteNameEl.textContent = site?.name || '—';
    }
    if (this.infoSiteCoordsEl) {
      this.infoSiteCoordsEl.textContent =
        site && Number.isFinite(Number(site.lat)) && Number.isFinite(Number(site.lon))
          ? formatCoords(Number(site.lat), Number(site.lon))
          : '—';
    }
    if (this.infoMissionWindowEl) {
      this.infoMissionWindowEl.textContent = mission?.flight?.landingDateIso
        ? formatUtcCompact(mission.flight.landingDateIso)
        : '—';
    }

    const meta = trajInfo?.meta || mission?.trajectory?.meta || null;
    const genReq = mission?.modules?.generation?.request || null;
    const genAdv = mission?.modules?.generation?.advanced || null;

    const spaceportName =
      meta?.spaceportName || trajInfo?.spaceport?.name || genAdv?.spaceport || genReq?.spaceport || null;
    if (this.infoTrajSpaceportEl) {
      this.infoTrajSpaceportEl.textContent = spaceportName || '—';
      this.infoTrajSpaceportEl.title = spaceportName || '';
    }

    const rocket = meta?.rocket || genAdv?.rocket || genReq?.rocket || null;
    const spacecraft = genAdv?.spacecraft || genReq?.spacecraft || null;
    const vehicleText =
      rocket && spacecraft && rocket !== spacecraft
        ? `${rocket} / ${spacecraft}`
        : rocket || spacecraft || '—';
    if (this.infoTrajVehicleEl) {
      this.infoTrajVehicleEl.textContent = vehicleText;
      this.infoTrajVehicleEl.title = vehicleText;
    }

    const rawTransfer = genAdv?.trajectory || genReq?.trajectory || (meta ? 'direct' : null);
    const transferText =
      rawTransfer === 'hohmann'
        ? 'Hohmann Transfer'
        : rawTransfer === 'direct'
          ? 'Direct Transfer'
          : rawTransfer || '—';
    if (this.infoTrajTransferEl) {
      this.infoTrajTransferEl.textContent = transferText;
    }

    const launchIso = meta?.launchUtc || mission?.flight?.launchDateIso || null;
    const landingIso = meta?.touchdownUtc || mission?.flight?.landingDateIso || null;
    if (this.infoTrajLaunchEl) {
      this.infoTrajLaunchEl.textContent = launchIso ? formatUtcCompact(launchIso) : '—';
    }
    if (this.infoTrajLandingEl) {
      this.infoTrajLandingEl.textContent = landingIso ? formatUtcCompact(landingIso) : '—';
    }

    const transitSec = mission?.flight?.transitDurationSec ?? meta?.durationSec ?? null;
    if (this.infoTrajDurationEl) {
      this.infoTrajDurationEl.textContent = Number.isFinite(Number(transitSec))
        ? formatTransitDuration(Number(transitSec))
        : '—';
    }

    if (this.infoTrajDeltaVEl) {
      this.infoTrajDeltaVEl.textContent = Number.isFinite(Number(meta?.totalDeltaVKmS))
        ? `${Number(meta.totalDeltaVKmS).toFixed(2)} km/s`
        : '—';
    }

    if (this.infoTrajPhaseEl && !this.infoTrajPhaseEl.classList.contains('is-active')) {
      this.infoTrajPhaseEl.textContent = meta ? 'READY' : 'STANDBY';
    }
  }

  updateInfoPanelTrajectoryState(phys = null, trajInfo = null) {
    const hasTraj = Boolean(trajInfo?.meta);
    let phaseLabel = hasTraj ? 'READY' : 'STANDBY';
    let isLivePhase = false;

    if (phys && Number.isFinite(phys.t_s) && hasTraj) {
      const segments = Array.isArray(trajInfo.segments) ? trajInfo.segments : [];
      const activeSeg =
        segments.find((seg) => phys.t_s >= seg.tStart && phys.t_s <= seg.tEnd) ||
        (segments.length > 0 && phys.t_s > segments[segments.length - 1].tEnd
          ? segments[segments.length - 1]
          : segments[0]) ||
        null;
      if (activeSeg?.phase) {
        phaseLabel = TRAJECTORY_CONFIG.PHASES[activeSeg.phase]?.label || activeSeg.phase;
        isLivePhase = true;
      }
    }

    if (this.infoTrajPhaseEl) {
      this.infoTrajPhaseEl.textContent = phaseLabel;
      this.infoTrajPhaseEl.classList.toggle('is-active', isLivePhase);
    }

    if (this.infoTrajElapsedEl) {
      this.infoTrajElapsedEl.textContent =
        phys && Number.isFinite(phys.t_s)
          ? `T+${formatTransitDuration(Math.max(0, Math.round(phys.t_s)))}`
          : '—';
    }

    if (this.infoTrajDistanceEl && phys && Number.isFinite(phys.moonOrbitRadiusKm)) {
      this.infoTrajDistanceEl.textContent = `${Math.round(phys.moonOrbitRadiusKm).toLocaleString('en-US')} km`;
    } else if (this.infoTrajDistanceEl && !hasTraj && !phys) {
      this.infoTrajDistanceEl.textContent = '—';
    }
  }

  updateSolarInfo(data, date = null) {
    const sLonDir = data.subSolarLon >= 0 ? 'E' : 'W';
    const sLatDir = data.subSolarLat >= 0 ? 'N' : 'S';
    const eLonDir = data.subEarthLon >= 0 ? 'E' : 'W';
    const eLatDir = data.subEarthLat >= 0 ? 'N' : 'S';
    const subSolarText = `${Math.abs(data.subSolarLat).toFixed(2)}°${sLatDir}, ${Math.abs(data.subSolarLon).toFixed(2)}°${sLonDir}`;
    const subEarthText = `${Math.abs(data.subEarthLat).toFixed(2)}°${eLatDir}, ${Math.abs(data.subEarthLon).toFixed(2)}°${eLonDir}`;

    if (this.solarStatus) {
      this.solarStatus.innerHTML = `
        <div class="data-row"><span>Source:</span> <span class="data-val">${data.source}</span></div>
        <div class="data-row"><span>Subsolar Point:</span> <span class="data-val">${subSolarText}</span></div>
        <div class="data-row"><span>Sub-Earth Point:</span> <span class="data-val val-accent">${subEarthText}</span></div>
      `;
    }

    if (this.infoSunSourceEl) {
      this.infoSunSourceEl.textContent = data.source || 'JPL Horizons';
    }
    if (this.infoSunLatLonEl) {
      this.infoSunLatLonEl.textContent = subSolarText;
    }
    if (this.infoEarthLatLonEl) {
      this.infoEarthLatLonEl.textContent = subEarthText;
    }
    if (this.infoEphemUtcEl && date instanceof Date && !Number.isNaN(date.getTime())) {
      this.infoEphemUtcEl.textContent = formatUtcCompact(date.toISOString());
    }
    if (this.infoEarthStatusEl) {
      const earthVisible = Math.abs(data.subEarthLon) <= 90;
      this.infoEarthStatusEl.textContent = earthVisible ? 'Near-side direct LOS' : 'Libration limb';
    }
    if (this.infoTrajDistanceEl && Number.isFinite(Number(data.earthDistanceKm))) {
      this.infoTrajDistanceEl.textContent = `${Math.round(Number(data.earthDistanceKm)).toLocaleString('en-US')} km`;
    }

    if (this.btsStatusIcon) {
      this.btsStatusIcon.title = `Ephemeris source: ${data.source}`;
    }
  }

  updateCursorTelemetry(data) {
    if (!data) {
      if (this.telemetryContent) {
        this.telemetryContent.innerHTML = 'Hover cursor over the lunar surface';
      }
      if (this.btsLat) this.btsLat.textContent = '—';
      if (this.btsLon) this.btsLon.textContent = '—';
      if (this.btsIllum) this.btsIllum.textContent = '—';
      return;
    }

    const latDir = data.lat >= 0 ? 'N' : 'S';
    const lonDir = data.lon >= 0 ? 'E' : 'W';
    const statusText = data.isDaylight ? 'Day (Illuminated)' : 'Night (Beyond Terminator)';
    const visibilityText = data.isVisibleFromEarth ? 'Visible from Earth' : 'Far Side (Hidden)';

    if (this.btsLat) {
      this.btsLat.textContent = `${Math.abs(data.lat).toFixed(4)}°${latDir}`;
    }
    if (this.btsLon) {
      this.btsLon.textContent = `${Math.abs(data.lon).toFixed(4)}°${lonDir}`;
    }
    if (this.btsIllum) {
      this.btsIllum.textContent = `${data.illuminationPercent.toFixed(0)}% (${data.solarElevationDeg >= 0 ? '+' : ''}${data.solarElevationDeg.toFixed(1)}°)`;
    }

    if (this.telemetryContent) {
      this.telemetryContent.innerHTML = `
        <div class="data-row"><span>Latitude:</span> <span class="data-val">${Math.abs(data.lat).toFixed(4)}° ${latDir}</span></div>
        <div class="data-row"><span>Longitude:</span> <span class="data-val">${Math.abs(data.lon).toFixed(4)}° ${lonDir}</span></div>
        <div class="data-row"><span>Visibility:</span> <span class="data-val ${data.isVisibleFromEarth ? 'val-accent' : 'val-muted'}">${visibilityText}</span></div>
        <div class="data-row"><span>Lighting:</span> <span class="data-val">${statusText}</span></div>
        <div class="data-row"><span>Solar Elevation:</span> <span class="data-val">${data.solarElevationDeg.toFixed(2)}°</span></div>
        <div class="data-row"><span>Illumination:</span> <span class="data-val">${data.illuminationPercent.toFixed(1)}%</span></div>
        <div class="data-row"><span>Irradiance:</span> <span class="data-val">${data.irradianceWm2.toFixed(1)} W/m²</span></div>
      `;
    }
  }
}
