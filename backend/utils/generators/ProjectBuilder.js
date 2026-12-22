/**
 * Project Builder - Handles project creation, setup, and building
 * Updated to use extracted components for better debugging
 */

const path = require('path');
const fs = require('fs');
const { createLogger } = require('../common/logger');
const BuildSystemManager = require('./BuildSystemManager');
const FilePatcher = require('./FilePatcher');

const logger = createLogger('ProjectBuilder');
const os = require('os');
const { safeRemove } = require('../safeRemove');
const { processAlive } = require('./buildCache/fileLock');

const OWNER_FILE = '.generation-owner.json';

/** True when the folder's job (this host) is still running. */
function ownerAlive(dir) {
  try {
    const owner = JSON.parse(fs.readFileSync(path.join(dir, OWNER_FILE), 'utf8'));
    return owner.host === os.hostname() && processAlive(owner.pid) && owner.pid !== undefined;
  } catch {
    return false;
  }
}

class ProjectBuilder {
  constructor(license, outputPath = null) {
    this.license = license;
    // Use /app/generated-pos in Docker, or local path in dev
    this.baseOutputPath = outputPath || process.env.GENERATED_POS_PATH || path.join(process.cwd(), 'generated-pos');
    this.projectName = this.generateProjectName();
    this.projectPath = path.join(this.baseOutputPath, this.projectName);
    this.buildManager = new BuildSystemManager(this.projectPath);
    this.filePatcher = new FilePatcher(this.projectPath);
    
    logger.info(`Base output path: ${this.baseOutputPath}`);
  }

  generateProjectName() {
    const clientName = this.license.client.name.toLowerCase().replace(/[^a-z0-9]/g, '-');
    const licenseKey = this.license.licenseKey.toLowerCase();
    return `pos-${clientName}-${licenseKey}`;
  }

  /**
   * One folder PER JOB (GENERATION_SPEED.md, Part 3): two requests for the same licence
   * used to share pos-<client>-<key> and the second deleted the first one's folder
   * (node_modules included) mid-build. The folder is free when nobody else uses it;
   * otherwise a suffixed one is taken. Each folder carries .generation-owner.json while
   * its job runs, and older folders of the same licence are removed only when their
   * owner is gone.
   */
  async initialize() {
    logger.info(`Initializing project: ${this.projectName}`);

    // Ensure base output directory exists
    if (!fs.existsSync(this.baseOutputPath)) {
      fs.mkdirSync(this.baseOutputPath, { recursive: true });
    }

    const base = this.projectName;
    for (let attempt = 0; ; attempt += 1) {
      const name = attempt === 0 ? base : `${base}-${attempt + 1}`;
      const candidate = path.join(this.baseOutputPath, name);
      if (fs.existsSync(candidate) && ownerAlive(candidate)) continue; // another job is using it
      this.projectName = name;
      this.projectPath = candidate;
      break;
    }
    // Clean up an existing (finished) project of the same name, and older folders of this
    // licence whose job is gone.
    if (fs.existsSync(this.projectPath)) {
      await this.cleanupExistingProject();
    }
    for (const entry of fs.readdirSync(this.baseOutputPath)) {
      if (entry === this.projectName || !entry.startsWith(`${base}-`) || !/^\d+$/.test(entry.slice(base.length + 1))) continue;
      const dir = path.join(this.baseOutputPath, entry);
      if (!ownerAlive(dir)) {
        try { safeRemove(dir, { root: this.baseOutputPath, retries: 5 }); } catch (error) { logger.warn(`Could not remove ${dir}: ${error.message}`); }
      }
    }
    fs.mkdirSync(this.projectPath, { recursive: true });
    fs.writeFileSync(path.join(this.projectPath, OWNER_FILE), JSON.stringify({ pid: process.pid, host: os.hostname(), since: Date.now() }));
    this.buildManager = new BuildSystemManager(this.projectPath);
    this.filePatcher = new FilePatcher(this.projectPath);

    return {
      projectName: this.projectName,
      projectPath: this.projectPath,
      baseOutputPath: this.baseOutputPath
    };
  }

  /** The job is over: the folder is no longer "in use". */
  release() {
    try { fs.unlinkSync(path.join(this.projectPath, OWNER_FILE)); } catch { /* gone */ }
  }

  async cleanupExistingProject() {
    logger.info('Cleaning up existing project directory');
    try {
      // Never through a junction or a symlink, and only inside the output folder.
      require('../safeRemove').safeRemove(this.projectPath, { root: this.baseOutputPath, retries: 5 });
    } catch (error) {
      logger.warn('Could not clean existing project directory:', error.message);
    }
  }

  async buildApplication() {
    logger.info('Building Electron application');
    
    // Apply file patches first
    await this.filePatcher.applyAllPatches();
    
    // Execute build process
    const buildStats = await this.buildManager.executeFullBuild();
    
    logger.info('Build completed successfully');
    return buildStats;
  }

  findExecutable() {
    return this.buildManager.findExecutable();
  }

  async cleanupBuildArtifacts() {
    logger.info('Cleaning up build artifacts to save space');
    await this.buildManager.cleanupBuildDirectories();
  }
}

module.exports = ProjectBuilder;
