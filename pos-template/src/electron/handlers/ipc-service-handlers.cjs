/**
 * Services and appointments (sales/services.cjs). A refusal is thrown with its French
 * message, which the pages show as it is (`plainError`).
 */
const services = require('../sales/services.cjs');

function registerServiceHandlers(ipcMain, db) {
  console.log('📅 Registering service & appointment IPC handlers...');
  if (!db.getDatabase()) { console.warn('⚠️ Database not available for service handlers'); return; }

  ipcMain.handle('get-services', () => services.listServices(db));
  ipcMain.handle('add-service', (_event, service) => services.saveService(db, service));
  ipcMain.handle('update-service', (_event, id, service) => services.saveService(db, service, id));
  ipcMain.handle('delete-service', (_event, id) => services.removeService(db, id));

  ipcMain.handle('get-appointments', (_event, date = null) => services.listAppointments(db, date));
  ipcMain.handle('add-appointment', (_event, appointment) => services.saveAppointment(db, appointment));
  ipcMain.handle('update-appointment', (_event, id, appointment) => services.saveAppointment(db, appointment, id));
  ipcMain.handle('update-appointment-status', (_event, id, status) => services.setAppointmentStatus(db, id, status));
}

module.exports = { registerServiceHandlers };
