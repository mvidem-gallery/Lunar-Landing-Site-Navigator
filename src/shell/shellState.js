export const SHELL_SURFACES = {
  GLOBE: 'globe',
  LUNAR_HORIZON: 'lunar-horizon',
  DATATABLE: 'datatable',
};

/**
 * Creates a lightweight reactive state store for the unified 3D Moon UI shell.
 */
export function createShellState(initialState = {}) {
  let state = {
    activeSurface: SHELL_SURFACES.GLOBE,
    viewMode: 'LUNAR',
    leftTab: 'missions',
    leftCollapsed: false,
    gateway: {
      status: 'checking',
      services: [],
      lastCheckedAt: null,
      error: null,
    },
    ...initialState,
  };

  const listeners = new Set();

  function getState() {
    return state;
  }

  function setState(patchOrUpdater) {
    const patch =
      typeof patchOrUpdater === 'function' ? patchOrUpdater(state) : patchOrUpdater;
    if (!patch || typeof patch !== 'object') return state;

    const nextState = {
      ...state,
      ...patch,
      gateway: patch.gateway
        ? { ...state.gateway, ...patch.gateway }
        : state.gateway,
    };
    state = nextState;
    for (const listener of listeners) {
      try {
        listener(state);
      } catch (err) {
        console.warn('[ShellState] listener error:', err);
      }
    }
    return state;
  }

  function subscribe(listener) {
    if (typeof listener !== 'function') return () => {};
    listeners.add(listener);
    listener(state);
    return () => listeners.delete(listener);
  }

  return {
    getState,
    setState,
    subscribe,
  };
}
