import * as THREE from 'three';
import { SceneManager } from './core/sceneManager.js';
import { MoonBuilder } from './core/moonBuilder.js';
import { LightingSystem } from './core/lightingSystem.js';
import { CelestialEnvironment } from './core/celestialEnvironment.js';
import { VisualOverlayManager } from './core/visualOverlayManager.js';
import { HorizonsClient } from './astronomy/horizonsClient.js';
import { SolarMath } from './astronomy/solarMath.js';
import { RaycastController } from './interaction/raycastController.js';
import { UIController } from './interaction/uiController.js';
import { SurfaceContextMenu } from './interaction/surfaceContextMenu.js';
import { CelestialTooltip } from './interaction/celestialTooltip.js';
import { RulerTool } from './interaction/rulerTool.js';
import { MoonCoordPicker } from './interaction/moonCoordPicker.js';
import { LandingSitesMenu } from './interaction/landingSitesMenu.js';
import { MissionPanel } from './interaction/missionPanel.js';
import { TimelineController } from './interaction/timelineController.js';
import { AIReportPanel } from './interaction/aiReportPanel.js';
import { SpaceportsPanel, formatLaunchLimits } from './interaction/spaceportsPanel.js';
import { formatCoords } from './data/missionModel.js';
import { EarthSpaceportViewer } from './scene/earthSpaceportViewer.js';
import { SurfaceViewport } from './scene/surfaceViewport.js';
import { DashboardModal } from './datatable/dashboardModal.js';
import { getTrajectoryJobResult as fetchTrajectoryJobResult } from './api/index.js';
import { loadTrajectoryDoc } from './data/trajectoryStorage.js';
import { BootLoader, WorkspaceShell } from './shell/index.js';
import { MAP_LAYERS, TRAJECTORY_CONFIG, VIEW_MODES } from './config/constants.js';

