/**
 * Manages the initial 3D Moon boot loader overlay (#app-boot-loader).
 */
export class BootLoader {
  constructor({
    loaderEl = document.getElementById('app-boot-loader'),
    progressFillEl = document.getElementById('boot-loader-progress-fill'),
    pctEl = document.getElementById('boot-loader-pct'),
    statusEl = document.getElementById('boot-loader-status'),
    minDisplayMs = 1400,
  } = {}) {
    this.loaderEl = loaderEl;
    this.progressFillEl = progressFillEl;
    this.pctEl = pctEl;
    this.statusEl = statusEl;
    this.minDisplayMs = minDisplayMs;
    this.startedAtMs = performance.now();
    this.maxPct = 12;
    this.dismissed = false;
  }

  setProgress(pct, text = null) {
    const clamped = Math.max(this.maxPct, Math.min(100, Math.round(pct)));
    this.maxPct = clamped;
    if (this.progressFillEl) this.progressFillEl.style.width = `${clamped}%`;
    if (this.pctEl) this.pctEl.textContent = `${clamped}%`;
    if (text && this.statusEl) this.statusEl.textContent = text;
  }

  async waitMinDisplay() {
    const remainingMs = this.minDisplayMs - (performance.now() - this.startedAtMs);
    if (remainingMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, remainingMs));
    }
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    );
  }

  dismiss() {
    if (this.dismissed || !this.loaderEl) return;
    this.dismissed = true;
    this.setProgress(100, 'SYSTEM READY');
    this.loaderEl.classList.add('is-hidden');
    setTimeout(() => {
      this.loaderEl?.remove();
    }, 480);
  }
}
