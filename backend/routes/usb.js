const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');
const { promisify } = require('util');
const { requireUser } = require('../middleware/session');
const { hasPermission } = require('../utils/access');
const router = express.Router();

// USB tooling acts on the SERVER's own drives (the admin's machine when LOCAL_BUILD runs
// there). Staff only, by permission. The target of a read or write is never a path from the
// request: it must be the root of a removable drive the server detects itself, and the file
// written is always `license.key` with content the server signs for that licence.
function staffPermission(key) {
  return [requireUser, async (req, res, next) => {
    try {
      if (await hasPermission(req.user, key)) return next();
      return res.status(403).json({ error: 'Access denied. Insufficient permissions.', code: 'INSUFFICIENT_PERMISSIONS', requiredPermission: key });
    } catch (err) { return next(err); }
  }];
}

// Tests replace the detector (NODE_ENV=test only); production always asks the OS.
let driveDetector = null;
function setDriveDetectorForTests(fn) {
  if (process.env.NODE_ENV !== 'test') throw new Error('setDriveDetectorForTests is for tests only');
  driveDetector = fn;
}
async function detectedDrives() {
  return driveDetector ? driveDetector() : detectUSBDrives();
}
const normRoot = (p) => {
  const r = path.resolve(String(p));
  const withSep = r.endsWith(path.sep) ? r : r + path.sep;
  return process.platform === 'win32' ? withSep.toLowerCase() : withSep;
};
/** The detected drive whose root equals `requested` exactly, or null. */
async function allowedDrive(requested) {
  if (!requested || typeof requested !== 'string' || requested.includes('\0')) return null;
  const want = normRoot(requested);
  const drives = await detectedDrives();
  return drives.find((d) => d && d.type === 'removable' && normRoot(d.path) === want) || null;
}

const execAsync = promisify(exec);

function deviceIdOf(pnpDeviceId, serial) {
  const material = `${pnpDeviceId || ''}|${serial || ''}`.trim();
  if (!material || material === '|') return null;
  return crypto.createHash('sha256').update(material, 'utf8').digest('hex').substring(0, 32);
}

// GET /api/usb/drives - Détecter les clés USB disponibles
// (admin sessions need `usb.view`)
router.get('/drives', ...staffPermission('usb.view'), async (req, res) => {
  try {
    const drives = await detectedDrives();
    res.json({ drives });
  } catch (error) {
    console.error('Error detecting USB drives:', error);
    res.status(500).json({ error: 'Failed to detect USB drives' });
  }
});

// POST /api/usb/write-license - Écrire le fichier de licence sur la clé USB
// (admin sessions need `usb.write`)
router.post('/write-license', ...staffPermission('usb.write'), async (req, res) => {
  try {
    const { drivePath, licenseKey, licenseId } = req.body || {};

    if (!drivePath || (!licenseKey && !licenseId)) {
      return res.status(400).json({
        error: 'Drive path and licence (licenseKey or licenseId) are required'
      });
    }

    const drive = await allowedDrive(drivePath);
    if (!drive) {
      return res.status(404).json({ error: 'USB drive not found' });
    }

    // The content is signed here for that licence; a body licenseContent is ignored.
    const { PrismaClient } = require('@prisma/client');
    const db = new PrismaClient();
    const licence = await db.license.findFirst({
      where: licenseId ? { id: String(licenseId) } : { licenseKey: String(licenseKey) },
      select: { id: true },
    });
    await db.$disconnect();
    if (!licence) return res.status(404).json({ error: 'License not found' });
    const licenseService = require('../src/services/licenseService');
    const file = await licenseService.generateLicenseFile(licence.id, {});

    const licenseFilePath = path.join(drive.path, 'license.key');
    try {
      fs.writeFileSync(licenseFilePath, file.content, 'utf8');
      return res.json({ message: 'License file written successfully', path: licenseFilePath });
    } catch (writeError) {
      console.error('Error writing license file:', writeError);
      return res.status(500).json({ error: 'Failed to write license file to USB drive' });
    }
  } catch (error) {
    console.error('Error writing license to USB:', error);
    res.status(500).json({ error: 'Failed to write license to USB drive' });
  }
});

// GET /api/usb/verify-license/:drivePath - Vérifier la licence sur une clé USB
// (admin sessions need `usb.view`)
router.get('/verify-license/:drivePath(*)', ...staffPermission('usb.view'), async (req, res) => {
  try {
    const drive = await allowedDrive(req.params.drivePath);
    if (!drive) {
      return res.status(404).json({ error: 'License file not found on USB drive' });
    }
    const licenseFilePath = path.join(drive.path, 'license.key');

    if (!fs.existsSync(licenseFilePath)) {
      return res.status(404).json({ error: 'License file not found on USB drive' });
    }

    const licenseContent = fs.readFileSync(licenseFilePath, 'utf8');
    
    res.json({ 
      message: 'License file found',
      content: licenseContent,
      path: licenseFilePath
    });
  } catch (error) {
    console.error('Error verifying license on USB:', error);
    res.status(500).json({ error: 'Failed to verify license on USB drive' });
  }
});

