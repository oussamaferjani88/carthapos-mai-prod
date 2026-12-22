const path = require('path');
const fs = require('fs');

/**
 * Where BI files live on disk: uploaded ZIPs, wizard previews, legacy CSVs.
 *
 * Default: backend/uploads (as before). BI_STORAGE_DIR moves it elsewhere — a persistent
 * disk in production, a temp folder for tests. These files hold client data: they are
 * never served statically, only through authenticated, ownership-checked routes.
 */
const BI_STORAGE_ROOT = process.env.BI_STORAGE_DIR
  ? path.resolve(process.env.BI_STORAGE_DIR)
  : path.join(__dirname, '..', 'uploads');

function biStorageDir(name) {
  const dir = path.join(BI_STORAGE_ROOT, name);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

module.exports = { BI_STORAGE_ROOT, biStorageDir };
