const ProjectBuilder = require('./ProjectBuilder');
const ThemeCustomizer = require('./ThemeCustomizer');
const DependencyManager = require('./DependencyManager');
const AssetManager = require('./AssetManager');
const FilePatcher = require('./FilePatcher');
const BuildSystemManager = require('./BuildSystemManager');
const { validateLicense } = require('../config/license-validator');
const { createLogger } = require('../common/logger');
const perfLogger = require('./PerfLogger');

const logger = createLogger('POS Generator');

/**
 * The build-once cache (GENERATION_SPEED.md) is the DEFAULT for local builds since the
 * real runs passed with it (M7 43/43, M6 81/81 in cached mode). GENERATE_MODE=legacy (or
 * options.generateMode) brings back today's paths; an explicit useShellCache:false (the
 * portal's "force a fresh build") still runs the full build.
 */
const generateModeOf = (options) => String(options.generateMode || process.env.GENERATE_MODE || 'cached').toLowerCase();

/** Which build a generation runs: 'source' | 'cached' (build-once) | 'shell-cache' (legacy) | 'full'. */
function buildPathOf(options = {}) {
  if (options.skipBuild || options.fastMode) return 'source';
  if (generateModeOf(options) === 'cached' && options.useShellCache !== false) return 'cached';
  return options.useShellCache ? 'shell-cache' : 'full';
}

