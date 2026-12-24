/**
 * Registers every IPC handler of the main process, through the access guard
 * (security/channelRules.cjs installIpcGuard): a channel without an access rule throws
 * here, at startup. public/electron-modular.cjs calls it; tests/unit/ipcAccessGuard.test.js
 * calls the same function so the list cannot drift.
 */

const { installIpcGuard } = require('./security/channelRules.cjs');
const { registerAuthHandlers } = require('./handlers/ipc-auth-handlers.cjs');
const { registerDatabaseHandlers } = require('./handlers/ipc-database-handlers.cjs');
const { registerLicenseHandlers } = require('./handlers/ipc-license-handlers.cjs');
const { registerAppHandlers } = require('./handlers/ipc-app-handlers.cjs');
const { registerSalesHandlers } = require('./handlers/ipc-sales-handlers.cjs');
const { registerCustomerHandlers } = require('./handlers/ipc-customer-handlers.cjs');
const { registerSupplierHandlers } = require('./handlers/ipc-supplier-handlers.cjs');
const { registerKitchenHandlers } = require('./handlers/ipc-kitchen-handlers.cjs');
const { registerServiceHandlers } = require('./handlers/ipc-service-handlers.cjs');
const { registerBiExportHandlers } = require('./handlers/ipc-bi-export-handler.cjs');
const { registerCaisseHandlers } = require('./handlers/ipc-cash-register-handlers.cjs');
const { registerStockHandlers } = require('./handlers/ipc-stock-handlers.cjs');
const { registerReportsHandlers } = require('./handlers/ipc-reports-handlers.cjs');
const { registerDashboardHandlers } = require('./handlers/ipc-dashboard-handlers.cjs');
const { registerHardwareHandlers } = require('./handlers/ipc-hardware-handlers.cjs');
const { registerPrintingHandlers } = require('./handlers/ipc-printing-handlers.cjs');
const { registerPosSalesHandlers } = require('./handlers/ipc-pos-sales-handlers.cjs');
const { registerPosLoyaltyHandlers } = require('./handlers/ipc-pos-loyalty-handlers.cjs');
const { registerScaleHandlers } = require('./handlers/ipc-scale-handlers.cjs');
const { registerProductionHandlers } = require('./handlers/ipc-production-handlers.cjs');
const { registerBackupHandlers } = require('./handlers/ipc-backup-handlers.cjs');
const { registerPosStockHandlers } = require('./handlers/ipc-pos-stock-handlers.cjs');

/**
 * `licenseVerifier`: tests only (the real one reads the licence file from userData).
 */
function registerIpcHandlers({ ipcMain, app, loadAppConfig, authManager, databaseManager, getMainWindow, licenseVerifier }) {
  // Module-bound channels also need their module in the signed licence; the holder gets
  // the licence's module source as soon as the licence handlers exist (below), before
  // any window can call.
  const licence = { source: null };
  installIpcGuard(ipcMain, undefined, { licence });
  registerAuthHandlers(ipcMain, authManager, databaseManager);
  // Functional export expects a getter function returning the raw sqlite3 db instance
  registerDatabaseHandlers(() => databaseManager.getDatabase(), ipcMain, databaseManager);
  // The signed licence decides the enabled modules (security/enabledModules.cjs).
  const { moduleSource } = registerLicenseHandlers({ app, loadAppConfig, ipcMainOverride: ipcMain, verifier: licenseVerifier });
  licence.source = moduleSource;
  const hasModule = async (name) => ((await moduleSource.get())?.modules || []).includes(name);
  registerAppHandlers(loadAppConfig, databaseManager, moduleSource, ipcMain);
  registerSalesHandlers(ipcMain, databaseManager, hasModule);
  registerCustomerHandlers(ipcMain, databaseManager);
  registerSupplierHandlers(ipcMain, databaseManager);
  registerKitchenHandlers(ipcMain, databaseManager, getMainWindow);
  registerServiceHandlers(ipcMain, databaseManager);
  registerBiExportHandlers(databaseManager, ipcMain);
  registerCaisseHandlers(ipcMain, databaseManager);
  registerStockHandlers(ipcMain, databaseManager);
  registerReportsHandlers(ipcMain, databaseManager);
  registerDashboardHandlers(ipcMain, databaseManager);
  registerPrintingHandlers(ipcMain, databaseManager, { hasModule, getMainWindow });
  registerHardwareHandlers(ipcMain, databaseManager);
  registerPosSalesHandlers(ipcMain, databaseManager, hasModule);
  registerPosLoyaltyHandlers(ipcMain, databaseManager);
  registerPosStockHandlers(ipcMain, databaseManager, hasModule);
  registerScaleHandlers(ipcMain, databaseManager);
  registerProductionHandlers(ipcMain, databaseManager, hasModule);
  registerBackupHandlers(ipcMain, databaseManager, { app, authManager, getMainWindow });
}

module.exports = { registerIpcHandlers };