// Fonction pour détecter les clés USB
async function detectUSBDrives() {
  const drives = [];

  try {
    if (process.platform === 'win32') {
      // PowerShell CIM: USB disks + mount points + PNP device IDs + serial numbers.
      // Mirrors the POS-side USBIdentityProvider.cjs so the backend can compute
      // the same stable deviceId that the Electron app will use for binding.
      const psScript = `
        $disks = Get-CimInstance Win32_DiskDrive | Where-Object { $_.InterfaceType -eq 'USB' }
        $diskToPart = @{}
        Get-CimInstance Win32_DiskDriveToDiskPartition | ForEach-Object { $diskToPart[$_.Dependent.DeviceID] = $_.Antecedent.DeviceID }
        $partToLogical = @{}
        Get-CimInstance Win32_LogicalDiskToPartition | ForEach-Object { $partToLogical[$_.Dependent.DeviceID] = $_.Antecedent.DeviceID }
        $out = @()
        foreach ($d in $disks) {
          $letters = @()
          foreach ($part in $diskToPart.Keys) {
            foreach ($lp in $partToLogical.Keys) {
              if ($partToLogical[$lp] -eq $part -and $lp -match '^\\\\\\\\.\\\\[A-Z]:$') {
                $letters += ($lp -replace '^\\\\\\\\.\\\\','')
              }
            }
          }
          foreach ($l in $letters) {
            $out += [PSCustomObject]@{
              Path = $l
              PNPDeviceId = $d.PNPDeviceID
              Serial = $d.SerialNumber.Trim()
              SizeBytes = $d.Size
            }
          }
        }
        $out | ConvertTo-Json -Compress
      `;
      const { stdout } = await execAsync(
        `powershell.exe -NoProfile -NonInteractive -Command "${psScript.replace(/"/g, '\\"')}"`
      );

      if (stdout.trim()) {
        let parsed;
        try { parsed = JSON.parse(stdout); } catch (e) { parsed = []; }
        const list = Array.isArray(parsed) ? parsed : [parsed];

        for (const d of list) {
          if (!d || !d.Path) continue;
          const pnp = d.PNPDeviceId || '';
          const serial = (d.Serial || '').trim();
          const drivePath = /^[A-Za-z]:$/.test(d.Path) ? `${d.Path}\\` : d.Path;
          drives.push({
            path: drivePath,
            driveLetter: d.Path,
            label: `USB Drive (${d.Path})`,
            serial,
            pnpDeviceId: pnp,
            deviceId: deviceIdOf(pnp, serial),
            size: d.SizeBytes || 0,
            freeSpace: 0,
            type: 'removable'
          });
        }
      }
    } else {
      // Linux/macOS - vérifier les points de montage communs
      const mountPoints = ['/media', '/mnt', '/Volumes'];

      for (const mountPoint of mountPoints) {
        if (fs.existsSync(mountPoint)) {
          const subdirs = fs.readdirSync(mountPoint);

          for (const subdir of subdirs) {
            const fullPath = path.join(mountPoint, subdir);

            try {
              const stats = fs.statSync(fullPath);
              if (stats.isDirectory()) {
                try {
                  const { stdout } = await execAsync(`df "${fullPath}" | tail -1`);
                  const parts = stdout.trim().split(/\s+/);

                  if (parts.length >= 4) {
                    const size = parseInt(parts[1]) * 1024;
                    const available = parseInt(parts[3]) * 1024;

                    drives.push({
                      path: fullPath,
                      label: `USB Drive (${subdir})`,
                      deviceId: deviceIdOf(fullPath, null),
                      size,
                      freeSpace: available,
                      type: 'removable'
                    });
                  }
                } catch (dfError) {
                  drives.push({
                    path: fullPath,
                    label: `USB Drive (${subdir})`,
                    deviceId: deviceIdOf(fullPath, null),
                    size: 0,
                    freeSpace: 0,
                    type: 'removable'
                  });
                }
              }
            } catch (statError) {
              continue;
            }
          }
        }
      }
    }
  } catch (error) {
    console.error('Error detecting USB drives:', error);
  }

  return drives;
}

module.exports = router;
module.exports.setDriveDetectorForTests = setDriveDetectorForTests;
module.exports.allowedDrive = allowedDrive;

