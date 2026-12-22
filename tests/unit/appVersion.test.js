/**
 * M6 fix: the version the design chrome's footer shows (get-app-config's appVersion,
 * pos-template/src/electron/handlers/ipc-app-handlers.cjs). Packaged: Electron's
 * app.getVersion() (the installed app's package.json). Unpackaged: the template's own
 * package.json, since getVersion() would then be Electron's version. Any error: null.
 *
 * Root jest, not the layout-renderer vitest: the handler is CommonJS and calls
 * require('electron') inside the handler; jest.doMock intercepts that require (keyed by the
 * resolved path, pos-template/node_modules/electron), vi.mock does not reach a CJS require.
 */

const { describe, it, expect, beforeEach } = require('@jest/globals');
const path = require('path');

const { ELECTRON, TEMPLATE } = require('./helpers/templateMain');
const ELECTRON_MODULE = require.resolve('electron', { paths: [path.join(ELECTRON, 'handlers')] });
const TEMPLATE_VERSION = require(path.join(TEMPLATE, 'package.json')).version;

/** get-app-config with `app` as Electron's app object (an Error: reading `app` throws). */
async function appConfigWith(electronApp) {
  let handlers;
  jest.isolateModules(() => {
    jest.doMock(ELECTRON_MODULE, () => ({
      get app() {
        if (electronApp instanceof Error) throw electronApp;
        return electronApp;
      },
      ipcMain: { handle() {} },
    }));
    const { registerAppHandlers } = require(path.join(ELECTRON, 'handlers', 'ipc-app-handlers.cjs'));
    handlers = {};
    const ipc = { handle: (channel, fn) => { handlers[channel] = fn; } };
    registerAppHandlers(() => ({ theme: { businessName: 'Café' } }), { getData: async () => [] }, null, ipc);
  });
  return handlers['get-app-config']({ sender: { id: 1 } });
}

describe('get-app-config appVersion (the footer version)', () => {
  beforeEach(() => jest.resetModules());

  it('packaged: app.getVersion(), the installed app\'s version', async () => {
    const config = await appConfigWith({ isPackaged: true, getVersion: () => '2.7.1' });
    expect(config.appVersion).toBe('2.7.1');
  });

  it('unpackaged: the template\'s package.json, not Electron\'s own version', async () => {
    const config = await appConfigWith({ isPackaged: false, getVersion: () => '31.7.7' });
    expect(TEMPLATE_VERSION).toMatch(/^\d+\.\d+\.\d+/);
    expect(config.appVersion).toBe(TEMPLATE_VERSION);
  });

  it('an error (getVersion throws, or Electron\'s app cannot be read): null, the rest of the config intact', async () => {
    const throwing = await appConfigWith({ isPackaged: true, getVersion: () => { throw new Error('boom'); } });
    expect(throwing.appVersion).toBeNull();
    expect(throwing.theme.businessName).toBe('Café');
    const unloadable = await appConfigWith(new Error('electron unavailable'));
    expect(unloadable.appVersion).toBeNull();
  });
});
