/**
 * Asset Manager - Handles file copying, template processing, and asset management
 * Extracted from pos-generator.js for better modularity
 */

const fs = require('fs');
const path = require('path');
const { createLogger } = require('../common/logger');

const logger = createLogger('AssetManager');

// The portal caps uploads at 600 kB (brandUpload.ts MAX_BRAND_LOGO_BYTES); allow headroom.
const MAX_LOGO_BYTES = 1024 * 1024;

/**
 * Files copyTemplate never copies into a generated POS: OS junk, local env files, logs.
 * Glob syntax: `*` = any run of characters except `/`, `?` = one such character; every
 * other character is literal. A pattern matches the WHOLE file name; a pattern holding
 * a `/` matches the whole path relative to the template instead.
 */
const SKIP_FILE_PATTERNS = [
  '.DS_Store',
  'Thumbs.db',
  '.env',
  '.env.local',
  '.env.development',
  '.env.production',
  '*.log',
  'npm-debug.log*',
  'yarn-debug.log*',
  'yarn-error.log*'
];

/**
 * Glob → anchored RegExp. The previous version did `pattern.replace('*', '.*')`:
 * unescaped `.`, only the first `*`, no anchors, so '*.log' became /.*.log/ and
 * dropped dialog.tsx, catalog.ts, ProductFormDialog.jsx...
 */
function globToRegExp(pattern) {
  let source = '';
  for (const char of pattern) {
    if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else source += char.replace(/[\\^$.|+()[\]{}]/g, '\\$&');
  }
  return new RegExp(`^${source}$`);
}

const SKIP_FILE_MATCHERS = SKIP_FILE_PATTERNS.map((pattern) => ({
  regex: globToRegExp(pattern),
  matchesPath: pattern.includes('/')
}));

class AssetManager {
  constructor(projectPath) {
    this.projectPath = projectPath;
    // Check multiple possible locations for pos-template
    const possiblePaths = [
      path.join(__dirname, '..', '..', '..', 'pos-template'), // Local dev
      '/app/pos-template', // Docker/Production
      path.join(process.cwd(), 'pos-template'), // Fallback
      path.join(process.cwd(), '..', 'pos-template') // Another fallback
    ];
    
    this.templatePath = possiblePaths.find(p => fs.existsSync(p));
    
    if (!this.templatePath) {
      logger.error('pos-template not found in any expected location');
      logger.error('Searched paths:', possiblePaths);
      throw new Error('pos-template directory not found');
    }
    
    logger.info(`Using pos-template from: ${this.templatePath}`);
  }

  /**
   * Copy template files to project directory
   */
  async copyTemplate() {
    const t0 = performance.now();
    logger.info('Copying template files to project directory');

    try {
      if (!fs.existsSync(this.templatePath)) {
        throw new Error(`Template directory not found: ${this.templatePath}`);
      }

      // Ensure project directory exists
      if (!fs.existsSync(this.projectPath)) {
        fs.mkdirSync(this.projectPath, { recursive: true });
      }

       // Copy all template files
       await this.copyDirectoryRecursive(this.templatePath, this.projectPath);
       
       logger.info(`Template files copied successfully (${(performance.now() - t0).toFixed(0)}ms)`);

       // Safety net (replaces the old hard-coded recovery lists): every template file that
       // is not intentionally skipped must now exist in the generated folder.
       const missing = this.findMissingTemplateFiles();
       if (missing.length > 0) {
         throw new Error(
           `Template copy incomplete: ${missing.length} file(s) missing from ${this.projectPath}: ${missing.join(', ')}`
         );
       }
    } catch (error) {
      logger.error('Failed to copy template files:', error);
      throw error;
    }
  }