async function generatePOSApplication(license, outputPath = null, options = {}) {
  const generationId = `gen-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const licenseId = license?.id || 'unknown';
  const clientId = license?.clientId || license?.client?.id || 'unknown';
  // Every job has its own timing context (PerfLogger.runJob): concurrent jobs no longer
  // reset each other's steps.
  return perfLogger.runJob({ generationId, licenseId, clientId }, () =>
    runGeneration(license, outputPath, options, { generationId, licenseId, clientId }));
}

async function runGeneration(license, outputPath, options, { generationId, licenseId, clientId }) {
  const startAll = performance.now();
  const cachedMode = buildPathOf(options) === 'cached';
  let projectBuilder = null;

  perfLogger.initGeneration({
    generationId,
    licenseId,
    clientId
  });

  logger.info('Starting POS generation process with modular architecture');

  try {
    // 1. Validate license
    const validatedLicense = await perfLogger.measure(
      'Validate License',
      () => validateLicense(license)
    );

    // 2. Initialize project builder
    const { projectInfo } = await perfLogger.measure(
      'Create Output Directory',
      async () => {
        projectBuilder = new ProjectBuilder(validatedLicense, outputPath);
        const pi = await projectBuilder.initialize();
        return { projectInfo: pi };
      }
    );

    const projectPath = projectInfo.projectPath;
    const projectName = projectInfo.projectName;
    logger.info(`Project initialized at: ${projectPath}`);

    // Extract business name early for branding
    const businessName = validatedLicense.configuration?.businessName ||
                        validatedLicense.client?.name ||
                        'CarthaPos';

    // 3. Copy template and manage assets
    const assetManager = new AssetManager(projectPath);
    await perfLogger.measure(
      'Copy Template',
      () => assetManager.copyTemplate()
    );
    await perfLogger.measure(
      'Ensure Preload File',
      () => assetManager.ensurePreloadFile()
    );
    await perfLogger.measure(
      'Rename Electron Files',
      () => assetManager.renameElectronFiles()
    );
    await perfLogger.measure(
      'Create Config File',
      () => assetManager.createConfigFile(validatedLicense)
    );
    await perfLogger.measure(
      'Update Asset References',
      () => assetManager.updateAssetReferences(
        businessName,
        validatedLicense.configuration?.primaryColor || '#3B82F6',
        // The portal emits `logo` (a typed column); `businessLogo` is the legacy spelling.
        validatedLicense.configuration?.businessLogo || validatedLicense.configuration?.logo || null
      )
    );

    // 4. The modules written to app-config.json are the licence's, and only those
    //    (MODULES_AUDIT.md item 5). Feature flags used to add unsigned module names here,
    //    which a dev build then showed and a packaged one dropped; the signed licence is
    //    the only source now.
    const modulesToFilter = validatedLicense.modules || [];

    logger.info(`Final modules (${modulesToFilter.length})`);

    // 5. Install dependencies
    const dependencyManager = new DependencyManager(projectPath, validatedLicense);
    await perfLogger.measure(
      'Dependency Manager - Package JSON',
      () => dependencyManager.packageManager.updatePackageJson()
    );
    await perfLogger.measure(
      'Dependency Manager - Tailwind Dirs',
      () => dependencyManager.installTailwindDependencies()
    );
    await perfLogger.measure(
      'Dependency Manager - Config Files',
      () => dependencyManager.createConfigFiles()
    );

    if (options.skipNodeModulesInstall || options.fastMode || cachedMode) {
      logger.info('Skipping node_modules installation');
    } else {
      await perfLogger.measure(
        'Dependency Manager - Build Install',
        () => dependencyManager.buildManager.installDependencies()
      );
    }

    // 6. Theme customization (fully runtime-driven now; this just writes app-config.json)
    const themeCustomizer = new ThemeCustomizer(projectPath, validatedLicense);
    await perfLogger.measure(
      'Theme Customizer - App Config',
      () => themeCustomizer.updateAppConfig()
    );
    themeCustomizer.writeEmbeddedPublicKey();

    // 7. File patches
    const filePatcher = new FilePatcher(projectPath);

    await perfLogger.measure(
      'File Patcher - Remove Unnecessary',
      () => filePatcher.removeUnnecessaryFiles()
    );
    await perfLogger.measure(
      'File Patcher - Fix Electron',
      () => filePatcher.fixElectronFiles()
    );
    await perfLogger.measure(
      'File Patcher - PostCSS Config',
      () => filePatcher.ensurePostCSSConfig()
    );
    await perfLogger.measure(
      'File Patcher - Tailwind Config',
      () => filePatcher.ensureTailwindConfig()
    );
    await perfLogger.measure(
      'File Patcher - Fix Vite Config',
      () => filePatcher.fixViteConfig()
    );
    await perfLogger.measure(
      'File Patcher - Ensure Preload',
      () => filePatcher.ensurePreloadFile()
    );
    await perfLogger.measure(
      'File Patcher - Package JSON',
      () => filePatcher.patchPackageJSON(businessName)
    );

    // 8. Build application
    let buildStats = {};
    const buildManager = new BuildSystemManager(projectPath, {
      releaseBuild: options.releaseBuild === true
    });

    if (options.fastMode) {
      logger.info('FAST MODE: Skipping build step entirely');
      buildStats = { skipped: true, reason: 'Fast mode - source generation only' };
    } else if (options.skipBuild) {
      logger.info('Skipping local build step');
      buildStats = { skipped: true, reason: 'Build skipped' };
    } else if (cachedMode) {
      await perfLogger.measure(
        'Build Electron (build-once cache)',
        async () => {
          buildStats = await buildManager.executeCachedBuild();
        }
      );
    } else if (options.useShellCache) {
      await perfLogger.measure(
        'Build Electron (cached shell)',
        async () => {
          buildStats = await buildManager.executeFastBuild();
        }
      );
    } else {
      const buildTimings = {};
      await perfLogger.measure(
        'Build Electron',
        async () => {
          buildStats = await buildManager.executeFullBuild(buildTimings);
        }
      );
    }

    // Find executable
    const executablePath = options.skipBuild || options.fastMode
      ? null
      : buildManager.findExecutable();

    const totalMs = performance.now() - startAll;
    const timings = Object.fromEntries(
      perfLogger.steps.map(s => [
        s.name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''),
        Math.round(s.durationMs)
      ])
    );
    const result = {
      outputPath: projectPath,
      projectName,
      executablePath,
      buildStats,
      generationId,
      timings,
      // The ordered steps of THIS job (timings above is a name -> ms map).
      steps: perfLogger.steps.map(s => ({ name: s.name, durationMs: s.durationMs, status: s.status })),
      generateMode: cachedMode ? 'cached' : (options.useShellCache ? 'shell-cache' : (options.skipBuild || options.fastMode ? 'source' : 'full')),
      totalDurationMs: totalMs,
      timestamp: new Date().toISOString()
    };

    perfLogger.finishGeneration();
    if (projectBuilder) projectBuilder.release();

    logger.info('POS generation completed successfully');
    return result;

  } catch (error) {
    perfLogger.finishGeneration();
    if (projectBuilder) projectBuilder.release();
    logger.error('POS generation failed:', error);
    throw new Error(`Failed to generate POS application: ${error.message}`);
  }
}

async function getGenerationStats() {
  return {
    architecture: 'modular',
    components: [
      'ProjectBuilder', 'AssetManager', 'DependencyManager',
      'ThemeCustomizer', 'FilePatcher', 'BuildSystemManager'
    ],
    timestamp: new Date().toISOString()
  };
}

module.exports = {
  generatePOSApplication,
  buildPathOf,
  getGenerationStats
};
