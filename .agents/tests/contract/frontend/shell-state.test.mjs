import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { VIEW_MODES } from '../../../../src/config/constants.js';
import { createShellState, SHELL_SURFACES } from '../../../../src/shell/shellState.js';

describe('Unified UI Shell State', () => {
  it('exposes LUNAR, CISLUNAR, and SURFACE view modes without POINT mode', () => {
    assert.deepEqual(VIEW_MODES, {
      LUNAR: 'LUNAR',
      CISLUNAR: 'CISLUNAR',
      SURFACE: 'SURFACE',
    });
    assert.equal('POINT' in VIEW_MODES, false);
  });

  it('initializes with 3D Moon globe surface and notifies subscribers on updates', () => {
    const store = createShellState();
    const seen = [];
    const unsubscribe = store.subscribe((state) => {
      seen.push({
        activeSurface: state.activeSurface,
        viewMode: state.viewMode,
        gatewayStatus: state.gateway.status,
      });
    });

    store.setState({
      viewMode: VIEW_MODES.SURFACE,
      activeSurface: SHELL_SURFACES.LUNAR_HORIZON,
      gateway: { status: 'online', services: ['trajectory', 'report'] },
    });
    store.setState({ viewMode: VIEW_MODES.CISLUNAR, activeSurface: SHELL_SURFACES.GLOBE });
    unsubscribe();
    store.setState({ viewMode: VIEW_MODES.SURFACE });

    assert.equal(seen.length, 3);
    assert.equal(seen[0].activeSurface, 'globe');
    assert.equal(seen[0].gatewayStatus, 'checking');
    assert.equal(seen[1].activeSurface, 'lunar-horizon');
    assert.equal(seen[1].viewMode, 'SURFACE');
    assert.equal(seen[1].gatewayStatus, 'online');
    assert.equal(seen[2].viewMode, 'CISLUNAR');
    assert.equal(seen[2].activeSurface, 'globe');
  });
});