  /**
   * Template files (relative, `/`-separated) that copyTemplate must have produced but
   * that are absent from the project folder. The allow-list of intentionally skipped
   * paths is exactly what shouldSkipDirectory / shouldSkipFile exclude, so a file left
   * out on purpose (a *.log, .env, node_modules/...) never counts as missing.
   * @returns {string[]}
   */
  findMissingTemplateFiles() {
    const missing = [];
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        const relative = path.relative(this.templatePath, full);
        if (entry.isDirectory()) {
          if (!this.shouldSkipDirectory(entry.name)) walk(full);
        } else if (!this.shouldSkipFile(entry.name, relative) && !fs.existsSync(path.join(this.projectPath, relative))) {
          missing.push(relative.split(path.sep).join('/'));
        }
      }
    };
    walk(this.templatePath);
    return missing.sort();
  }

  /**
   * Recursively copy directory contents with parallel file operations
   * Using Promise.all for parallel copying instead of sequential fs.copyFileSync
   */
  async copyDirectoryRecursive(source, destination) {
    const entries = fs.readdirSync(source, { withFileTypes: true });
    
    // Separate directories and files for parallel processing
    const directories = [];
    const files = [];
    const copyTasks = [];

    for (const entry of entries) {
      const sourcePath = path.join(source, entry.name);
      const destPath = path.join(destination, entry.name);

      if (entry.isDirectory()) {
        // Skip node_modules and other unnecessary directories
        if (!this.shouldSkipDirectory(entry.name)) {
          directories.push({ sourcePath, destPath });
        }
      } else {
        // Skip unnecessary files
        if (!this.shouldSkipFile(entry.name)) {
          files.push({ sourcePath, destPath });
        }
      }
    }

    // Process directories sequentially (need to create them first)
    for (const { sourcePath, destPath } of directories) {
      if (!fs.existsSync(destPath)) {
        fs.mkdirSync(destPath, { recursive: true });
      }
      await this.copyDirectoryRecursive(sourcePath, destPath);
    }

    // Copy files in parallel for speed (max 8 concurrent operations)
    const chunkSize = 8;
    for (let i = 0; i < files.length; i += chunkSize) {
      const chunk = files.slice(i, i + chunkSize);
      const promises = chunk.map(({ sourcePath, destPath }) =>
        this.copyFileAsync(sourcePath, destPath)
      );
      await Promise.all(promises);
    }
  }

  /**
   * Async file copy helper
   */
  async copyFileAsync(source, destination) {
    return new Promise((resolve, reject) => {
      const readStream = fs.createReadStream(source);
      const writeStream = fs.createWriteStream(destination);
      
      readStream.on('error', reject);
      writeStream.on('error', reject);
      writeStream.on('finish', () => {
        logger.debug(`Copied file: ${path.basename(source)}`);
        resolve();
      });
      
      readStream.pipe(writeStream);
    });
  }

  /**
   * Check if directory should be skipped
   */
  shouldSkipDirectory(name) {
    const skipDirs = [
      'node_modules',
      '.git',
      'dist',
      'build',
      'coverage',
      '.vscode',
      '.idea',
      'tmp',
      'temp',
      '.shell-cache', // BuildSystemManager's cached-shell build scratch space - never a per-client file
      '.build-cache', // the build-once cache (buildCache/): copying it put 560 MB into every client folder
      'release',
      'release-src'
    ];
    return skipDirs.includes(name);
  }

  /**
   * Check if file should be skipped
   */
  shouldSkipFile(name, relativePath = name) {
    return SKIP_FILE_MATCHERS.some(({ regex, matchesPath }) =>
      regex.test(matchesPath ? relativePath.split(path.sep).join('/') : name));
  }

  /**
   * Ensure preload file exists for Electron
   */
  async ensurePreloadFile() {
    logger.debug('Ensuring preload file exists');

    const preloadPath = path.join(this.projectPath, 'src', 'electron', 'preload.js');
    
    if (!fs.existsSync(preloadPath)) {
      const preloadDir = path.dirname(preloadPath);
      if (!fs.existsSync(preloadDir)) {
        fs.mkdirSync(preloadDir, { recursive: true });
      }

      const preloadContent = this.generatePreloadScript();
      fs.writeFileSync(preloadPath, preloadContent);
      logger.debug('Preload file created');
    } else {
      logger.debug('Preload file already exists');
    }
  }

  /**
   * Generate preload script content
   */
  generatePreloadScript() {
    return `/**
 * Electron Preload Script
 * Auto-generated by POS Generator
 */

const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Database operations
  database: {
    query: (sql, params) => ipcRenderer.invoke('database:query', sql, params),
    execute: (sql, params) => ipcRenderer.invoke('database:execute', sql, params),
    transaction: (queries) => ipcRenderer.invoke('database:transaction', queries)
  },

  // License operations
  license: {
    validate: () => ipcRenderer.invoke('license:validate'),
    getInfo: () => ipcRenderer.invoke('license:getInfo'),
    checkExpiry: () => ipcRenderer.invoke('license:checkExpiry')
  },

  // Window operations
  window: {
    minimize: () => ipcRenderer.invoke('window:minimize'),
    maximize: () => ipcRenderer.invoke('window:maximize'),
    close: () => ipcRenderer.invoke('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:isMaximized')
  },

  // File operations
  file: {
    selectDirectory: () => ipcRenderer.invoke('file:selectDirectory'),
    selectFile: (filters) => ipcRenderer.invoke('file:selectFile', filters),
    saveFile: (data, filename) => ipcRenderer.invoke('file:saveFile', data, filename)
  },

  // Settings
  settings: {
    get: (key) => ipcRenderer.invoke('settings:get', key),
    set: (key, value) => ipcRenderer.invoke('settings:set', key, value),
    getAll: () => ipcRenderer.invoke('settings:getAll')
  },

  // Notifications
  notifications: {
    show: (title, body, options) => ipcRenderer.invoke('notifications:show', title, body, options)
  }
});

// Listen for window events
window.addEventListener('DOMContentLoaded', () => {
  console.log('POS Application preload script loaded');
});
`;
  }

  /**
   * Rename Electron files with proper naming convention
   */
  async renameElectronFiles() {
    logger.debug('Renaming Electron files');

    const electronDir = path.join(this.projectPath, 'src', 'electron');
    if (!fs.existsSync(electronDir)) {
      logger.warn('Electron directory not found, skipping rename');
      return;
    }

    // Rename main.js to electron-main.js if it exists
    const mainPath = path.join(electronDir, 'main.js');
    const electronMainPath = path.join(electronDir, 'electron-main.js');
    
    if (fs.existsSync(mainPath) && !fs.existsSync(electronMainPath)) {
      fs.renameSync(mainPath, electronMainPath);
      logger.debug('Renamed main.js to electron-main.js');
    }

    // Ensure proper file structure
    await this.ensureElectronStructure();
  }

  /**
   * Create config.json file with business configuration
   * @param {Object} license - License object containing configuration
   */
  async createConfigFile(license) {
    logger.info('Creating config files with business configuration');

    try {
      // 1. Create resources/config.json (for backward compatibility)
      const resourcesDir = path.join(this.projectPath, 'resources');
      if (!fs.existsSync(resourcesDir)) {
        fs.mkdirSync(resourcesDir, { recursive: true });
        logger.debug('Created resources directory');
      }

      // Extract business name from license configuration
      // Priority: configuration.businessName > client.name > license sector > 'CarthaposDB'
      let businessName = null;
      
      if (license.configuration?.businessName) {
        businessName = license.configuration.businessName;
        logger.info(`📝 Business name from configuration: ${businessName}`);
      } else if (license.client?.name) {
        businessName = license.client.name;
        logger.info(`📝 Business name from client: ${businessName}`);
      } else if (license.sector) {
        businessName = license.sector;
        logger.info(`📝 Business name from sector: ${businessName}`);
      } else {
        businessName = 'CarthaposDB';
        logger.warn(`⚠️ Using default business name: ${businessName}`);
      }
      
      const databaseFilename = `${this.sanitizeDbBaseName(businessName)}.db`;
      logger.info(`📊 Sanitized database name: ${databaseFilename}`);
      
      // Check if portable mode should be forced (from license configuration)
      const forcePortableMode = license.configuration?.forcePortableMode === true;
      
      // Create config object for resources/config.json
      const config = {
        businessName: businessName,
        clientId: license.clientId,
        licenseKey: license.licenseKey,
        forcePortableMode: forcePortableMode,
        createdAt: new Date().toISOString(),
        version: '1.0.0'
      };

      // Write resources/config.json
      const configPath = path.join(resourcesDir, 'config.json');
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2), 'utf8');
      
      logger.info(`✅ Resources config created at: ${configPath}`);
      logger.info(`📝 Business name: ${businessName}`);
      logger.info(`🗄️ Database filename: ${databaseFilename}`);

      // Note: public/app-config.json (the Electron runtime config, with theme/modules/
      // license data) is written later by ThemeCustomizer.updateAppConfig(), which is
      // the authoritative source for that file - writing it here too was redundant
      // (immediately overwritten downstream in the same pipeline).
      return configPath;
    } catch (error) {
      logger.error('❌ Failed to create config files:', error);
      throw error;
    }
  }

  sanitizeDbBaseName(name) {
    const safe = (name || '')
      .trim()
      .replace(/[^a-zA-Z0-9\s-]/g, '')
      .replace(/\s+/g, '_')
      .replace(/-+/g, '_')
      .replace(/^_+|_+$/g, '')
      .substring(0, 50);
    return safe || 'CarthaposDB';
  }

  /**
   * Ensure proper Electron directory structure
   */
  async ensureElectronStructure() {
    const electronDir = path.join(this.projectPath, 'src', 'electron');
    
    // Create directories if they don't exist
    const requiredDirs = [
      path.join(electronDir, 'managers'),
      path.join(electronDir, 'utils'),
      path.join(electronDir, 'database')
    ];

    for (const dir of requiredDirs) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
        logger.debug(`Created directory: ${path.relative(this.projectPath, dir)}`);
      }
    }
  }

  /**
   * Update asset references in HTML and JS files with branded content
   * @param {string} businessName - Business name for window title
   * @param {string} primaryColor - Primary color for generated favicon
   * @param {string|null} logo - Business logo: the portal's `data:image/…;base64` URI,
   *   or a path to a logo file (optional). When usable it becomes the favicon.
   */
  async updateAssetReferences(businessName, primaryColor = '#3B82F6', logo = null) {
    logger.debug('Updating asset references with business name:', businessName);

    const htmlPath = path.join(this.projectPath, 'index.html');
    if (!fs.existsSync(htmlPath)) {
      logger.warn('index.html not found, skipping asset reference update');
      return;
    }

    let htmlContent = fs.readFileSync(htmlPath, 'utf8');
    
    // Update title with business name
    htmlContent = htmlContent.replace(
      /<title>.*<\/title>/,
      `<title>${businessName}</title>`
    );
    logger.info(`✅ Updated window title to: ${businessName}`);

    // Generate branded favicon SVG and write to public/
    const publicDir = path.join(this.projectPath, 'public');
    if (!fs.existsSync(publicDir)) {
      fs.mkdirSync(publicDir, { recursive: true });
    }
    this.generateBrandedFavicon(primaryColor, businessName, publicDir);

    // The business logo is the favicon when there is one; the initials SVG stays as
    // the alternate icon. Note: the template's inline branding script
    // (pos-template/index.html) still swaps the first icon link for initials at runtime.
    const logoFile = this.writeBusinessLogo(logo, publicDir) || await this.copyBusinessLogo(logo);
    const iconLink = logoFile
      ? `<link rel="icon" href="./${logoFile}" />
    <link rel="alternate icon" type="image/svg+xml" href="./favicon.svg" />`
      : `<link rel="icon" type="image/svg+xml" href="./favicon.svg" />
    <link rel="alternate icon" href="./favicon.ico" />`;
    // Replace the template's icon pair (or a single icon link) with ours.
    htmlContent = htmlContent.replace(
      /<link[^>]*rel="icon"[^>]*>(\s*<link[^>]*rel="alternate icon"[^>]*>)?/,
      () => iconLink
    );
    
    fs.writeFileSync(htmlPath, htmlContent);
    logger.debug('HTML references updated with branding');
  }

  /**
   * Generate a branded favicon SVG based on primary color
   */
  generateBrandedFavicon(color, name, outputDir) {
    const initials = (name || 'PS').substring(0, 2).toUpperCase();
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="6" fill="${color}"/>
  <text x="16" y="22" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="bold" fill="white">${initials}</text>
</svg>`;
    fs.writeFileSync(path.join(outputDir, 'favicon.svg'), svg);
    // Also write a 1x1 PNG placeholder as favicon.ico for legacy browsers
    // The actual .ico will be handled by the generator; this prevents 404s
    const minimalIco = Buffer.from([0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    fs.writeFileSync(path.join(outputDir, 'favicon.ico'), minimalIco);
    logger.info(`✅ Generated favicon with initials "${initials}" (color: ${color})`);
  }

  /**
   * Write a `data:image/(png|jpeg|webp|svg+xml);base64,…` logo (the portal's format,
   * see frontend/src/features/pos-builder/utils/brandUpload.ts) to public/.
   * @returns {string|null} the file name written, or null when `logo` is not such a URI
   */
  writeBusinessLogo(logo, publicDir) {
    const match = typeof logo === 'string'
      && /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,([A-Za-z0-9+/=]+)$/.exec(logo);
    if (!match) return null;
    const bytes = Buffer.from(match[2], 'base64');
    if (bytes.length === 0 || bytes.length > MAX_LOGO_BYTES) {
      logger.warn(`Business logo ignored: ${bytes.length} bytes (max ${MAX_LOGO_BYTES})`);
      return null;
    }
    const ext = { png: 'png', jpeg: 'jpg', jpg: 'jpg', webp: 'webp', 'svg+xml': 'svg' }[match[1]];
    const destName = `business-logo.${ext}`;
    fs.writeFileSync(path.join(publicDir, destName), bytes);
    logger.info(`✅ Business logo written to public/${destName}`);
    return destName;
  }

  /**
   * Copy business logo to public/ directory if provided
   */
  async copyBusinessLogo(logoPath) {
    if (!logoPath || typeof logoPath !== 'string' || logoPath.startsWith('data:') || !fs.existsSync(logoPath)) {
      logger.debug('No business logo to copy');
      return null;
    }
    const publicDir = path.join(this.projectPath, 'public');
    if (!fs.existsSync(publicDir)) {
      fs.mkdirSync(publicDir, { recursive: true });
    }
    const ext = path.extname(logoPath) || '.png';
    const destName = `business-logo${ext}`;
    const destPath = path.join(publicDir, destName);
    fs.copyFileSync(logoPath, destPath);
    logger.info(`✅ Business logo copied to: ${destPath}`);
    return destName;
  }

  /**
   * Get template summary for logging
   */
  getTemplateSummary() {
    const stats = {
      templatePath: this.templatePath,
      projectPath: this.projectPath,
      templateExists: fs.existsSync(this.templatePath),
      projectExists: fs.existsSync(this.projectPath)
    };

    if (stats.templateExists) {
      try {
        const templateFiles = this.countFilesRecursive(this.templatePath);
        stats.templateFileCount = templateFiles;
      } catch (error) {
        stats.templateFileCount = 'unknown';
      }
    }

    return stats;
  }

  /**
   * Count files in directory recursively
   */
  countFilesRecursive(dir) {
    let count = 0;
    const entries = fs.readdirSync(dir, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory() && !this.shouldSkipDirectory(entry.name)) {
        count += this.countFilesRecursive(path.join(dir, entry.name));
      } else if (entry.isFile() && !this.shouldSkipFile(entry.name)) {
        count++;
      }
    }

    return count;
  }
}


module.exports = AssetManager;
module.exports.SKIP_FILE_PATTERNS = SKIP_FILE_PATTERNS;
module.exports.globToRegExp = globToRegExp;
