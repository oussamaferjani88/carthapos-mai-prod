/**
 * Unit Tests for AssetManager.updateAssetReferences — the business logo.
 *
 * The portal emits the logo as `logo`, a `data:image/…;base64` URI
 * (frontend/src/features/pos-builder/utils/brandUpload.ts); the generator used to
 * pass only the legacy `businessLogo` and never used it. These tests run on a
 * real temp directory with a copy of the template's index.html.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AssetManager = require('../../backend/utils/generators/AssetManager');

// A 1×1 transparent PNG.
const PNG_DATA_URI = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

describe('AssetManager.updateAssetReferences', () => {
  let projectPath;

  beforeEach(() => {
    projectPath = fs.mkdtempSync(path.join(os.tmpdir(), 'asset-manager-'));
    fs.copyFileSync(
      path.join(__dirname, '..', '..', 'pos-template', 'index.html'),
      path.join(projectPath, 'index.html')
    );
  });

  afterEach(() => {
    fs.rmSync(projectPath, { recursive: true, force: true });
  });

  const html = () => fs.readFileSync(path.join(projectPath, 'index.html'), 'utf8');
  const iconLinks = () => html().match(/<link[^>]*rel="(?:alternate )?icon"[^>]*>/g);

  it('writes a data-URI logo to public/ and makes it the favicon', async () => {
    await new AssetManager(projectPath).updateAssetReferences('Le Gourmet', '#3B82F6', PNG_DATA_URI);

    const written = fs.readFileSync(path.join(projectPath, 'public', 'business-logo.png'));
    expect(written.equals(Buffer.from(PNG_DATA_URI.split(',')[1], 'base64'))).toBe(true);
    expect(iconLinks()).toEqual([
      '<link rel="icon" href="./business-logo.png" />',
      '<link rel="alternate icon" type="image/svg+xml" href="./favicon.svg" />'
    ]);
    expect(html()).toContain('<title>Le Gourmet</title>');
  });

  it('keeps the initials favicon when there is no logo', async () => {
    await new AssetManager(projectPath).updateAssetReferences('Le Gourmet', '#3B82F6', null);

    expect(fs.existsSync(path.join(projectPath, 'public', 'favicon.svg'))).toBe(true);
    expect(fs.existsSync(path.join(projectPath, 'public', 'business-logo.png'))).toBe(false);
    expect(iconLinks()).toEqual([
      '<link rel="icon" type="image/svg+xml" href="./favicon.svg" />',
      '<link rel="alternate icon" href="./favicon.ico" />'
    ]);
  });

  it('ignores a logo that is not an image data URI or an existing file', async () => {
    const manager = new AssetManager(projectPath);
    await manager.updateAssetReferences('Le Gourmet', '#3B82F6', 'data:text/html;base64,PHNjcmlwdD4=');

    expect(iconLinks()[0]).toBe('<link rel="icon" type="image/svg+xml" href="./favicon.svg" />');
  });

  it('ignores a logo larger than 1 MB', async () => {
    const huge = `data:image/png;base64,${Buffer.alloc(1024 * 1024 + 1).toString('base64')}`;
    await new AssetManager(projectPath).updateAssetReferences('Le Gourmet', '#3B82F6', huge);

    expect(fs.existsSync(path.join(projectPath, 'public', 'business-logo.png'))).toBe(false);
  });

  it('still copies a logo given as a file path', async () => {
    const logoPath = path.join(projectPath, 'my-logo.png');
    fs.writeFileSync(logoPath, Buffer.from(PNG_DATA_URI.split(',')[1], 'base64'));

    await new AssetManager(projectPath).updateAssetReferences('Le Gourmet', '#3B82F6', logoPath);

    expect(fs.existsSync(path.join(projectPath, 'public', 'business-logo.png'))).toBe(true);
    expect(iconLinks()[0]).toBe('<link rel="icon" href="./business-logo.png" />');
  });
});
