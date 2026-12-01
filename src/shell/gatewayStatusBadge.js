/**
 * Renders live unified API gateway health inside #top-floating-bar.
 */
export class GatewayStatusBadge {
  constructor({
    pillEl = document.getElementById('gateway-status-pill'),
    labelEl = document.getElementById('gateway-status-label'),
    onRefresh = null,
  } = {}) {
    this.pillEl = pillEl;
    this.labelEl = labelEl;
    this.onRefresh = onRefresh;

    if (this.pillEl && typeof this.onRefresh === 'function') {
      this.pillEl.addEventListener('click', () => {
        this.onRefresh();
      });
    }
  }

  render(gatewayState) {
    if (!this.pillEl || !gatewayState) return;
    const { status, services = [], error = null } = gatewayState;

    this.pillEl.classList.remove('is-checking', 'is-online', 'is-degraded', 'is-offline');

    if (status === 'online') {
      this.pillEl.classList.add('is-online');
      const count = services.length;
      if (this.labelEl) {
        this.labelEl.textContent = count > 0 ? `API ${count} SVC` : 'API ONLINE';
      }
      this.pillEl.title =
        count > 0
          ? `Unified Gateway Online: ${services.join(', ')} (click to refresh)`
          : 'Unified Gateway Online (click to refresh)';
    } else if (status === 'degraded') {
      this.pillEl.classList.add('is-degraded');
      if (this.labelEl) this.labelEl.textContent = 'API DEGRADED';
      this.pillEl.title = error
        ? `Gateway degraded: ${error} (click to retry)`
        : 'Gateway degraded (click to retry)';
    } else if (status === 'offline') {
      this.pillEl.classList.add('is-offline');
      if (this.labelEl) this.labelEl.textContent = 'API OFFLINE';
      this.pillEl.title = error
        ? `Gateway offline: ${error} (click to retry)`
        : 'Gateway offline (click to retry)';
    } else {
      this.pillEl.classList.add('is-checking');
      if (this.labelEl) this.labelEl.textContent = 'API SYNC';
      this.pillEl.title = 'Checking Unified API Gateway health...';
    }
  }
}
