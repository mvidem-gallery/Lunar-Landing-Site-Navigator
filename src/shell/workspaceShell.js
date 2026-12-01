import { getGatewayHealth } from '../api/client.js';
import { GatewayStatusBadge } from './gatewayStatusBadge.js';
import { createShellState, SHELL_SURFACES } from './shellState.js';

/**
 * Coordinates the unified UI shell (3D Moon Globe, Lunar Horizon, LWP Datatable)
 * and live API gateway health status without altering the 3D Moon Flight-Deck UX.
 */
export class WorkspaceShell {
  constructor({ uiController = null, pollIntervalMs = 60000 } = {}) {
    this.uiController = uiController;
    this.pollIntervalMs = pollIntervalMs;
    this.state = createShellState();
    this._lastGlobeViewMode = 'LUNAR';
    this._pollTimer = null;
    this._healthReqSeq = 0;

    this.gatewayBadge = new GatewayStatusBadge({
      onRefresh: () => this.refreshGatewayHealth(),
    });

    this.unsubscribe = this.state.subscribe((next) => {
      this.gatewayBadge.render(next.gateway);
      document.body.dataset.shellSurface = next.activeSurface;
    });
  }

  /**
   * Registers the embedded surface & analytics modals with the shell state.
   */
  registerModals({ lunarHorizonModal = null, dashboardModal = null } = {}) {
    if (lunarHorizonModal) {
      const prevOnOpen = lunarHorizonModal.onOpenCallback;
      const prevOnClose = lunarHorizonModal.onCloseCallback;

      lunarHorizonModal.onOpen((targetData) => {
        this.state.setState({
          activeSurface: SHELL_SURFACES.LUNAR_HORIZON,
          viewMode: 'SURFACE',
        });
        prevOnOpen?.(targetData);
      });
      lunarHorizonModal.onClose((targetData) => {
        this.state.setState((prev) => ({
          activeSurface: dashboardModal?.isOpen
            ? SHELL_SURFACES.DATATABLE
            : SHELL_SURFACES.GLOBE,
          viewMode:
            prev.viewMode === 'SURFACE'
              ? this._lastGlobeViewMode || 'LUNAR'
              : prev.viewMode,
        }));
        prevOnClose?.(targetData);
      });
    }

    if (dashboardModal) {
      const prevOnOpen = dashboardModal.onOpenCallback;
      const prevOnClose = dashboardModal.onCloseCallback;

      dashboardModal.onOpen((opts) => {
        this.state.setState({ activeSurface: SHELL_SURFACES.DATATABLE });
        prevOnOpen?.(opts);
      });
      dashboardModal.onClose(() => {
        this.state.setState({
          activeSurface: lunarHorizonModal?.isOpen
            ? SHELL_SURFACES.LUNAR_HORIZON
            : SHELL_SURFACES.GLOBE,
        });
        prevOnClose?.();
      });
    }
  }

  setViewMode(viewMode) {
    if (viewMode === 'LUNAR' || viewMode === 'CISLUNAR') {
      this._lastGlobeViewMode = viewMode;
    }
    this.state.setState((prev) => ({
      viewMode,
      activeSurface:
        viewMode === 'SURFACE'
          ? SHELL_SURFACES.LUNAR_HORIZON
          : prev.activeSurface === SHELL_SURFACES.LUNAR_HORIZON
            ? SHELL_SURFACES.GLOBE
            : prev.activeSurface,
    }));
  }

  async refreshGatewayHealth() {
    const seq = ++this._healthReqSeq;
    this.state.setState({
      gateway: { status: 'checking', error: null },
    });

    try {
      const data = await getGatewayHealth({ timeoutMs: 5000 });
      if (seq !== this._healthReqSeq) return data;
      const services = Array.isArray(data?.services) ? data.services : [];
      this.state.setState({
        gateway: {
          status: data?.ok ? 'online' : 'degraded',
          services,
          lastCheckedAt: Date.now(),
          error: null,
        },
      });
      return data;
    } catch (err) {
      if (seq !== this._healthReqSeq) return null;
      this.state.setState({
        gateway: {
          status: 'offline',
          lastCheckedAt: Date.now(),
          error: err?.message || 'Gateway unreachable',
        },
      });
      return null;
    }
  }

  startHealthPolling() {
    this.refreshGatewayHealth();
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
    }
    if (this.pollIntervalMs > 0) {
      this._pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible') {
          this.refreshGatewayHealth();
        }
      }, this.pollIntervalMs);
    }
  }

  destroy() {
    if (this._pollTimer) {
      clearInterval(this._pollTimer);
      this._pollTimer = null;
    }
    this.unsubscribe?.();
  }
}
