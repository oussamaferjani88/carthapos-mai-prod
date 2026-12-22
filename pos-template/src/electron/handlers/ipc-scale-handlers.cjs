/** The shop's scale (licence module `weight-scale`): electron/scale/. Access: security/channelRules.cjs. */
const { SaleRefusal } = require('../sales/saleRefusal.cjs');
const scale = require('../scale/scaleLabels.cjs');
const { want, seenPorts } = require('../scale/scalePorts.cjs');

function registerScaleHandlers(ipcMain, db) {
  const answer = (channel, work) => ipcMain.handle(channel, async (_event, ...args) => {
    try {
      return { ok: true, ...(await work(...args)) };
    } catch (error) {
      if (error instanceof SaleRefusal) return { ok: false, code: error.code, message: error.message };
      throw error;
    }
  });
  answer('scale:setup', () => scale.readScale(db));
  answer('scale:label-add', (code, written) => scale.addLabel(db, code, written));
  answer('scale:label-remove', async (prefix) => { await scale.removeLabel(db, prefix); });
  answer('scale:device-save', async (device) => { await scale.saveDevice(db, device); });
  answer('scale:want', async (port) => { want(port); });
  answer('scale:ports', async () => ({ ports: seenPorts() }));
}

module.exports = { registerScaleHandlers };
