const { FIT, zoomFor, fitWindow } = require('../../pos-template/src/electron/screenFit.cjs');

describe('the till on a small screen', () => {
  it('is left alone where its pages fit', () => {
    expect(zoomFor(1366, 768)).toBe(1);
    expect(zoomFor(1920, 1080)).toBe(1);
    expect(zoomFor(FIT.width, FIT.height)).toBe(1);
  });

  it('is shown smaller, so that a whole page always fits', () => {
    for (const [width, height] of [[1024, 768], [1024, 600], [911, 512], [1280, 600], [800, 600]]) {
      const zoom = zoomFor(width, height);
      expect(zoom).toBeLessThan(1);
      expect(width / zoom).toBeGreaterThanOrEqual(FIT.width);
      expect(height / zoom).toBeGreaterThanOrEqual(FIT.height);
    }
  });

  it('never becomes unreadable, and survives a window without a size', () => {
    expect(zoomFor(400, 300)).toBe(0.6);
    expect(zoomFor(0, 0)).toBe(1);
  });

  it('follows the window when it is resized', () => {
    let size = { width: 1400, height: 900 };
    let zoom = 1;
    const listeners = {};
    fitWindow({
      isDestroyed: () => false, isMinimized: () => false, getContentBounds: () => size,
      on: (name, run) => { listeners[name] = run; },
      webContents: { on: (name, run) => { listeners[name] = run; }, getZoomFactor: () => zoom, setZoomFactor: (value) => { zoom = value; } },
    });
    listeners['did-finish-load']();
    expect(zoom).toBe(1);
    size = { width: 1024, height: 768 };
    listeners.resize();
    expect(zoom).toBe(0.85);
    size = { width: 1920, height: 1080 };
    listeners.resize();
    expect(zoom).toBe(1);
  });
});