async function bootstrap() {
  const statusEl = document.getElementById('solar-status');
  const bootLoader = new BootLoader({ minDisplayMs: 1400 });

  try {
    const container = document.getElementById('canvas-container');
    const sceneManager = new SceneManager(container);
    const lightingSystem = new LightingSystem(sceneManager.scene);
    const celestialEnv = new CelestialEnvironment(sceneManager.scene);
    celestialEnv.setTrajectoryPlaying(false);
    const uiController = new UIController();
    const workspaceShell = new WorkspaceShell({ uiController });
    workspaceShell.startHealthPolling();

    bootLoader.setProgress(18, 'LOADING LUNAR GEOMETRY & STARFIELD...');
    const fontsReady =
      document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();

    const [moonGroup] = await Promise.all([
      MoonBuilder.build(),
      celestialEnv.init(),
      fontsReady,
    ]);
    sceneManager.scene.add(moonGroup);
    celestialEnv.setMoonGroup(moonGroup);
    bootLoader.setProgress(42, 'INITIALIZING TELEMETRY & MISSION HUD...');

    const { baseMesh, uniforms, lodManager } = moonGroup.userData || {};
    const overlayManager = new VisualOverlayManager(uniforms, lightingSystem, moonGroup);

    let latestHoverData = null;
    let latestEphemData = null;
    let latestTimelineEphemData = null;
    let latestPhysicalState = null;
    let currentSimulationDate = new Date();
    const currentSunDir = new THREE.Vector3(1, 0, 0);
    const currentEarthDir = new THREE.Vector3(1, 0, 0);
    const tmpEarthPos = new THREE.Vector3();
    const tmpMoonPos = new THREE.Vector3();
    let lastTrajectoryHudSyncMs = 0;

    let timelineController = null;
    let savedLunarTimelineState = null;
    let trajectoryPlaybackActive = true;
    let trajectorySpeedLabel = '3h/s';
    let trajectorySpanMs = null;

    function isTrajectoryTimelineActive() {
      return celestialEnv.viewMode === VIEW_MODES.CISLUNAR && Boolean(celestialEnv.getTrajectoryInfo());
    }

    function setTrajectoryTimeFromDate(date) {
      const info = celestialEnv.getTrajectoryInfo();
      if (!info || !(date instanceof Date)) return;
      const startMs = info.meta.launchTimestampMs ?? currentSimulationDate.getTime();
      const t_s = (date.getTime() - startMs) / 1000;
      celestialEnv.setTrajectoryTime(t_s);
    }

    function syncTimelineWithMode(mode, { resetToStart = false } = {}) {
      if (!timelineController) return;
      const info = celestialEnv.getTrajectoryInfo();
      if (mode === VIEW_MODES.CISLUNAR && info) {
        if (!savedLunarTimelineState) {
          savedLunarTimelineState = {
            date: new Date(timelineController.currentDate.getTime()),
            spanMs: timelineController.spanMs,
            speedIndex: timelineController.speedIndex,
            isPlaying: timelineController.isPlaying,
          };
        }
        const startMs = info.meta.launchTimestampMs ?? currentSimulationDate.getTime();
        const durationMs = Math.max(0, (info.meta.durationSec ?? 0) * 1000);
        const endMs = startMs + durationMs;
        const phases = (info.segments || []).map((seg) => ({
          startMs: startMs + seg.tStart * 1000,
          endMs: startMs + seg.tEnd * 1000,
          phase: seg.phase,
          isCompressed: Boolean(seg.isCompressed),
          colorCss: TRAJECTORY_CONFIG.PHASES[seg.phase]?.css || '#34d399',
        }));
        const events = (info.events || [])
          .filter((ev) => ev.isMajor)
          .map((ev) => ({
            name: ev.name,
            ms: startMs + ev.t_s * 1000,
            colorCss: TRAJECTORY_CONFIG.PHASES[ev.phase]?.css || '#38bdf8',
          }));

        timelineController.setTrajectoryWindow({ startMs, endMs, phases, events });
        const targetSpanMs =
          trajectorySpanMs ??
          Math.max(
            4 * 3600 * 1000,
            Math.min(timelineController.maxSpanMs, durationMs > 0 ? durationMs * 1.25 : 3 * 86400 * 1000)
          );
        timelineController.setSpanMs(targetSpanMs);
        timelineController.setSpeedByLabel(trajectorySpeedLabel);

        const tSec = resetToStart ? (info.meta.tStart ?? 0) : (info.currentTimeSec ?? 0);
        timelineController.setDate(new Date(startMs + tSec * 1000), false);
        if (trajectoryPlaybackActive) {
          timelineController.play();
        } else {
          timelineController.pause();
        }
        uiController.setTrajectoryPlayingUI(timelineController.isPlaying);
      } else {
        if (savedLunarTimelineState) {
          trajectoryPlaybackActive = timelineController.isPlaying;
          trajectorySpeedLabel = timelineController.getSpeedLabel();
          trajectorySpanMs = timelineController.spanMs;
          timelineController.pause();
          timelineController.setTrajectoryWindow(null);
          timelineController.setSpanMs(savedLunarTimelineState.spanMs);
          timelineController.setSpeedIndex(savedLunarTimelineState.speedIndex);
          timelineController.setDate(savedLunarTimelineState.date, false);
          if (savedLunarTimelineState.isPlaying) {
            timelineController.play();
          }
          savedLunarTimelineState = null;
        } else {
          timelineController.setTrajectoryWindow(null);
        }
      }
    }

    celestialEnv.onTrajectoryLoaded((info, meta = {}) => {
      uiController.updateTrajectoryInfo(info);
      sceneManager.setCislunarDistance(celestialEnv.getActiveCislunarDistance());
      sceneManager.setCislunarFigure(celestialEnv.getCislunarFigure(), {
        animate:
          celestialEnv.viewMode === VIEW_MODES.CISLUNAR && sceneManager.getCislunarFocus() === 'SYSTEM',
      });
      if (celestialEnv.viewMode === VIEW_MODES.CISLUNAR && !meta?.preservePlayback) {
        if (info) {
          trajectorySpanMs = null;
          syncTimelineWithMode(VIEW_MODES.CISLUNAR, { resetToStart: true });
        } else {
          syncTimelineWithMode(VIEW_MODES.CISLUNAR);
        }
      }
    });
    celestialEnv.onTrajectoryTelemetryTick((sample) => {
      uiController.updateTrajectoryTelemetry(sample);
    });

    uiController.onTrajectoryToggle((visible) => {
      celestialEnv.setTrajectoryVisible(visible);
    });
    uiController.onTrajectoryPlayPause((playing) => {
      trajectoryPlaybackActive = playing;
      if (isTrajectoryTimelineActive() && timelineController) {
        if (playing) timelineController.play();
        else timelineController.pause();
      } else {
        celestialEnv.setTrajectoryPlaying(playing);
      }
    });
    uiController.onTrajectoryScrub((progress) => {
      const info = celestialEnv.getTrajectoryInfo();
      if (!info) return;
      const tStart = info.meta.tStart ?? 0;
      const duration = info.meta.durationSec ?? 0;
      if (isTrajectoryTimelineActive() && timelineController) {
        const startMs = info.meta.launchTimestampMs ?? currentSimulationDate.getTime();
        timelineController.setDate(new Date(startMs + (tStart + duration * progress) * 1000), false);
      } else {
        celestialEnv.setTrajectoryTime(tStart + duration * progress);
      }
    });
    uiController.onTrajectoryFileLoad((jsonDoc) => {
      celestialEnv.setTrajectoryDocument(jsonDoc);
    });

    uiController.setSimpleTrajectoryUI(celestialEnv.isTrajectorySimpleMode());
    uiController.onSimpleTrajectoryToggle((simple) => {
      const prevFocus = sceneManager.getCislunarFocus();
      celestialEnv.setTrajectorySimpleMode(simple);
      sceneManager.setCislunarDistance(celestialEnv.getActiveCislunarDistance());
      if (!simple && sceneManager.viewMode !== VIEW_MODES.CISLUNAR) {
        setViewMode(VIEW_MODES.CISLUNAR, { focus: 'SYSTEM' });
      } else if (celestialEnv.viewMode === VIEW_MODES.CISLUNAR) {
        if (!celestialEnv.getTrajectoryInfo() || prevFocus !== 'SYSTEM') {
          sceneManager.setCislunarFocus('SYSTEM', { animate: true });
        }
      }
    });

    let lastGlobeViewMode = VIEW_MODES.LUNAR;
    let currentAppMode = VIEW_MODES.LUNAR;
    let activeSurfacePointKey = 'landing';

    function buildSurfaceQuickPoints() {
      const active = missionPanel?.getActiveMission?.();
      if (!active) return [];
      const points = [];
      if (
        active.landingSite &&
        Number.isFinite(Number(active.landingSite.lat)) &&
        Number.isFinite(Number(active.landingSite.lon))
      ) {
        points.push({
          key: 'landing',
          kind: 'landing',
          badge: 'LND',
          name: active.landingSite.name || 'Landing Site',
          lat: Number(active.landingSite.lat),
          lon: Number(active.landingSite.lon),
          title: `${active.landingSite.name || 'Landing Site'} (${Number(active.landingSite.lat).toFixed(2)}°, ${Number(active.landingSite.lon).toFixed(2)}°)`,
          active: activeSurfacePointKey === 'landing',
        });
      }
      if (Array.isArray(active.points)) {
        active.points.forEach((pt, idx) => {
          if (!Number.isFinite(Number(pt?.lat)) || !Number.isFinite(Number(pt?.lon))) return;
          const key = pt.id ? `pt:${pt.id}` : `pt:${idx}`;
          points.push({
            key,
            kind: pt.kind === 'custom' ? 'custom' : 'waypoint',
            badge: `W${idx + 1}`,
            name: pt.name || `Point ${idx + 1}`,
            lat: Number(pt.lat),
            lon: Number(pt.lon),
            title: `${pt.name || `Point ${idx + 1}`} (${Number(pt.lat).toFixed(2)}°, ${Number(pt.lon).toFixed(2)}°)`,
            active: activeSurfacePointKey === key,
          });
        });
      }
      return points;
    }

    function openSurfaceMode(targetData = null) {
      earthSpaceportViewer?.deactivate();
      const active = missionPanel?.getActiveMission?.();
      const resolved = targetData || (() => {
        const target = resolveDefaultSurfaceTarget();
        const targetDate =
          active?.flight?.landingDateIso && Number.isFinite(Date.parse(active.flight.landingDateIso))
            ? new Date(active.flight.landingDateIso)
            : currentSimulationDate;
        return {
          missionId: active?.id,
          missionName: active?.name,
          pointName: target.label,
          lat: target.lat,
          lon: target.lon,
          date: new Date(targetDate.getTime()),
          isoDate: targetDate.toISOString(),
        };
      })();

      currentAppMode = VIEW_MODES.SURFACE;
      activeSurfacePointKey = targetData?.pointKey || 'landing';
      timelineController?.pause();
      uiController.setViewModeUI(VIEW_MODES.SURFACE);
      workspaceShell.setViewMode(VIEW_MODES.SURFACE);
      if (active && typeof missionPanel?.setDetailTab === 'function') {
        missionPanel.setDetailTab('surface');
      }
      uiController.updateInfoPanelMission(active, celestialEnv.getTrajectoryInfo());
      surfaceViewport.setMissionMeta({
        missionName: resolved.missionName || active?.name || '',
        pointName: resolved.pointName || '',
      });
      void surfaceViewport.activate(resolved);
    }

    function setViewMode(mode, options = {}) {
      if (mode === VIEW_MODES.SURFACE || mode === 'SURFACE_VIEW') {
        openSurfaceMode(options.target || null);
        return;
      }

      const wasSurfaceOpen = currentAppMode === VIEW_MODES.SURFACE;
      const prevMode = wasSurfaceOpen ? VIEW_MODES.SURFACE : sceneManager.viewMode;
      const normalized =
        mode === VIEW_MODES.CISLUNAR || mode === 'CISLUNAR_VIEW'
          ? VIEW_MODES.CISLUNAR
          : VIEW_MODES.LUNAR;
      lastGlobeViewMode = normalized;
      currentAppMode = normalized;
      if (wasSurfaceOpen) {
        surfaceViewport.deactivate();
        missionPanel?.refreshViewState?.();
      }

      if (prevMode !== normalized && !options.silentTransition) {
        const activeMission = missionPanel?.getActiveMission();
        const missionLabel = activeMission?.name ? `Mission: ${activeMission.name}` : null;
        const fromLabel =
          prevMode === VIEW_MODES.CISLUNAR
            ? 'TRAJECTORY'
            : prevMode === VIEW_MODES.SURFACE
              ? 'SURFACE'
              : '3D MOON';
        if (normalized === VIEW_MODES.CISLUNAR) {
          uiController.showModeTransition({
            fromLabel,
            toLabel: 'TRAJECTORY',
            title: 'LOADING CISLUNAR TRAJECTORY VIEW',
            subtitle: missionLabel || 'Aligning Earth–Moon orbital transfer frame...',
            durationMs: 1000,
          });
        } else {
          uiController.showModeTransition({
            fromLabel,
            toLabel: '3D MOON',
            title: 'LOADING 3D LUNAR GLOBE',
            subtitle: missionLabel || 'Focusing high-resolution lunar terrain & illumination...',
            durationMs: 900,
          });
        }
      }
      celestialEnv.setViewMode(normalized);
      if (lodManager) {
        lodManager.setViewMode(normalized);
      }
      syncTimelineWithMode(normalized);
      if (normalized === VIEW_MODES.LUNAR && latestTimelineEphemData) {
        applyEphemerisToScene(latestTimelineEphemData, currentSimulationDate);
      }
      if (normalized === VIEW_MODES.LUNAR) {
        uiController.updateInfoPanelTrajectoryState(null, celestialEnv.getTrajectoryInfo());
      }
      sceneManager.setCislunarDistance(celestialEnv.getActiveCislunarDistance());
      sceneManager.setCislunarFigure(celestialEnv.getCislunarFigure(), { animate: false });
      sceneManager.setViewMode(normalized, options);
      uiController.setViewModeUI(normalized);
      workspaceShell.setViewMode(normalized);
      missionPanel?.refreshViewState();
    }

    sceneManager.onViewModeChange((mode) => {
      if (mode === VIEW_MODES.LUNAR || mode === VIEW_MODES.CISLUNAR) {
        lastGlobeViewMode = mode;
      }
      celestialEnv.setViewMode(mode);
      if (lodManager) {
        lodManager.setViewMode(mode);
      }
      syncTimelineWithMode(mode);
      if (mode === VIEW_MODES.LUNAR && latestTimelineEphemData) {
        applyEphemerisToScene(latestTimelineEphemData, currentSimulationDate);
      }
      uiController.setViewModeUI(mode);
      workspaceShell.setViewMode(mode);
      missionPanel?.refreshViewState();
    });

    uiController.onViewModeChange((mode) => {
      setViewMode(mode);
    });

    uiController.onCislunarFocusChange((focus) => {
      if (sceneManager.viewMode !== VIEW_MODES.CISLUNAR) {
        setViewMode(VIEW_MODES.CISLUNAR, { focus });
      } else {
        sceneManager.setCislunarFocus(focus, { animate: true });
      }
    });

    sceneManager.onCislunarFocusChange((focus) => {
      uiController.setCislunarFocusUI(focus);
    });

    const celestialTooltip = new CelestialTooltip();
    const surfaceViewport = new SurfaceViewport({
      container: document.getElementById('surface-viewport'),
      paramsContainer: document.getElementById('surface-params-slot'),
      timelineContainer: document.getElementById('surface-timeline-mount'),
      onHudStateChange: (hud) => {
        uiController.updateSurfaceHud({
          ...hud,
          points: buildSurfaceQuickPoints(),
        });
      },
      onTelemetryChange: (telemetry) => {
        if (currentAppMode === VIEW_MODES.SURFACE) {
          uiController.updateSurfaceTelemetry(telemetry);
        }
      },
      onTimeChange: (date) => {
        if (currentAppMode === VIEW_MODES.SURFACE && timelineController && date instanceof Date) {
          currentSimulationDate = date;
          timelineController.setDate(date, false);
        }
      },
    });

    uiController.onSurfaceQuickPointClick((key) => {
      const points = buildSurfaceQuickPoints();
      const targetPt = points.find((pt) => pt.key === key);
      if (!targetPt) return;
      activeSurfacePointKey = key;
      uiController.updateSurfaceHud({ points: buildSurfaceQuickPoints() });
      surfaceViewport.selectPoint({
        lat: targetPt.lat,
        lon: targetPt.lon,
        pointName: targetPt.name,
      });
    });

    const dashboardModal = new DashboardModal();
    const fetchedFlightLogCache = new Map();
    dashboardModal.onOpen(() => {
      uiController.setDashboardActiveUI(true);
    });
    dashboardModal.onClose(() => {
      uiController.setDashboardActiveUI(false);
    });
    workspaceShell.registerModals({ dashboardModal });

    let missionPanel = null;
    let aiReportPanel = null;
    let spaceportsPanel = null;
    let earthSpaceportViewer = null;
    let cachedSpaceports = [];

    function resolveDefaultSurfaceTarget() {
      const active = missionPanel?.getActiveMission?.();
      if (
        active?.landingSite &&
        Number.isFinite(Number(active.landingSite.lat)) &&
        Number.isFinite(Number(active.landingSite.lon))
      ) {
        return {
          lat: Number(active.landingSite.lat),
          lon: Number(active.landingSite.lon),
          label: active.landingSite.name || active.name || 'Landing Site',
        };
      }
      if (latestHoverData && Number.isFinite(latestHoverData.lat) && Number.isFinite(latestHoverData.lon)) {
        return {
          lat: latestHoverData.lat,
          lon: latestHoverData.lon,
          label: 'Cursor Point',
        };
      }
      if (sceneManager.viewMode !== VIEW_MODES.CISLUNAR && sceneManager.camera.position.lengthSq() > 1e-6) {
        const camNormal = sceneManager.camera.position.clone().normalize();
        const { lat, lon } = MissionPanel.normalToLatLon(camNormal);
        return {
          lat,
          lon,
          label: 'Sub-Camera Point',
        };
      }
      return { lat: 0, lon: 0, label: 'Lunar Origin' };
    }

    let missionTrajectoryLoadSeq = 0;
    let currentLoadedTrajectoryKey = null;

    async function resolveMissionFlightLog(mission) {
      const gen = mission?.modules?.generation;
      if (!gen) return null;
      if (gen.flightLogDocId) {
        const doc = await loadTrajectoryDoc(gen.flightLogDocId);
        if (doc && typeof doc === 'object') {
          return {
            filename: doc.files?.flight_log || (gen.jobId ? `flight-${gen.jobId}.json` : `flight-${mission.id}.json`),
            payload: doc,
          };
        }
      }
      if (gen.jobId) {
        if (fetchedFlightLogCache.has(gen.jobId)) {
          return fetchedFlightLogCache.get(gen.jobId);
        }
        try {
          const res = await fetchTrajectoryJobResult(gen.jobId, 'log');
          const logDoc = res?.data?.log;
          if (logDoc && typeof logDoc === 'object') {
            const entry = {
              filename: logDoc.files?.flight_log || `flight-${gen.jobId}.json`,
              payload: logDoc,
            };
            fetchedFlightLogCache.set(gen.jobId, entry);
            return entry;
          }
        } catch {
          // Ignore missing/expired backend job logs; Datatable IndexedDB retains previously synced logs
        }
      }
      return null;
    }

    async function openMissionDashboard(focusMission = null) {
      const targetMission = focusMission || missionPanel?.getActiveMission() || null;
      const allMissions = missionPanel?.getAllMissions?.() || [];
      const ordered = [
        ...allMissions.filter((m) => !targetMission || m.id !== targetMission.id),
        ...(targetMission ? [targetMission] : []),
      ];

      dashboardModal.open({
        mission: targetMission,
        metaText: ordered.length > 0 ? `Syncing ${ordered.length} mission(s)...` : 'LWP Mission Analytics',
      });

      const resolved = await Promise.all(ordered.map((m) => resolveMissionFlightLog(m)));
      const flightLogs = resolved.filter(Boolean);
      if (dashboardModal.isOpen) {
        if (flightLogs.length > 0) {
          dashboardModal.ingestFlightLogs(flightLogs);
          dashboardModal.setStatusMeta(
            targetMission?.name || 'Mission Comparison & Logs',
            `${flightLogs.length} flight log(s) synced`
          );
        } else {
          dashboardModal.setStatusMeta(
            targetMission?.name || 'Mission Comparison & Logs',
            targetMission?.modules?.generation?.jobId
              ? `Job ${targetMission.modules.generation.jobId}`
              : 'Drop flight-*.json logs or create a calculated mission'
          );
        }
      }
    }

    async function applyMissionTrajectory(
      mission,
      { jsonDoc = null, syncFromMeta = false, overwriteSiteIfUnset = false, forceReload = false } = {}
    ) {
      const traj = mission?.trajectory;
      if (!mission || !traj || traj.sourceType === 'none') {
        missionTrajectoryLoadSeq += 1;
        currentLoadedTrajectoryKey = null;
        celestialEnv.clearTrajectory();
        return;
      }

      const key =
        traj.sourceType === 'uploaded' && traj.docId
          ? `uploaded:${traj.docId}`
          : traj.sourceType === 'url' && traj.url
            ? `url:${traj.url}`
            : null;
      if (!key) {
        missionTrajectoryLoadSeq += 1;
        currentLoadedTrajectoryKey = null;
        celestialEnv.clearTrajectory();
        uiController.updateInfoPanelMission(missionPanel?.getActiveMission(), null);
        uiController.updateInfoPanelTrajectoryState(null, null);
        return;
      }

      if (!forceReload && !jsonDoc && currentLoadedTrajectoryKey === key && celestialEnv.getTrajectoryInfo()) {
        celestialEnv.setTrajectoryVisible(traj.visible !== false);
        return;
      }

      const seq = ++missionTrajectoryLoadSeq;
      try {
        let info = null;
        if (jsonDoc) {
          info = celestialEnv.setTrajectoryDocument(jsonDoc);
        } else if (traj.sourceType === 'uploaded' && traj.docId) {
          const storedDoc = await loadTrajectoryDoc(traj.docId);
          if (seq !== missionTrajectoryLoadSeq) return;
          if (!storedDoc) {
            currentLoadedTrajectoryKey = null;
            celestialEnv.clearTrajectory();
            return;
          }
          info = celestialEnv.setTrajectoryDocument(storedDoc);
        } else if (traj.sourceType === 'url' && traj.url) {
          info = await celestialEnv.loadTrajectory(traj.url);
          if (seq !== missionTrajectoryLoadSeq) return;
        }

        currentLoadedTrajectoryKey = key;
        celestialEnv.setTrajectoryVisible(traj.visible !== false);
        if (missionPanel && info) {
          missionPanel.hydrateMissionTrajectoryInfo(mission.id, info, {
            syncDates: syncFromMeta,
            overwriteSiteIfUnset,
          });
          uiController.updateInfoPanelMission(missionPanel.getActiveMission(), info);
          aiReportPanel?.onMissionChanged({
            isTabOpen: uiController.getActiveLeftTab() === 'ai' && !uiController.isLeftCollapsed(),
          });
        }
      } catch (err) {
        if (seq !== missionTrajectoryLoadSeq) return;
        console.warn('Mission trajectory load failed:', err?.message || err);
        uiController.setTrajectoryError(err?.message || 'Trajectory not loaded');
      }
    }

    uiController.onTopMissionClick(() => {
      uiController.setLeftCollapsed(false);
      uiController.setLeftTab('missions');
      missionPanel?.openMissionList();
    });

    let moonCoordPicker = null;

    const rulerTool = new RulerTool({
      scene: moonGroup,
      camera: sceneManager.camera,
      domElement: container,
      toggleButton: document.getElementById('ruler-toggle-btn'),
      onSaveToMission: (snapshot) => {
        if (missionPanel && snapshot) {
          missionPanel.saveRulerMeasurement(snapshot);
          missionPanel.openActiveMissionDetail('surface');
          uiController.setLeftCollapsed(false);
          uiController.setLeftTab('missions');
        }
      },
      onStateChange: ({ isActive, canSave }) => {
        uiController.setRulerActiveUI(isActive);
        if (isActive && moonCoordPicker?.isActive) {
          moonCoordPicker.cancel();
        }
        if (missionPanel) {
          missionPanel.setSaveRulerEnabled(canSave);
        }
      },
    });

    moonCoordPicker = new MoonCoordPicker({
      camera: sceneManager.camera,
      moonGroup,
      domElement: container,
      onBeforeStart: () => {
        if (rulerTool.isActive) {
          rulerTool.setActive(false);
        }
        if (sceneManager.viewMode === VIEW_MODES.CISLUNAR && sceneManager.getCislunarFocus() !== 'MOON') {
          sceneManager.setCislunarFocus('MOON', { animate: true });
        }
      },
    });

    missionPanel = new MissionPanel({
      container: document.getElementById('mission-panel-slot'),
      scene: moonGroup,
      camera: sceneManager.camera,
      onFlyTo: (lat, lon, zoom) => {
        sceneManager.flyToCoordinates(lat, lon, zoom);
      },
      onOpenRuler: () => {
        rulerTool.setActive(true);
      },
      getRulerSnapshot: () => rulerTool.getSnapshot(),
      onLoadRulerSnapshot: (measurement) => {
        rulerTool.loadSnapshot(measurement);
        if (measurement?.points?.length > 0) {
          const mid = measurement.points[Math.floor(measurement.points.length / 2)];
          sceneManager.flyToCoordinates(mid.lat, mid.lon, 28);
        }
      },
      onOpenCatalog: () => {
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('sites');
      },
      onActiveMissionChange: (mission, meta = {}) => {
        uiController.updateMissionSummary(mission);
        const isMissionActivation = meta.reason === 'switch' || meta.reason === 'create';
        if (isMissionActivation) {
          applyMissionTrajectory(mission, {
            jsonDoc: meta.generatedDoc || null,
            syncFromMeta: !mission?.trajectory?.meta,
            overwriteSiteIfUnset: meta.generatedDoc ? true : false,
            forceReload: Boolean(meta.generatedDoc),
          });
        }
        if (meta.openTrajectoryView === true) {
          if (sceneManager.viewMode !== VIEW_MODES.CISLUNAR) {
            setViewMode(VIEW_MODES.CISLUNAR, { focus: 'SYSTEM' });
          }
        } else if (
          isMissionActivation &&
          mission?.flight?.landingDateIso &&
          sceneManager.viewMode !== VIEW_MODES.CISLUNAR &&
          timelineController
        ) {
          const targetDate = new Date(mission.flight.landingDateIso);
          if (!Number.isNaN(targetDate.getTime())) {
            timelineController.pause();
            timelineController.setDate(targetDate, true);
          }
        }
        uiController.updateInfoPanelMission(mission, celestialEnv.getTrajectoryInfo());
        aiReportPanel?.onMissionChanged({
          isTabOpen: uiController.getActiveLeftTab() === 'ai' && !uiController.isLeftCollapsed(),
        });
        spaceportsPanel?.syncActiveMission?.();
        earthSpaceportViewer?.setActiveMissionSpaceport?.(
          missionPanel?.getActiveSpaceportId?.() || null
        );
        syncSpaceportsChrome?.();
      },
      onLoadMissionTrajectory: (mission, opts) => applyMissionTrajectory(mission, { ...opts, forceReload: true }),
      onSetTrajectoryVisible: (visible) => {
        celestialEnv.setTrajectoryVisible(visible);
      },
      onOpenCislunarView: () => {
        setViewMode(VIEW_MODES.CISLUNAR);
      },
      onOpenDashboard: (mission) => {
        openMissionDashboard(mission);
      },
      onOpenSurfaceParams: () => {
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('surface-params');
      },
      onFlightLogGenerated: ({ flightLog, filename }) => {
        if (flightLog && dashboardModal.isOpen) {
          dashboardModal.ingestFlightLog(flightLog, { filename });
        }
      },
      onLandToMissionTarget: (mission) => {
        if (!mission?.landingSite) return;
        const date =
          mission.flight?.landingDateIso && Number.isFinite(Date.parse(mission.flight.landingDateIso))
            ? new Date(mission.flight.landingDateIso)
            : currentSimulationDate;
        const targetData = {
          missionId: mission.id,
          missionName: mission.name,
          pointName: mission.landingSite.name,
          lat: mission.landingSite.lat,
          lon: mission.landingSite.lon,
          date: new Date(date.getTime()),
          isoDate: date.toISOString(),
        };
        openSurfaceMode(targetData);
      },
      getCurrentTimelineDate: () => timelineController?.currentDate || currentSimulationDate,
      onJumpTimelineToDate: (date) => {
        if (!timelineController || !(date instanceof Date) || Number.isNaN(date.getTime())) return;
        timelineController.pause();
        timelineController.setDate(date, true);
      },
      getViewMode: () => currentAppMode,
      onPickOnMoon: (pickOpts) => moonCoordPicker.startPicking(pickOpts),
      onCancelPickOnMoon: () => moonCoordPicker.cancel(),
    });

    uiController.updateInfoPanelMission(missionPanel.getActiveMission());
    applyMissionTrajectory(missionPanel.getActiveMission(), { syncFromMeta: true });

    aiReportPanel = new AIReportPanel({
      container: document.getElementById('ai-report-slot'),
      getActiveMission: () => missionPanel?.getActiveMission(),
      getCurrentTimelineDate: () =>
        celestialEnv.viewMode === VIEW_MODES.CISLUNAR && latestPhysicalState?.utcTimestampMs
          ? new Date(latestPhysicalState.utcTimestampMs)
          : currentSimulationDate,
      onFlyTo: (lat, lon, zoom) => {
        sceneManager.flyToCoordinates(lat, lon, zoom);
      },
    });

    const spTopMissionNameEl = document.getElementById('spaceports-top-mission-name');
    const spExitBtn = document.getElementById('spaceports-exit-btn');
    const spTopSearchInput = document.getElementById('spaceports-top-search');
    const spTopSearchClear = document.getElementById('spaceports-top-search-clear');
    const spToolResetViewBtn = document.getElementById('sp-tool-reset-view');
    const spToolFocusActiveBtn = document.getElementById('sp-tool-focus-active');
    const spToolAutoRotateBtn = document.getElementById('sp-tool-auto-rotate');
    const spToolLightingBtn = document.getElementById('sp-tool-lighting');
    const spBarDotEl = document.getElementById('sp-bar-dot');
    const spBarNameEl = document.getElementById('sp-bar-name');
    const spBarBadgeEl = document.getElementById('sp-bar-badge');
    const spBarCountryEl = document.getElementById('sp-bar-country');
    const spBarCoordsEl = document.getElementById('sp-bar-coords');
    const spBarLimitsEl = document.getElementById('sp-bar-limits');
    const spBarRocketsEl = document.getElementById('sp-bar-rockets');
    const spBarSetBtn = document.getElementById('spaceports-bottom-set-btn');
    let hoveredSpaceport = null;
    let currentBottomSpaceport = null;

    function syncSpaceportsChrome() {
      const activeMission = missionPanel?.getActiveMission?.();
      const activeSpId = missionPanel?.getActiveSpaceportId?.() || '';
      const activeSp = activeSpId ? spaceportsPanel?.getSpaceportById?.(activeSpId) : null;

      if (spTopMissionNameEl) {
        const mName = activeMission?.name || 'NO MISSION';
        const spTag = activeSp ? activeSp.id : 'AUTO';
        spTopMissionNameEl.textContent = `${mName} · ${spTag}`;
      }

      if (spTopSearchInput && spaceportsPanel) {
        const q = spaceportsPanel.getSearchQuery();
        if (spTopSearchInput.value !== q) {
          spTopSearchInput.value = q;
        }
        spTopSearchClear?.classList.toggle('visible', Boolean(q));
      }

      if (earthSpaceportViewer) {
        const autoRotate = earthSpaceportViewer.isAutoRotate();
        spToolAutoRotateBtn?.classList.toggle('active', autoRotate);
        spToolAutoRotateBtn?.setAttribute('aria-pressed', autoRotate ? 'true' : 'false');

        const lighting = earthSpaceportViewer.isLightingEnabled();
        spToolLightingBtn?.classList.toggle('active', lighting);
        spToolLightingBtn?.setAttribute('aria-pressed', lighting ? 'true' : 'false');
      }

      const selectedSp = spaceportsPanel?.getSelectedSpaceport?.() || null;
      const displaySp = hoveredSpaceport || selectedSp || activeSp || null;
      currentBottomSpaceport = displaySp;

      if (displaySp) {
        const isHover = Boolean(hoveredSpaceport && hoveredSpaceport.id === displaySp.id);
        const isActive = Boolean(activeSpId && displaySp.id === activeSpId);
        if (spBarNameEl) spBarNameEl.textContent = displaySp.name || displaySp.id;
        if (spBarBadgeEl) {
          spBarBadgeEl.textContent = isHover ? 'HOVER' : isActive ? 'ACTIVE' : 'SELECTED';
          spBarBadgeEl.classList.toggle('is-active', isActive && !isHover);
          spBarBadgeEl.classList.toggle('is-selected', !isActive || isHover);
        }
        if (spBarDotEl) {
          spBarDotEl.classList.toggle('is-hover', isHover);
          spBarDotEl.classList.toggle('is-active', isActive && !isHover);
        }
        if (spBarCountryEl) spBarCountryEl.textContent = displaySp.country || 'International';
        if (spBarCoordsEl) {
          spBarCoordsEl.textContent =
            Number.isFinite(Number(displaySp.lat_deg)) && Number.isFinite(Number(displaySp.lon_deg))
              ? formatCoords(displaySp.lat_deg, displaySp.lon_deg)
              : '—';
        }
        if (spBarLimitsEl) spBarLimitsEl.textContent = formatLaunchLimits(displaySp);
        if (spBarRocketsEl) {
          const count = spaceportsPanel?.getCompatibleRocketsCount?.(displaySp.id) ?? 0;
          spBarRocketsEl.textContent = `${count} COMPATIBLE`;
        }
        if (spBarSetBtn) {
          spBarSetBtn.disabled = !activeMission || isActive;
          spBarSetBtn.textContent = isActive ? 'ACTIVE FOR MISSION' : 'SET FOR MISSION';
        }
      } else {
        if (spBarNameEl) spBarNameEl.textContent = 'Auto (Compare All)';
        if (spBarBadgeEl) {
          spBarBadgeEl.textContent = activeSpId ? 'AUTO' : 'ACTIVE';
          spBarBadgeEl.classList.toggle('is-active', !activeSpId);
          spBarBadgeEl.classList.remove('is-selected');
        }
        if (spBarDotEl) {
          spBarDotEl.classList.remove('is-hover');
          spBarDotEl.classList.toggle('is-active', !activeSpId);
        }
        if (spBarCountryEl) spBarCountryEl.textContent = 'All Countries';
        if (spBarCoordsEl) spBarCoordsEl.textContent = `${cachedSpaceports.length} SITES`;
        if (spBarLimitsEl) spBarLimitsEl.textContent = 'Solver selects optimal launch site';
        if (spBarRocketsEl) {
          const total = spaceportsPanel?.getCompatibleRocketsCount?.(null) ?? 0;
          spBarRocketsEl.textContent = `${total} TOTAL`;
        }
        if (spBarSetBtn) {
          spBarSetBtn.disabled = !activeMission || !activeSpId;
          spBarSetBtn.textContent = !activeSpId ? 'ACTIVE FOR MISSION' : 'SET FOR MISSION';
        }
      }
    }

    function ensureEarthSpaceportViewer() {
      if (earthSpaceportViewer) return earthSpaceportViewer;
      const earthContainer = document.getElementById('spaceports-earth-viewport');
      if (!earthContainer) return null;
      earthSpaceportViewer = new EarthSpaceportViewer({
        container: earthContainer,
        onSelectSpaceport: (spaceportId) => {
          spaceportsPanel?.selectSpaceport(spaceportId, { scrollIntoView: true });
          syncSpaceportsChrome();
        },
        onHoverSpaceport: (sp) => {
          hoveredSpaceport = sp || null;
          syncSpaceportsChrome();
        },
      });
      if (cachedSpaceports.length) {
        earthSpaceportViewer.setSpaceports(cachedSpaceports);
      }
      earthSpaceportViewer.setActiveMissionSpaceport(
        missionPanel?.getActiveSpaceportId?.() || null
      );
      return earthSpaceportViewer;
    }

    spaceportsPanel = new SpaceportsPanel({
      container: document.getElementById('spaceports-panel-slot'),
      getActiveMission: () => missionPanel?.getActiveMission(),
      getActiveSpaceportId: () => missionPanel?.getActiveSpaceportId?.() || null,
      onCatalogLoaded: (spaceports) => {
        cachedSpaceports = Array.isArray(spaceports) ? spaceports : [];
        earthSpaceportViewer?.setSpaceports(cachedSpaceports);
        earthSpaceportViewer?.setActiveMissionSpaceport(
          missionPanel?.getActiveSpaceportId?.() || null
        );
        syncSpaceportsChrome();
      },
      onSelectSpaceport: (sp) => {
        const viewer = ensureEarthSpaceportViewer();
        if (sp?.id) {
          viewer?.selectSpaceport(sp.id, { flyTo: true });
        } else {
          viewer?.selectSpaceport(null, { flyTo: false });
        }
        syncSpaceportsChrome();
      },
      onSearchChange: (query) => {
        if (spTopSearchInput && spTopSearchInput.value !== query) {
          spTopSearchInput.value = query;
        }
        spTopSearchClear?.classList.toggle('visible', Boolean(query));
      },
      onUseForMission: (spaceportId) => {
        const res = missionPanel?.setActiveSpaceport(spaceportId, { recalculate: false });
        syncSpaceportsChrome();
        return res;
      },
      onApplyAndRecalculate: (spaceportId) => {
        const res = missionPanel?.setActiveSpaceport(spaceportId, { recalculate: true });
        if (res?.recalculated) {
          uiController.setLeftTab('missions');
        }
        syncSpaceportsChrome();
        return res;
      },
    });

    spExitBtn?.addEventListener('click', () => {
      uiController.exitSpaceports();
    });

    spTopSearchInput?.addEventListener('input', () => {
      const val = spTopSearchInput.value || '';
      spTopSearchClear?.classList.toggle('visible', Boolean(val));
      spaceportsPanel?.setSearchQuery(val);
    });

    spTopSearchInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const matches = spaceportsPanel?.getFilteredSpaceports?.() || [];
        if (matches.length > 0) {
          spaceportsPanel.selectSpaceport(matches[0].id, { notify: true, scrollIntoView: true });
          syncSpaceportsChrome();
        }
      } else if (e.key === 'Escape') {
        e.stopPropagation();
        if (spTopSearchInput.value) {
          spTopSearchInput.value = '';
          spTopSearchClear?.classList.remove('visible');
          spaceportsPanel?.setSearchQuery('');
        } else {
          spTopSearchInput.blur();
        }
      }
    });

    spTopSearchClear?.addEventListener('click', () => {
      if (!spTopSearchInput) return;
      spTopSearchInput.value = '';
      spTopSearchClear.classList.remove('visible');
      spaceportsPanel?.setSearchQuery('');
      spTopSearchInput.focus();
    });

    spToolResetViewBtn?.addEventListener('click', () => {
      ensureEarthSpaceportViewer()?.resetView();
    });

    spToolFocusActiveBtn?.addEventListener('click', () => {
      const viewer = ensureEarthSpaceportViewer();
      if (!viewer) return;
      const targetId =
        missionPanel?.getActiveSpaceportId?.() ||
        spaceportsPanel?.getSelectedSpaceport?.()?.id ||
        null;
      if (targetId) {
        spaceportsPanel?.selectSpaceport(targetId, { notify: true, scrollIntoView: true });
      } else {
        viewer.resetView();
      }
    });

    spToolAutoRotateBtn?.addEventListener('click', () => {
      const viewer = ensureEarthSpaceportViewer();
      if (!viewer) return;
      viewer.setAutoRotate(!viewer.isAutoRotate());
      syncSpaceportsChrome();
    });

    spToolLightingBtn?.addEventListener('click', () => {
      const viewer = ensureEarthSpaceportViewer();
      if (!viewer) return;
      viewer.setLightingEnabled(!viewer.isLightingEnabled());
      syncSpaceportsChrome();
    });

    spBarSetBtn?.addEventListener('click', () => {
      const targetId = currentBottomSpaceport?.id || '';
      spaceportsPanel?.useSpaceportForMission(targetId);
      syncSpaceportsChrome();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || uiController.getActiveLeftTab() !== 'spaceports') return;
      const activeEl = document.activeElement;
      const tag = activeEl?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || activeEl?.isContentEditable) {
        return;
      }
      if (dashboardModal?.isOpen || document.querySelector('.surface-context-menu.open')) {
        return;
      }
      e.preventDefault();
      uiController.exitSpaceports();
    });

    uiController.onLeftTabChange((tabName, { collapsed }) => {
      if (!collapsed && tabName === 'ai') {
        aiReportPanel?.onTabActivated();
      }
      if (tabName === 'spaceports') {
        if (currentAppMode === VIEW_MODES.SURFACE) {
          setViewMode(VIEW_MODES.LUNAR, { silentTransition: true });
        }
        const viewer = ensureEarthSpaceportViewer();
        viewer?.activate();
        spaceportsPanel?.onTabActivated();
        syncSpaceportsChrome();
      } else {
        hoveredSpaceport = null;
        earthSpaceportViewer?.deactivate();
      }
    });

    const landingSitesMenu = new LandingSitesMenu({
      scene: moonGroup,
      camera: sceneManager.camera,
      mountContainer: document.getElementById('sites-drawer-slot'),
      onFlyToSite: (site) => {
        const targetZoom = site.status === 'planned' ? 45 : 70;
        sceneManager.flyToCoordinates(site.lat, site.lon, targetZoom);
      },
      onSetMissionTarget: (site) => {
        const active = missionPanel.getActiveMission();
        if (active && !active.flight?.landingDateIso && site.date && Number.isFinite(Date.parse(site.date))) {
          missionPanel.updateActiveFlightDates({
            landingDateIso: new Date(Date.parse(site.date)).toISOString(),
            dateSource: 'manual',
          });
        }
        missionPanel.setActiveLandingSite({
          name: site.name,
          lat: site.lat,
          lon: site.lon,
          note: site.region || site.description || '',
        });
        missionPanel.openActiveMissionDetail('flight');
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('missions');
      },
      onAddToMission: (site) => {
        missionPanel.addPointToActiveMission({
          name: site.name,
          lat: site.lat,
          lon: site.lon,
          note: site.region || site.description || '',
        });
        missionPanel.openActiveMissionDetail('surface');
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('missions');
      },
      onRequestOpenTab: () => {
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('sites');
      },
      onPickOnMoon: (pickOpts) => moonCoordPicker.startPicking(pickOpts),
      onCancelPickOnMoon: () => moonCoordPicker.cancel(),
    });

    uiController.setSearchProvider(() => {
      const mission = missionPanel.getActiveMission();
      const targetItem = mission?.landingSite
        ? [
            {
              name: `[Target] ${mission.landingSite.name}`,
              lat: mission.landingSite.lat,
              lon: mission.landingSite.lon,
              region: mission.landingSite.note || mission.name,
            },
          ]
        : [];
      const missionPts = (mission?.points || []).map((p) => ({
        name: `[Mission] ${p.name}`,
        lat: p.lat,
        lon: p.lon,
        region: p.note,
      }));
      return [...targetItem, ...missionPts, ...landingSitesMenu.getAllSites()];
    });

    uiController.onFlyToSearch((lat, lon, zoom) => {
      if (currentAppMode === VIEW_MODES.SURFACE) {
        const active = missionPanel?.getActiveMission?.();
        openSurfaceMode({
          missionId: active?.id,
          missionName: active?.name,
          pointName: 'Search Target',
          lat,
          lon,
          date: new Date(currentSimulationDate.getTime()),
          isoDate: currentSimulationDate.toISOString(),
        });
        return;
      }
      sceneManager.flyToCoordinates(lat, lon, zoom);
    });

    uiController.onHomeClick(() => {
      sceneManager.resetView();
    });

    uiController.onDashboardClick(() => {
      openMissionDashboard();
    });

    const raycastController = new RaycastController(
      sceneManager.scene,
      sceneManager.camera,
      baseMesh,
      lightingSystem,
      (hoverData) => {
        latestHoverData = hoverData;
        uiController.updateCursorTelemetry(hoverData);
      }
    );

    if (typeof raycastController.setCelestialTargets === 'function') {
      raycastController.setCelestialTargets(
        celestialEnv.getInteractiveTargets(),
        (hoverBody) => {
          celestialTooltip.update(
            hoverBody ? { ...hoverBody, ephemData: latestEphemData } : null
          );
        }
      );
    }

    container.addEventListener('dblclick', (e) => {
      const hitBody = raycastController.getBodyAtClientPos(e.clientX, e.clientY);
      if (!hitBody) return;
      if (hitBody === 'EARTH') {
        if (sceneManager.viewMode !== VIEW_MODES.CISLUNAR) {
          setViewMode(VIEW_MODES.CISLUNAR, { focus: 'EARTH' });
        } else {
          sceneManager.setCislunarFocus('EARTH', { animate: true });
        }
      } else if (hitBody === 'MOON' && sceneManager.viewMode === VIEW_MODES.CISLUNAR) {
        sceneManager.setCislunarFocus('MOON', { animate: true });
      }
    });

    celestialEnv.onPhysicalStateChange((phys) => {
      latestPhysicalState = phys;
      currentSunDir.set(phys.sunDirScene[0], phys.sunDirScene[1], phys.sunDirScene[2]).normalize();
      currentEarthDir
        .set(phys.earthDirFromMoonWorld[0], phys.earthDirFromMoonWorld[1], phys.earthDirFromMoonWorld[2])
        .normalize();

      lightingSystem.sunVector.copy(currentSunDir);
      lightingSystem.sunLight.position.copy(currentSunDir).multiplyScalar(50);

      if (uniforms && uniforms.uSunDirection) {
        uniforms.uSunDirection.value.copy(currentSunDir);
      }
      if (uniforms && uniforms.uEarthDirection) {
        uniforms.uEarthDirection.value.copy(currentEarthDir);
      }
      raycastController.setEarthDirection(currentEarthDir);

      tmpEarthPos.set(phys.earthPositionScene[0], phys.earthPositionScene[1], phys.earthPositionScene[2]);
      tmpMoonPos.set(phys.moonPositionScene[0], phys.moonPositionScene[1], phys.moonPositionScene[2]);
      sceneManager.setCislunarBodyPositions(tmpEarthPos, tmpMoonPos);

      const trajEphem = {
        source: 'Trajectory DE440 / ITRF93',
        subSolarLat: phys.subSolarLatDeg,
        subSolarLon: phys.subSolarLonDeg,
        subEarthLat: phys.subEarthLatDeg,
        subEarthLon: phys.subEarthLonDeg,
        earthDistanceKm: phys.moonOrbitRadiusKm,
      };
      latestEphemData = trajEphem;
      const nowMs = performance.now();
      if (nowMs - lastTrajectoryHudSyncMs >= 120) {
        lastTrajectoryHudSyncMs = nowMs;
        uiController.updateSolarInfo(
          trajEphem,
          Number.isFinite(phys.utcTimestampMs) ? new Date(phys.utcTimestampMs) : null
        );
        uiController.updateInfoPanelTrajectoryState(phys, celestialEnv.getTrajectoryInfo());
      }
    });

    new SurfaceContextMenu(container, {
      getHoveredCoords: () => latestHoverData,
      getCurrentDate: () =>
        celestialEnv.viewMode === VIEW_MODES.CISLUNAR && latestPhysicalState?.utcTimestampMs
          ? new Date(latestPhysicalState.utcTimestampMs)
          : currentSimulationDate,
      getSunDirection: () => currentSunDir,
      getEarthDirection: () => currentEarthDir,
      getMoonQuaternion: () => moonGroup.quaternion,
      getViewMode: () => currentAppMode,
      getRightClickTarget: (clientX, clientY) => raycastController.getBodyAtClientPos(clientX, clientY),
      onFocusBody: (focus) => {
        if (sceneManager.viewMode !== VIEW_MODES.CISLUNAR) {
          setViewMode(VIEW_MODES.CISLUNAR, { focus });
        } else {
          sceneManager.setCislunarFocus(focus, { animate: true });
        }
      },
      onCreateMission: (targetData) => {
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('missions');
        missionPanel.openNewMissionForm({
          lat: targetData.lat,
          lon: targetData.lon,
          landingDateIso: targetData.isoDate || currentSimulationDate?.toISOString() || null,
        });
      },
      onSetMissionTarget: (targetData) => {
        missionPanel.setActiveLandingSite({
          name: `Target ${targetData.lat.toFixed(2)}°, ${targetData.lon.toFixed(2)}°`,
          lat: targetData.lat,
          lon: targetData.lon,
          note: `Sun: ${targetData.sunElevDeg >= 0 ? '+' : ''}${targetData.sunElevDeg.toFixed(1)}°`,
        });
        missionPanel.openActiveMissionDetail('flight');
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('missions');
      },
      onAddToMission: (targetData) => {
        missionPanel.addPointToActiveMission({
          name: `Point ${targetData.lat.toFixed(2)}°, ${targetData.lon.toFixed(2)}°`,
          lat: targetData.lat,
          lon: targetData.lon,
          note: `Sun: ${targetData.sunElevDeg >= 0 ? '+' : ''}${targetData.sunElevDeg.toFixed(1)}°`,
        });
        missionPanel.openActiveMissionDetail('surface');
        uiController.setLeftCollapsed(false);
        uiController.setLeftTab('missions');
      },
      onSaveLandingSite: (targetData) => {
        landingSitesMenu.promptAndSaveTarget(targetData);
      },
      onLandTo: (targetData) => {
        const activeMission = missionPanel?.getActiveMission();
        const enrichedTarget = activeMission
          ? { missionId: activeMission.id, missionName: activeMission.name, ...targetData }
          : targetData;
        window.dispatchEvent(
          new CustomEvent('lunar:land-to', {
            detail: enrichedTarget,
          })
        );
        openSurfaceMode(enrichedTarget);
      },
    });

    uiController.onLayerChange((layerId) => {
      if (lodManager) {
        lodManager.switchMapLayer(layerId);
      }

      const selectedLayer = MAP_LAYERS[layerId];
      if (selectedLayer && selectedLayer.targetCoords) {
        const { lat, lon, zoom } = selectedLayer.targetCoords;
        sceneManager.flyToCoordinates(lat, lon, zoom);
      }
    });

    uiController.onToggleEarthDisk((isVisible) => {
      overlayManager.setEarthDiskVisible(isVisible);
    });

    uiController.onToggleSolarLighting((isSolarEnabled) => {
      overlayManager.setSolarLightingEnabled(isSolarEnabled);
    });

    uiController.onToggleIlluminationHeatmap((isHeatmapVisible) => {
      overlayManager.setIlluminationHeatmapVisible(isHeatmapVisible);
    });

    uiController.onToggleCoordGrid((isGridVisible) => {
      overlayManager.setCoordGridVisible(isGridVisible);
    });

    function applyEphemerisToScene(ephemData, date) {
      latestTimelineEphemData = ephemData;
      if (celestialEnv.viewMode === VIEW_MODES.CISLUNAR && celestialEnv.getTrajectoryInfo()) {
        return;
      }
      latestEphemData = ephemData;
      lightingSystem.updateSunPosition(ephemData.subSolarLon, ephemData.subSolarLat);
      celestialEnv.updatePositions(ephemData, date);

      currentSunDir
        .copy(SolarMath.subSolarToVector3(ephemData.subSolarLon, ephemData.subSolarLat, 1.0))
        .normalize();

      currentEarthDir
        .copy(SolarMath.subSolarToVector3(ephemData.subEarthLon, ephemData.subEarthLat, 1.0))
        .normalize();

      if (uniforms && uniforms.uSunDirection) {
        uniforms.uSunDirection.value.copy(currentSunDir);
      }
      if (uniforms && uniforms.uEarthDirection) {
        uniforms.uEarthDirection.value.copy(currentEarthDir);
      }
      raycastController.setEarthDirection(currentEarthDir);
      sceneManager.setEarthDirection(currentEarthDir);
      uiController.updateSolarInfo(ephemData, date);
    }

    function previewSimulationTime(date) {
      if (currentAppMode === VIEW_MODES.SURFACE) {
        currentSimulationDate = date;
        surfaceViewport.setTime(date);
        return;
      }
      if (isTrajectoryTimelineActive()) {
        setTrajectoryTimeFromDate(date);
        return;
      }
      currentSimulationDate = date;
      const analytical = HorizonsClient.calculateAnalyticalFallback(date);
      applyEphemerisToScene(
        { ...analytical, source: 'Quick Ephemeris (Scrub)' },
        date
      );
    }

    let activeCommitSeq = 0;
    async function commitSimulationTime(date) {
      if (currentAppMode === VIEW_MODES.SURFACE) {
        currentSimulationDate = date;
        surfaceViewport.setTime(date);
        return;
      }
      if (isTrajectoryTimelineActive()) {
        setTrajectoryTimeFromDate(date);
        return;
      }
      currentSimulationDate = date;
      const seq = ++activeCommitSeq;
      uiController.setLoading(true);
      const ephemData = await HorizonsClient.fetchEphemerisData(date);
      if (seq !== activeCommitSeq) return;
      applyEphemerisToScene(ephemData, date);
      uiController.setLoading(false);
    }

    timelineController = new TimelineController({
      container: document.getElementById('timeline-mount'),
      initialDate: currentSimulationDate,
      onDatePreview: previewSimulationTime,
      onDateCommit: commitSimulationTime,
      onPlayStateChange: (playing) => {
        if (isTrajectoryTimelineActive()) {
          trajectoryPlaybackActive = playing;
          uiController.setTrajectoryPlayingUI(playing);
        }
      },
    });

    sceneManager.startRenderLoop((camera, cameraTelemetry) => {
      const elapsedSeconds = performance.now() * 0.001;
      celestialEnv.update(camera, elapsedSeconds);
      rulerTool.update(camera);
      landingSitesMenu.update(camera);
      missionPanel.update(camera);
      raycastController.update();
      uiController.updateCompass(camera, currentSunDir);

      const altitudeUnits = Math.max(0.00002, camera.position.distanceTo(moonGroup.position) - 1.0);
      overlayManager.updateAdaptiveGrid(altitudeUnits);

      const actualMaxZoom = lodManager ? lodManager.update(camera) : 2;
      overlayManager.updateGridLabels(camera, lodManager);
      const pendingCount = lodManager ? lodManager.cache.pendingCount : 0;

      uiController.updateCameraZoom({
        ...cameraTelemetry,
        estimatedLod:
          pendingCount > 0 ? `${actualMaxZoom} (loading: ${pendingCount})` : `${actualMaxZoom}`,
      });
    });

    bootLoader.setProgress(52, 'STREAMING LUNAR SURFACE TILES...');
    const tilesPromise = lodManager
      ? lodManager.waitForInitialTiles({
          minRatio: 0.85,
          timeoutMs: 4200,
          onProgress: ({ ratio }) => {
            bootLoader.setProgress(52 + ratio * 30, 'STREAMING LUNAR SURFACE TILES...');
          },
        })
      : Promise.resolve();

    await Promise.allSettled([tilesPromise, commitSimulationTime(currentSimulationDate)]);
    bootLoader.setProgress(96, 'SYNCHRONIZING SOLAR EPHEMERIS...');

    await bootLoader.waitMinDisplay();
    bootLoader.dismiss();
  } catch (err) {
    console.error('Failed to launch 3D scene:', err);
    bootLoader.dismiss();
    if (statusEl) {
      statusEl.textContent = `Error: ${err.message}`;
      statusEl.style.color = '#ff6b6b';
    }
  }
}

bootstrap();
