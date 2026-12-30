/**
 * Electron Main Process - Modular Architecture
 * Entry point for the Electron application with all IPC handlers
 */

const { tr } = require('../src/electron/i18n/index.cjs');
const { app, BrowserWindow, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');

// Import managers and handlers
const ElectronAuthManager = require('../src/electron/ElectronAuthManager.cjs');
const ElectronDatabaseManager = require('../src/electron/ElectronDatabaseManager.cjs');
const ElectronWindowManager = require('../src/electron/ElectronWindowManager.cjs');

// Import IPC handlers
// Every handler registers through the access guard (security/channelRules.cjs).
const { registerIpcHandlers } = require('../src/electron/registerIpcHandlers.cjs');
const { watchPorts } = require('../src/electron/scale/scalePorts.cjs');

// Global references
let mainWindow = null;
let authManager = null;
let databaseManager = null;
let windowManager = null;

// Determine if running in development or production
const isDev = !app.isPackaged;
const VITE_DEV_SERVER_URL = 'http://localhost:5173';

// The app configuration (theme, business name, modules, layout): the signed client config
// stored at activation when there is one, else the bundled app-config.json
// (src/electron/config/appConfigSource.cjs).
const { getAppConfigSource } = require('../src/electron/config/appConfigSource.cjs');

// The generic installer is the product "CarthaPOS": its licence and client config live in
// %APPDATA%\CarthaPOS - <shop> (config/tillProfile.cjs), %APPDATA%\CarthaPOS for a till
// installed before each shop had its own. Without this it took the template's package name,
// %APPDATA%\pos-template, the folder dev runs and older test builds also use, and found
// their licence there. Set before anything reads userData.
if (app.isPackaged) {
  try {
    if (getAppConfigSource().isGenericBuild()) {
      const { tillProfile } = require('../src/electron/config/tillProfile.cjs');
      app.setName('CarthaPOS');
      app.setPath('userData', path.join(app.getPath('appData'), tillProfile(path.dirname(app.getPath('exe')))));
    }
  } catch (error) {
    console.warn('⚠️ Could not set the CarthaPOS data folder:', error.message);
  }
}

function loadAppConfig() {
  try {
    const config = getAppConfigSource().load();
    if (!config) {
      console.warn('⚠️ No app configuration found (not activated and no bundled app-config.json)');
      return null;
    }
    return config;
  } catch (error) {
    console.error('❌ Failed to load app configuration:', error);
    return null;
  }
}

/**
 * Initialize all managers
 * NOTE: This is async because we fully initialize the shared database
 * instance here so that IPC database handlers can use it immediately.
 */
async function initializeManagers() {
  console.log('Initializing managers...');
  
  try {
    // Initialize database manager first (and open the SQLite database)
    databaseManager = new ElectronDatabaseManager();
    await databaseManager.initializeDatabase();
    
    // Initialize other managers
    authManager = new ElectronAuthManager(databaseManager);
    windowManager = new ElectronWindowManager();
    
    console.log('All managers initialized successfully');
  } catch (error) {
    console.error('Failed to initialize managers:', error);
    throw error;
  }
}

/**
 * Register all IPC handlers
 */
function registerAllHandlers() {
  console.log('Registering IPC handlers...');
  
  try {
    // Each channel has an access rule (public / session / permission); one without fails here.
    registerIpcHandlers({ ipcMain, app, loadAppConfig, authManager, databaseManager, getMainWindow: () => mainWindow });
    
    console.log('All IPC handlers registered successfully');
  } catch (error) {
    console.error('Failed to register IPC handlers:', error);
    throw error;
  }
}

/**
 * Create the main application window
 */
async function createWindow() {
  console.log('🚀 Creating main window...');
  
  // Determine correct paths based on environment
  // In development: preload.cjs is in public/
  // In production (packaged): preload.cjs is copied to dist/ inside app.asar
  let preloadPath;
  
  if (isDev) {
    // Development: look in public/ folder
    preloadPath = path.join(__dirname, 'preload.cjs');
  } else {
    // Production: preload is in dist/ folder (inside app.asar)
    preloadPath = path.join(app.getAppPath(), 'dist', 'preload.cjs');
  }
  
  const indexPath = isDev
    ? VITE_DEV_SERVER_URL
    : path.join(app.getAppPath(), 'dist', 'index.html');
  
  console.log('🔍 Environment:', isDev ? 'Development' : 'Production');
  console.log('📁 __dirname:', __dirname);
  console.log('📂 App path:', app.getAppPath());
  console.log('📦 Resources path:', process.resourcesPath);
  console.log('🔐 Preload path:', preloadPath);
  console.log('🌐 Index path:', indexPath);
  console.log('✅ Preload exists:', fs.existsSync(preloadPath));
  
  // If preload doesn't exist, log detailed error
  if (!fs.existsSync(preloadPath)) {
    console.error('❌ PRELOAD NOT FOUND!');
    console.error('   Searched at:', preloadPath);
    console.error('   isDev:', isDev);
    const distPath = path.join(app.getAppPath(), 'dist');
    if (fs.existsSync(distPath)) {
      console.error('   dist/ contents:', fs.readdirSync(distPath));
    }
  }
  
  // Create window using WindowManager
  mainWindow = windowManager.createMainWindow({
    width: 1400,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: false
    }
  });

  // Load the app
  if (isDev) {
    await mainWindow.loadURL(indexPath);
    mainWindow.webContents.openDevTools();
  } else {
    await mainWindow.loadFile(indexPath);
  }

  // Handle window events
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  console.log('Main window created successfully');
}

