const express = require('express');
const fs = require('fs');
const { safeRemove } = require('../utils/safeRemove');
const path = require('path');
const { exec } = require('child_process');
const { promisify } = require('util');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const { PrismaClient } = require('@prisma/client');
const { generatePOSApplication } = require('../utils/pos-generator');
const BuildSystemManager = require('../utils/generators/BuildSystemManager');
const { createLogger } = require('../utils/common/logger');
const GitHubActionsService = require('../utils/githubActionsService');
const { resolveInside, posBaseDir, realBase } = require('../utils/safePath');
const { licenceForRequest, LICENCE_SELECT } = require('../utils/access');
const { signLink, verifyLink } = require('../services/signedLinks');
const posDelivery = require('../services/posDelivery');
const { installerFileName, licenceFileName } = require('../utils/businessFileName');
const router = express.Router();
const prisma = new PrismaClient();
const githubService = new GitHubActionsService();
const logger = createLogger('POS Routes');

const execAsync = promisify(exec);

// POST /api/pos/generate - Générer une application POS personnalisée
router.post('/generate', async (req, res) => {
  const perfTimings = {};
  const routeStart = performance.now();
  try {
    // The caller names a licence it may use (staff with pos.generate, or the client that owns
    // it). The output folder is never taken from the request: ProjectBuilder writes under
    // GENERATED_POS_PATH only.
    const access = await licenceForRequest(req, { licenceId: req.body && req.body.licenseId, permission: 'pos.generate', allowOwner: true });
    if (access.status) return res.status(access.status).json({ error: access.error });
    const licenseId = access.licence.id;
    const outputPath = undefined;

    // Récupérer la licence complète
    const tFetchLicense = performance.now();
    const license = await prisma.license.findUnique({
      where: { id: licenseId },
      include: {
        client: true,
        modules: {
          include: {
            module: true
          }
        },
        configuration: true
      }
    });
    perfTimings.route_fetchLicense = performance.now() - tFetchLicense;

    if (!license) {
      return res.status(404).json({ error: 'License not found' });
    }

    if (!license.isActive) {
      return res.status(400).json({ error: 'License is not active' });
    }

    // One installer for every client (services/posDelivery.js): nothing is built here. The
    // design is already saved on the licence; the POS receives it at activation with the
    // licence key. The licence is marked ready and its download is the generic installer.
    if (posDelivery.deliveryMode(license) === 'activation') {
      await prisma.license.update({
        where: { id: licenseId },
        data: { buildStatus: 'completed', buildProjectPath: null, buildProjectName: posDelivery.GENERIC_MARKER, buildRunId: null }
      });
      posDelivery.prepareLocalInstaller(); // background, LOCAL_BUILD only; never throws
      logger.info(`POS ready for activation (licence ${licenseId}) in ${(performance.now() - routeStart).toFixed(0)}ms`);
      return res.json({
        message: 'POS ready: download the installer and activate it with the licence key',
        delivery: 'activation',
        buildStatus: 'completed',
        licenseId,
        licenseKey: license.licenseKey,
        path: null,
        executablePath: null,
        projectName: posDelivery.GENERIC_MARKER,
        estimatedTime: '0 seconds'
      });
    }

    // Generation mode:
    // - LOCAL_BUILD=true => full local .exe build (unless fast mode is requested)
    // - LOCAL_BUILD=false => source generation only (build delegated externally)
    const localBuild = process.env.LOCAL_BUILD === 'true';
    const fastLocalGeneration = process.env.FAST_LOCAL_GENERATION === 'true' || req.body.fastMode === true;
    const skipBuild = !localBuild || fastLocalGeneration;
    // Reuse the cached, prebuilt Electron shell (see BuildSystemManager.ensureShellCache)
    // instead of a full vite build + electron-builder pack for every client - this is
    // what actually makes local builds fast. Explicitly pass useShellCache:false to force
    // a fully-fresh build (e.g. to verify pos-template changes landed correctly).
    const useShellCache = localBuild && !skipBuild && req.body.useShellCache !== false;
    const tGenerate = performance.now();
    const result = await generatePOSApplication(license, outputPath, {
      skipBuild,
      skipNodeModulesInstall: skipBuild || useShellCache,
      useShellCache,
      releaseBuild: localBuild ? (req.body.releaseBuild !== false) : (req.body.releaseBuild === true)
    });
    perfTimings.route_generatePOS = performance.now() - tGenerate;

    // Mettre à jour le productName et assurer le bon fichier main dans package.json avant la construction
    const tPostProcess = performance.now();
    const packageJsonPath = path.join(result.outputPath, 'package.json');
    
    if (fs.existsSync(packageJsonPath)) {
      const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
      packageJson.build.productName = licenceFileName(license);

      // IMPORTANT: s'assurer que l'app Electron démarre avec electron-modular.cjs (version refactorisée)
      // La version modulaire contient tous les handlers IPC organisés en composants séparés
      if (packageJson.main !== 'public/electron-modular.cjs') {
        packageJson.main = 'public/electron-modular.cjs';
      }

      fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));
    }

    // Build metadata
    const businessName = license.configuration?.businessName || license.client.name;
    const projectName = `pos-${businessName.toLowerCase().replace(/\s+/g, '-')}-${license.licenseKey.split('-')[1]}`;
    let localExecutablePath = result.executablePath || null;

    if (localBuild && localExecutablePath && fs.existsSync(localExecutablePath)) {
      const rootExePath = path.join(result.outputPath, path.basename(localExecutablePath));
      if (rootExePath !== localExecutablePath) {
        fs.copyFileSync(localExecutablePath, rootExePath);
        localExecutablePath = rootExePath;
      }

      safeRemove(path.join(result.outputPath, 'release'), { root: result.outputPath, retries: 5 });
    }

    // Save build metadata to database (best-effort, non-blocking)
    const tDbUpdate = performance.now();
    try {
      await prisma.license.update({
        where: { id: licenseId },
        data: {
          buildStatus: localBuild ? (skipBuild ? 'source_ready' : 'completed') : 'source_ready',
          buildProjectPath: result.outputPath,
          buildProjectName: projectName
        }
      });
    } catch (updateError) {
      logger.warn('Failed to save build metadata (non-fatal):', updateError.message);
    }
    perfTimings.route_dbUpdate = performance.now() - tDbUpdate;

    // Trigger GitHub Actions build if configured (fire-and-forget, never block response)
    const hasGitHubConfig = !!(process.env.GITHUB_TOKEN && process.env.GITHUB_OWNER && process.env.GITHUB_REPO);
    
    if (!localBuild && hasGitHubConfig) {
      // CRITICAL FIX: the workflow must build the backend's FULLY-CUSTOMIZED project
      // (selected modules, design/theme, patched productName), not a fresh copy of the
      // generic pos-template. Push the already-generated folder (result.outputPath) to a
      // short-lived dedicated branch, then dispatch the workflow to check out that branch
      // and build generated-pos/{projectName} straight from it (no robocopy re-templating).
      const branch = `pos-build/${projectName}`;
      githubService.pushProjectToBranch({
        localPath: result.outputPath,
        branch,
        targetDir: `generated-pos/${projectName}`
      }).then(async () => {
        logger.info(`Customized project pushed to branch ${branch}`);
        return githubService.triggerBuild({
          projectName,
          licenseKey: license.licenseKey,
          businessName,
          clientName: license.client.name,
          modules: license.modules.map(m => m.module?.code || m.name).join(','),
          theme: license.configuration?.theme || 'modern',
          branch
        });
      }).then(async (workflowRun) => {
        logger.info('GitHub Actions build triggered:', workflowRun?.id);
        try {
          await prisma.license.update({
            where: { id: licenseId },
            data: { buildStatus: 'building', buildRunId: String(workflowRun.id) }
          });
        } catch {}
      }).catch(err => {
        logger.warn('GitHub Actions push/trigger failed (non-fatal):', err.message);
      });
    } else if (!localBuild) {
      logger.info('GitHub Actions not configured — skipping CI build. Source files are ready.');
    }
    
    // Return success response immediately
    const routeTotalMs = performance.now() - routeStart;
    logger.info('\n══════════════════ ROUTE TIMING ══════════════════');
    const allTimings = { ...perfTimings, ...(result.timings || {}) };
    const timingEntries = Object.entries(allTimings)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k.padEnd(35)} ${v.toFixed(0)}ms`);
    timingEntries.forEach(t => logger.info(t));
    logger.info(`${'ROUTE TOTAL'.padEnd(35)} ${routeTotalMs.toFixed(0)}ms (${(routeTotalMs / 1000).toFixed(1)}s)`);
    logger.info('═══════════════════════════════════════════════════\n');
    const buildStatus = localBuild
      ? (skipBuild ? 'source_ready' : 'completed')
      : 'source_ready';

    res.json({
      message: skipBuild
        ? 'POS source generation completed'
        : 'POS generation started - build in progress',
      path: result.outputPath,
      executablePath: localBuild && !skipBuild ? localExecutablePath : null,
      projectName,
      licenseKey: license.licenseKey,
      buildStatus,
      licenseId,
      estimatedTime: localBuild
        ? (skipBuild ? '10-60 seconds' : (useShellCache ? '30-90 seconds' : '3-8 minutes'))
        : '10-60 seconds',
      note: localBuild
        ? (skipBuild
          ? 'Fast local source generation complete. Trigger installer build explicitly when needed.'
          : 'Local generation complete. Use executablePath or output path for testing.')
        : 'Source generation complete. Set up GitHub Actions or build locally to produce .exe.'
    });
    
  } catch (error) {
    console.error('Error generating POS application:', error);
    res.status(500).json({ 
      error: 'Failed to generate POS application',
      details: error.message
    });
  }
});

// GET /api/pos/build-status/:licenseId - Check GitHub Actions build status
router.get('/build-status/:licenseId', async (req, res) => {
  try {
    const access = await licenceForRequest(req, { licenceId: req.params.licenseId, permission: 'pos.view', allowOwner: true });
    if (access.status) return res.status(access.status).json({ error: access.error });
    const licenseId = access.licence.id;

    const license = await prisma.license.findUnique({
      where: { id: licenseId },
      select: {
        buildStatus: true,
        buildRunId: true,
        buildProjectPath: true,
        buildProjectName: true,
        licenseKey: true
      }
    });
    
    if (!license) {
      return res.status(404).json({ error: 'License not found' });
    }
    
    if (!license.buildRunId) {
      return res.json({ status: 'not_started' });
    }
    
    // Check GitHub Actions status
    const status = await githubService.getWorkflowStatus(license.buildRunId);
    
    if (status.status === 'completed' && status.conclusion === 'success') {
      // Mark as completed in database, but don't download here
      // Download happens on-demand in /download endpoint to save memory
      if (license.buildStatus !== 'completed') {
        await prisma.license.update({
          where: { id: licenseId },
          data: { buildStatus: 'completed' }
        });
        console.log(`✅ Build completed for workflow ${license.buildRunId}`);
      }
      
      return res.json({ status: 'completed', downloadPath: license.buildProjectPath });
    } else if (status.status === 'completed') {
      await prisma.license.update({
        where: { id: licenseId },
        data: { buildStatus: 'failed' }
      });
      return res.json({ status: 'failed', conclusion: status.conclusion });
    } else {
      return res.json({ status: 'building', progress: status.status });
    }
    
  } catch (error) {
    console.error('Error checking build status:', error);
    res.status(500).json({ error: 'Failed to check build status', details: error.message });
  }
});

// DELETE /api/pos/cleanup/:licenseId - Delete build artifacts to free space
router.delete('/cleanup/:licenseId', async (req, res) => {
  try {
    const access = await licenceForRequest(req, { licenceId: req.params.licenseId, permission: 'pos.build', allowOwner: false });
    if (access.status) return res.status(access.status).json({ error: access.error });
    const licenseId = access.licence.id;

    const license = await prisma.license.findUnique({
      where: { id: licenseId },
      select: {
        buildProjectPath: true,
        buildStatus: true
      }
    });

    if (!license) {
      return res.status(404).json({ error: 'License not found' });
    }

    // Only ever a folder strictly inside GENERATED_POS_PATH (links resolved).
    const projectDir = license.buildProjectPath ? resolveInside(posBaseDir(), license.buildProjectPath) : null;
    if (projectDir) {
      console.log(`🧹 Cleaning up build directory: ${projectDir}`);
      safeRemove(projectDir, { root: realBase(posBaseDir()), retries: 5 });
      
      await prisma.license.update({
        where: { id: licenseId },
        data: { 
          buildStatus: 'cleaned',
          buildProjectPath: null 
        }
      });
      
      return res.json({ message: 'Build artifacts cleaned up successfully' });
    } else {
      return res.json({ message: 'Nothing to clean up' });
    }

  } catch (error) {
    console.error('Error cleaning up build:', error);
    res.status(500).json({ error: 'Failed to cleanup build', details: error.message });
  }
});

// POST /api/pos/build - Builder une application POS existante
router.post('/build', async (req, res) => {
  try {
    // Staff only (pos.build). The project is the licence's own generated folder, resolved
    // inside GENERATED_POS_PATH; a body projectPath is only a lookup key, never a path.
    const access = await licenceForRequest(req, { licenceId: req.body && req.body.licenseId, legacyPath: req.body && req.body.projectPath, permission: 'pos.build', allowOwner: false });
    if (access.status) return res.status(access.status).json({ error: access.error });
    const { platform } = req.body;
    if (platform && !['win', 'mac', 'linux'].includes(platform)) {
      return res.status(400).json({ error: 'Unknown platform' });
    }
    const projectPath = access.licence.buildProjectPath ? resolveInside(posBaseDir(), access.licence.buildProjectPath) : null;
    if (!projectPath) {
      return res.status(404).json({ error: 'Project path not found' });
    }

    const packageJsonPath = path.join(projectPath, 'package.json');
    if (!fs.existsSync(packageJsonPath)) {
      return res.status(400).json({ error: 'Invalid POS project - package.json not found' });
    }

    // Installer les dépendances si nécessaire
    const nodeModulesPath = path.join(projectPath, 'node_modules');
    if (!fs.existsSync(nodeModulesPath)) {
      console.log('Installing dependencies...');
      await execAsync('npm ci --legacy-peer-deps', { cwd: projectPath });
    }

    // Builder l'application avec forçage de la création de l'installateur
    let buildCommand;
    if (platform === 'win') {
      buildCommand = 'npm run build && npx electron-builder --win --publish=never';
    } else {
      buildCommand = platform ? `npm run build:${platform}` : 'npm run build && npx electron-builder --publish=never';
    }
    
    console.log(`Building POS application with command: ${buildCommand}`);
    
    const { stdout, stderr } = await execAsync(buildCommand, { 
      cwd: projectPath,
      maxBuffer: 1024 * 1024 * 10 // 10MB buffer
    });

    console.log('Build stdout:', stdout);
    if (stderr) console.log('Build stderr:', stderr);

    // Trouver le chemin de l'installateur généré
    const distPath = path.join(projectPath, 'dist');
    let executablePath = null;

    if (fs.existsSync(distPath)) {
      const distContents = fs.readdirSync(distPath);
      console.log('Dist folder contents:', distContents);
      
      // Look for installer files (Setup.exe, etc.)
      const installerFile = distContents.find(file => {
        const fileName = file.toLowerCase();
        return fileName.endsWith('.exe') && (
          fileName.includes('setup') ||
          fileName.includes('install') ||
          fileName.includes('installer')
        );
      });
      
      if (installerFile) {
        executablePath = path.join(distPath, installerFile);
        console.log('Found installer:', executablePath);
      } else {
        console.log('No installer found in dist folder, contents:', distContents);
        
        // Fallback: check for any .exe file that's not in win-unpacked
        const exeFile = distContents.find(file => file.endsWith('.exe'));
        if (exeFile) {
          executablePath = path.join(distPath, exeFile);
          console.log('Found .exe file:', executablePath);
        }
      }
    }

    res.json({
      message: 'POS application built successfully',
      projectPath,
      executablePath,
      buildOutput: stdout,
      buildErrors: stderr
    });
  } catch (error) {
    console.error('Error building POS application:', error);
    res.status(500).json({ 
      error: 'Failed to build POS application',
      details: error.message
    });
  }
});

// GET /api/pos/templates - Récupérer les templates POS disponibles
router.get('/templates', async (req, res) => {
  try {
    const templatesPath = path.join(__dirname, '..', '..', 'pos-template');
    
    if (!fs.existsSync(templatesPath)) {
      return res.status(404).json({ error: 'POS templates not found' });
    }

    const templates = [];
    const templateDirs = fs.readdirSync(templatesPath);

    for (const dir of templateDirs) {
      const templatePath = path.join(templatesPath, dir);
      const templateConfigPath = path.join(templatePath, 'template.json');
      
      if (fs.existsSync(templateConfigPath)) {
        try {
          const templateConfig = JSON.parse(fs.readFileSync(templateConfigPath, 'utf8'));
          const { path: _ignored, ...publicConfig } = templateConfig;
          templates.push({
            id: dir,
            ...publicConfig
          });
        } catch (parseError) {
          console.error(`Error parsing template config for ${dir}:`, parseError);
        }
      }
    }

    res.json({ templates });
  } catch (error) {
    console.error('Error fetching POS templates:', error);
    res.status(500).json({ error: 'Failed to fetch POS templates' });
  }
});



router.get('/download', async (req, res) => {
  // The caller names a LICENCE it may use (?licenseId=, or the portal's legacy ?path=, which
  // is only compared with the licence's stored buildProjectPath). The folder served and
  // later deleted is that licence's own, resolved strictly inside GENERATED_POS_PATH with
  // links followed. Anything else: 404. Nothing from the request reaches the filesystem.
  const access = await licenceForRequest(req, { licenceId: req.query.licenseId, legacyPath: req.query.path, permission: 'pos.view', allowOwner: true });
  if (access.status) return res.status(access.status).json({ error: access.error });
  return serveProjectDownload(req, res, access.licence);
});

// GET /api/pos/download-url?licenseId= — a link a browser can follow without a header
// (the portal's token is not sent on a navigation). Sign-in and licence ownership are
// checked here; the link names that licence's installer only and expires in 5 minutes
// (services/signedLinks.js).
router.get('/download-url', async (req, res) => {
  const access = await licenceForRequest(req, { licenceId: req.query.licenseId, permission: 'pos.view', allowOwner: true });
  if (access.status) return res.status(access.status).json({ error: access.error });
  // Local generic installer not built yet: say so here, where the portal shows the message
  // (a navigation to the signed link would only show the browser a JSON error).
  if (posDelivery.isGenericDelivery(access.licence) && !posDelivery.externalInstallerUrl() && !posDelivery.localInstaller()) {
    posDelivery.prepareLocalInstaller();
    return res.status(503).json({
      error: "L'installateur est en cours de préparation. Réessayez dans quelques minutes.",
      code: 'INSTALLER_PREPARING'
    });
  }
  const { token, expiresAt } = signLink('pos-installer', access.licence.id);
  return res.json({ success: true, data: { url: `/api/pos/download/signed?dl=${encodeURIComponent(token)}`, expiresAt } });
});

// GET /api/pos/download/signed?dl= — public route: the signed link IS the authorisation.
// Bad, tampered, expired or other-kind links: 401. Streams the file (res.download).
router.get('/download/signed', async (req, res) => {
  const licenceId = verifyLink('pos-installer', req.query.dl);
  if (!licenceId) return res.status(401).json({ error: 'Invalid or expired download link.', code: 'LINK_INVALID' });
  const licence = await prisma.license.findUnique({ where: { id: licenceId }, select: LICENCE_SELECT });
  if (!licence) return res.status(404).json({ error: 'License not found' });
  res.setHeader('Cache-Control', 'no-store');
  return serveProjectDownload(req, res, licence);
});

/** The name a licence's installer is downloaded under: carthapos-<business>.exe. */
async function installerNameOf(licenceId) {
  const licence = await prisma.license.findUnique({
    where: { id: licenceId },
    select: { client: { select: { name: true } }, configuration: { select: { businessName: true } } }
  });
  return installerFileName(licenceFileName(licence));
}

/**
 * The generic installer: the same file for every client, given under the client's own name.
 * That name is not decoration: the installer reads it to choose its folder and to keep two
 * shops apart on one PC (pos-template/nsis-installer.nsh). So a published installer is
 * streamed through here; a redirect would hand it out under the published name.
 * Local: from the build cache; not built yet: 503 while it is built in the background.
 */
async function serveGenericInstaller(req, res, licenceId) {
  const fileName = await installerNameOf(licenceId);
  res.setHeader('Cache-Control', 'no-store');
  const published = posDelivery.externalInstallerUrl();
  if (published) {
    try {
      const upstream = await fetch(published, { method: req.method === 'HEAD' ? 'HEAD' : 'GET' });
      if (!upstream.ok) throw new Error(`HTTP ${upstream.status}`);
      res.attachment(fileName);
      res.setHeader('Content-Type', 'application/octet-stream');
      const size = upstream.headers.get('content-length');
      if (size && !upstream.headers.get('content-encoding')) res.setHeader('Content-Length', size);
      if (req.method === 'HEAD' || !upstream.body) return res.end();
      return await pipeline(Readable.fromWeb(upstream.body), res);
    } catch (error) {
      logger.error(`published installer not served: ${error.message}`);
      if (res.headersSent) return res.destroy();
      res.removeHeader('Content-Disposition');
      return res.status(502).json({ error: "L'installateur n'est pas disponible pour le moment. Réessayez dans quelques minutes.", code: 'INSTALLER_UNAVAILABLE' });
    }
  }
  const installer = posDelivery.localInstaller();
  if (!installer) {
    posDelivery.prepareLocalInstaller();
    return res.status(503).json({
      error: "L'installateur est en cours de préparation. Réessayez dans quelques minutes.",
      code: 'INSTALLER_PREPARING'
    });
  }
  return res.download(installer.path, fileName);
}

/**
 * Serve the generated POS of an AUTHORISED licence (the caller checked access): the
 * installer (streamed), or the source zip on Render. Recovery from GitHub when the local
 * folder is gone.
 */
async function serveProjectDownload(req, res, authorizedLicence) {
  if (posDelivery.isGenericDelivery(authorizedLicence)) return serveGenericInstaller(req, res, authorizedLicence.id);
  const requestedPath = authorizedLicence.buildProjectPath
    ? resolveInside(posBaseDir(), authorizedLicence.buildProjectPath, { mustExist: false })
    : null;
  if (!requestedPath) {
    return res.status(404).json({ error: 'No generated POS for this licence' });
  }
  const licenseIdParam = authorizedLicence.id;
  // Set when the recovery branch re-fetches + extracts a fresh artifact; may
  // differ from `requestedPath`, so track it for cleanup after a successful serve.
  let recoveredPath = null;

  // Clean the local project directory after a successful download. This is the
  // disk-space-heavy part (node_modules, dist/release output, .exe). The
  // database record is intentionally left untouched — buildStatus/buildRunId/
  // buildProjectPath/buildProjectName stay 'completed', so the very next
  // download for this license re-triggers the "path missing -> recover from
  // GitHub" logic at the top of this route. Failures are non-fatal: the
  // response was already sent to the browser by the time this runs.
  const cleanupProjectDirs = () => {
    const toDelete = [...new Set([requestedPath, recoveredPath].filter(Boolean))];
    for (const dir of toDelete) {
      // Re-check at deletion time: only a folder strictly inside the base, links resolved.
      const inside = resolveInside(posBaseDir(), dir);
      if (!inside) continue;
      try {
        safeRemove(inside, { root: realBase(posBaseDir()), retries: 5 });
        console.log(`🧹 Cleaned up project directory after download: ${dir}`);
      } catch (cleanupError) {
        console.warn(`⚠️ Cleanup failed for ${dir} (non-fatal): ${cleanupError.message}`);
      }
    }
  };

  logger.info(`[DOWNLOAD] Requested path: ${requestedPath}, License ID: ${licenseIdParam}`);

  // RECOVERY LOGIC: Check database first if file is missing (e.g. after server restart)
  if (!fs.existsSync(requestedPath)) {
    try {
      logger.info(`🔍 Path missing: ${requestedPath}. Attempting recovery from DB...`);
      
      const license = authorizedLicence;

      if (license && license.buildRunId && license.buildStatus === 'completed') {
        // We have a license pointing to this path. Check GitHub.
        logger.info(`Found license with runId: ${license.buildRunId}, checking GitHub...`);
        
        try {
          const status = await githubService.getWorkflowStatus(license.buildRunId);
          
          if (status.status === 'completed' && status.conclusion === 'success') {
            logger.info('✅ Found valid build on GitHub. Restoring artifacts...');
            
            // Use the actual path from database if available
            const actualPath = requestedPath;
            
            // Use stored project name from database
            const projectName = license.buildProjectName || path.basename(actualPath);
            const artifactName = `${projectName}-installer`;
            
            logger.info(`Attempting to download artifact: ${artifactName}`);
            
            const artifactZip = await githubService.downloadArtifactFromRun(license.buildRunId, artifactName);
            
            // Save to temp file
            const tempZipPath = path.join(actualPath, 'temp-artifact.zip');
            fs.mkdirSync(actualPath, { recursive: true });
            fs.writeFileSync(tempZipPath, Buffer.from(artifactZip));
            
            // Extract using streaming (memory efficient)
            const unzipper = require('unzipper');
            const distFolder = path.join(actualPath, 'dist');
            fs.mkdirSync(distFolder, { recursive: true });
            
            let exeFound = false;
            const extractionPromises = [];
            await fs.createReadStream(tempZipPath)
              .pipe(unzipper.Parse())
              .on('entry', (entry) => {
                const fileName = entry.path;
                if (fileName.endsWith('.exe') && !fileName.includes('win-unpacked')) {
                  const exePath = path.join(distFolder, path.basename(fileName));
                  const ws = fs.createWriteStream(exePath);
                  entry.pipe(ws);
                  // CRITICAL: collect the write-completion promise. unzipper.Parse()
                  // does NOT wait for downstream write streams to flush, so without
                  // this the .exe can be truncated/half-written when we serve it,
                  // producing NSIS "installer integrity check failed".
                  extractionPromises.push(new Promise((resolve, reject) => {
                    ws.on('finish', resolve);
                    ws.on('error', reject);
                  }));
                  exeFound = true;
                } else {
                  entry.autodrain();
                }
              })
              .promise();

            await Promise.all(extractionPromises);

            // Cleanup temp file
            fs.unlinkSync(tempZipPath);
            
            if (exeFound) {
              logger.info(`💾 Recovered .exe successfully`);
              // Track where the recovered artifact was extracted so the post-
              // download cleanup (below) can remove it, even if it differs from
              // `requestedPath`. The DB record stays untouched.
              recoveredPath = actualPath;
              // File restored! Code will continue below to serve it.
            } else {
               throw new Error('No .exe in artifact');
            }
          } else {
            logger.warn(`Build not successful: ${status.status} / ${status.conclusion}`);
            return res.status(404).json({ 
              error: 'Build not completed successfully', 
              path: requestedPath,
              buildStatus: status.status,
              buildConclusion: status.conclusion
            });
          }
        } catch (recoveryError) {
          logger.error('Recovery failed:', recoveryError.message);
          return res.status(404).json({ 
            error: 'Path not found and recovery failed', 
            path: requestedPath,
            details: recoveryError.message
          });
        }
      } else {
        logger.warn(`No valid license found for path: ${requestedPath}`);
        
        return res.status(404).json({ error: 'Path not found - no valid build record' });
      }
    } catch (dbError) {
      logger.error('Error during recovery check:', dbError);
      return res.status(404).json({ 
        error: 'Path not found', 
        path: requestedPath,
        details: dbError.message
      });
    }
  }

  // Check if there's a pending build for this path (Normal flow)
  try {
    const license = authorizedLicence;
    
    // Check if .exe file already exists in dist/ folder
    const distFolder = path.join(requestedPath, 'dist');
    const distExists = fs.existsSync(distFolder);
    let exeExists = false;
    
    if (distExists) {
      const distContents = fs.readdirSync(distFolder);
      exeExists = distContents.some(file => file.endsWith('.exe'));
      logger.info(`📂 Checked dist/ folder: ${exeExists ? 'Found .exe' : 'No .exe found'}`);
    }
    
    // Download artifact if build is completed but .exe file doesn't exist yet
    if (license && license.buildRunId && (license.buildStatus === 'building' || license.buildStatus === 'completed') && !exeExists) {
      logger.info(`🔍 Build status: ${license.buildStatus}, checking GitHub Actions...`);
      
      // Check if build has completed on GitHub Actions
      const status = await githubService.getWorkflowStatus(license.buildRunId);
      
      if (status.status === 'completed' && status.conclusion === 'success') {
        logger.info('✅ Build completed on GitHub! Downloading artifact now...');
        
        // Download and extract .exe using stored project name
        const projectName = license.buildProjectName || path.basename(requestedPath);
        const artifactName = `${projectName}-installer`;
        
        logger.info(`📥 Attempting to download artifact: ${artifactName}`);
        
        try {
          const artifactZip = await githubService.downloadArtifactFromRun(license.buildRunId, artifactName);
          
          // Save artifact to temp file
          const tempZipPath = path.join(requestedPath, 'temp-artifact.zip');
          fs.writeFileSync(tempZipPath, Buffer.from(artifactZip));
          logger.info(`💾 Artifact saved to temp file: ${tempZipPath}`);
          
          // Extract using streaming (memory efficient - doesn't load entire zip)
          const unzipper = require('unzipper');
          fs.mkdirSync(distFolder, { recursive: true });
          
          let exeFound = false;
          const extractionPromises = [];
          await fs.createReadStream(tempZipPath)
            .pipe(unzipper.Parse())
            .on('entry', (entry) => {
              const fileName = entry.path;
              if (fileName.endsWith('.exe') && !fileName.includes('win-unpacked')) {
                const exePath = path.join(distFolder, path.basename(fileName));
                const ws = fs.createWriteStream(exePath);
                entry.pipe(ws);
                // CRITICAL: wait for the write stream to fully flush & close before
                // serving, otherwise the .exe is served truncated -> NSIS integrity error.
                extractionPromises.push(new Promise((resolve, reject) => {
                  ws.on('finish', resolve);
                  ws.on('error', reject);
                }));
                exeFound = true;
                logger.info(`💾 Extracting .exe: ${path.basename(fileName)}`);
              } else {
                entry.autodrain();
              }
            })
            .promise();

          // Wait for every extracted .exe to be fully written before deleting the zip
          // and serving the file — prevents truncated/damaged installers.
          await Promise.all(extractionPromises);
          
          // Delete temp zip file
          fs.unlinkSync(tempZipPath);
          logger.info(`🗑️ Temp file deleted`);
          
          if (exeFound) {
            await prisma.license.update({
              where: { id: license.id },
              data: { buildStatus: 'completed' }
            });
            
            logger.info(`✅ .exe extraction complete`);
            // Continue to download logic below
          } else {
            logger.error('❌ No .exe file found in artifact zip');
            return res.status(500).json({ 
              error: 'Build completed but no .exe found in artifact',
              artifactName: artifactName
            });
          }
        } catch (dlError) {
          logger.error('Error downloading artifact on-demand:', dlError);
          
          // Cleanup temp file if exists
          const tempZipPath = path.join(requestedPath, 'temp-artifact.zip');
          if (fs.existsSync(tempZipPath)) {
            fs.unlinkSync(tempZipPath);
            logger.info('🗑️ Cleaned up temp file after error');
          }
          
          return res.status(500).json({ 
            error: 'Failed to download artifact from GitHub',
            details: dlError.message,
            artifactName: artifactName
          });
        }
      } else if (status.status !== 'completed') {
        // Return 202 for both HEAD and GET requests (HEAD won't send body)
        return res.status(202)
          .set('X-Build-Status', status.status)
          .json({ 
            error: 'Build still in progress',
            buildStatus: status.status,
            message: 'Please wait a few more minutes and try again'
          });
      }
    }
  } catch (error) {
    logger.error('Error checking build status:', error);
  }

  const stats = fs.statSync(requestedPath);
  let installerPath = null;
  const searchedPaths = [];

  // If it's a file, use it directly
  if (stats.isFile()) {
    installerPath = requestedPath;
  } else if (stats.isDirectory()) {
    // Search in multiple possible locations for the installer
    const searchLocations = [
      requestedPath,                          // Root project directory (local build prefers this)
      path.join(requestedPath, 'dist'),      // Check dist/ (GitHub Actions saves here)
      path.join(requestedPath, 'release'),
      path.join(requestedPath, 'out'),
      path.join(requestedPath, 'build')
    ];

    for (const searchPath of searchLocations) {
      searchedPaths.push(searchPath);
      
      if (fs.existsSync(searchPath)) {
        const contents = fs.readdirSync(searchPath);
        
        logger.info(`🔍 Searching in ${searchPath}, found: ${contents.join(', ')}`);
        
        // Look for installer files with common patterns
        const installerFile = contents.find(file => {
          const fileName = file.toLowerCase();
          return fileName.endsWith('.exe') && (
            fileName.includes('setup') ||
            fileName.includes('install') ||
            fileName.includes('installer') ||
            fileName.includes('-win') ||
            fileName.includes('windows')
          );
        });
        
        if (installerFile) {
          installerPath = path.join(searchPath, installerFile);

          // If installer is in release/dist during local build, copy to root for direct download
          if (process.env.LOCAL_BUILD === 'true' && searchPath !== requestedPath) {
            const rootExePath = path.join(requestedPath, path.basename(installerFile));
            if (!fs.existsSync(rootExePath)) {
              fs.copyFileSync(installerPath, rootExePath);
            }
            if (searchPath.endsWith(path.sep + 'release')) {
              safeRemove(searchPath, { root: requestedPath, retries: 5 });
            }
            installerPath = rootExePath;
          }

          logger.info(`✅ Found installer: ${installerPath}`);
          break;
        }
        
        // Fallback: look for any .exe file that's not in win-unpacked
        if (!installerPath) {
          const exeFile = contents.find(file => 
            file.endsWith('.exe') && !searchPath.includes('win-unpacked')
          );
          if (exeFile) {
            installerPath = path.join(searchPath, exeFile);

            if (process.env.LOCAL_BUILD === 'true' && searchPath !== requestedPath) {
              const rootExePath = path.join(requestedPath, path.basename(exeFile));
              if (!fs.existsSync(rootExePath)) {
                fs.copyFileSync(installerPath, rootExePath);
              }
              if (searchPath.endsWith(path.sep + 'release')) {
                safeRemove(searchPath, { root: requestedPath, retries: 5 });
              }
              installerPath = rootExePath;
            }

            logger.info(`✅ Found .exe: ${installerPath}`);
            break;
          }
        }
      }
    }
    
    if (!installerPath) {
      const localBuild = process.env.LOCAL_BUILD === 'true';

      if (localBuild) {
        logger.warn('LOCAL_BUILD is enabled but no installer was found. Skipping download-time rebuild to avoid long duplicate builds.');
      }

      if (!installerPath) {
        const fastLocalGeneration = process.env.FAST_LOCAL_GENERATION === 'true';
        // On Linux (Render), .exe can't be built - offer source code instead
        logger.info('No .exe installer found - checking for dist/ folder (Linux build)');

        const distPath = path.join(requestedPath, 'dist');
        if (fs.existsSync(distPath) && !process.env.LOCAL_BUILD) {
          logger.info('Found dist/ folder - creating source code zip for download');

          // Create a zip of the project for user to build locally on Windows
          const archiver = require('archiver');
          const projectName = path.basename(requestedPath);
          const zipFileName = `${projectName}-source.zip`;

          res.setHeader('Content-Disposition', `attachment; filename="${zipFileName}"`);
          res.setHeader('Content-Type', 'application/zip');

          const archive = archiver('zip', { zlib: { level: 9 } });

          archive.on('error', (err) => {
            logger.error('Zip creation error:', err);
            if (!res.headersSent) {
              res.status(500).json({ error: 'Error creating zip file' });
            }
          });

          archive.pipe(res);

          // Add all project files except node_modules (too large)
          archive.glob('**/*', {
            cwd: requestedPath,
            ignore: ['node_modules/**', '.git/**', 'release/**']
          });

          archive.finalize();

          logger.info(`📦 Downloading source code: ${zipFileName}`);
          return; // Exit early
        }

        const errorResponse = {
          error: 'No installer file found in the project directory',
          path: requestedPath,
          searchedPaths: searchedPaths,
          suggestion: localBuild
            ? (fastLocalGeneration
              ? 'Fast local generation mode is enabled (source-only). To build installer: disable FAST_LOCAL_GENERATION and regenerate.'
              : 'The build process did not produce an installer .exe file. This usually means the build failed. Regenerating will retry the build with the latest fixes.')
            : 'Windows .exe can only be built on Windows. Download source code and run "npm run build:electron" on Windows.',
          action: localBuild ? 'REGENERATE' : 'DOWNLOAD_SOURCE'
        };
        
        logger.warn('Download failed - installer not found:', errorResponse);
        return res.status(404).json(errorResponse);
      }
    }
  }

  if (!installerPath || !fs.existsSync(installerPath)) {
    return res.status(404).json({ 
      error: 'Installer file not found',
      requestedPath,
      resolvedPath: installerPath,
      searchedPaths: searchedPaths
    });
  }

  // Set proper headers for installer download
  const fileName = path.basename(installerPath);
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);
  res.setHeader('Content-Type', 'application/octet-stream');

  console.log(`📦 Downloading installer: ${installerPath}`);
  console.log(`📁 File size: ${fs.statSync(installerPath).size} bytes`);

  // Download the installer file
  res.download(installerPath, fileName, (err) => {
    if (err) {
      console.error('Download error:', err);
      if (!res.headersSent) {
        res.status(500).json({ error: 'Error downloading installer' });
      }
    } else {
      console.log(`✅ Successfully downloaded: ${fileName}`);
      // Free disk space now that the installer reached the browser. The DB is
      // left untouched so the recovery path can re-serve this on the next
      // request if needed (buildStatus stays 'completed'). A HEAD request (the portal
      // checks availability with one) sends no body: nothing is cleaned then.
      if (req.method === 'GET') cleanupProjectDirs();
    }
  });
}

// GET /api/pos/sectors - Récupérer les secteurs d'activité disponibles
// From the module catalogue (backend/config/moduleCatalog.json): `defaultModules` is the
// sector preset as catalogue ids (the mandatory set, the sector's modules and their
// dependencies); `editorTemplate` is the editor's sector template for that trade.
router.get('/sectors', (req, res) => {
  const catalog = require('../utils/moduleCatalog');
  const sectors = catalog.SECTORS.map((sector) => ({
    id: sector.id,
    name: sector.name.fr,
    nameEn: sector.name.en,
    description: sector.description.fr,
    descriptionEn: sector.description.en,
    defaultModules: catalog.sectorPreset(sector.id),
    editorTemplate: sector.editorTemplate,
    icon: sector.icon
  }));

  res.json({ sectors });
});

module.exports = router;