/**
 * Application initialization
 */
app.whenReady().then(async () => {
  console.log('=== Electron App Ready ===');
  console.log('Mode:', isDev ? 'Development' : 'Production');
  console.log('App Path:', app.getAppPath());
  console.log('User Data:', app.getPath('userData'));
  console.log('(userData is automatically determined by package.json "name" field)');
  
  try {
    // Initialize all managers (including database)
    await initializeManagers();
    
    // Register IPC handlers
    registerAllHandlers();
    // The scale's plug (licence module weight-scale)
    watchPorts(session.defaultSession);
    
    // Create main window
    await createWindow();
    databaseManager.backups.start();
    
    console.log('=== App Initialization Complete ===');
  } catch (error) {
    console.error('=== Fatal Error During Initialization ===');
    console.error(error);
    // Never in silence: the owner must know that the data is still there.
    require('electron').dialog.showErrorBox(tr('La caisse ne démarre pas'), tr('Vos données n\'ont pas été modifiées. Redémarrez l\'ordinateur puis la caisse.\n\nSi cela continue, donnez ce message à votre installateur :\n{message}\n{v}', { message: error.message, v: databaseManager?.dbPath ?? '' }));
    app.quit();
  }
});

/**
 * Handle application activation (macOS)
 */
app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

/**
 * Handle all windows closed
 */
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

/**
 * Cleanup before quit
 */
/** A slow or missing USB stick must not keep the till from closing. */
const LAST_BACKUP_MS = 10 * 1000;
let cleanedUp = false;
app.on('before-quit', (event) => {
  if (cleanedUp || !databaseManager) return;
  event.preventDefault();
  cleanedUp = true;
  (async () => {
    databaseManager.backups.stop();
    if (databaseManager.isDatabaseInitialized()) {
      // The day's last sales, before the PC is switched off.
      await Promise.race([databaseManager.backups.automatic(), new Promise((resolve) => setTimeout(resolve, LAST_BACKUP_MS))])
        .catch((error) => console.error('Last backup:', error.message));
    }
    await databaseManager.close().catch((error) => console.error('Error closing database:', error));
    app.quit();
  })();
});

/**
 * Handle uncaught exceptions
 */
process.on('uncaughtException', (error) => {
  console.error('Uncaught Exception:', error);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

console.log('Electron main process loaded');
