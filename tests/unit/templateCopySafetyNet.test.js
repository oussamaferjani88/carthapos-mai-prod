/**
 * AssetManager.copyTemplate's safety net: after the copy, every template file that the
 * skip list does not exclude must exist in the generated folder, or generation fails
 * naming the missing files. Replaces the old hard-coded recovery lists.
 */

const { describe, it, beforeEach, afterEach, expect } = require('@jest/globals');
const fs = require('fs');
const os = require('os');
const path = require('path');

const AssetManager = require('../../backend/utils/generators/AssetManager');

describe('copyTemplate safety net', () => {
  let template;
  let project;

  const write = (relative, content = 'x') => {
    const full = path.join(template, relative);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  };

  function manager() {
    const instance = new AssetManager(project);
    instance.templatePath = template;
    return instance;
  }

  beforeEach(() => {
    template = fs.mkdtempSync(path.join(os.tmpdir(), 'safety-template-'));
    project = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'safety-project-')), 'pos');
    write('index.html');
    write('src/components/ui/dialog.jsx');
    write('src/vendor/pos-ui/widgets/variants/catalog.ts');
    // Intentionally skipped by the skip list: must never count as missing.
    write('npm-debug.log');
    write('src/.env');
    write('src/.DS_Store');
    write('node_modules/react/index.js');
    write('dist/index.html');
  });

  afterEach(() => {
    fs.rmSync(template, { recursive: true, force: true });
    fs.rmSync(path.dirname(project), { recursive: true, force: true });
  });

  it('passes when every non-skipped file was copied, ignoring the skipped ones', async () => {
    const instance = manager();
    await instance.copyTemplate();

    expect(instance.findMissingTemplateFiles()).toEqual([]);
    expect(fs.existsSync(path.join(project, 'npm-debug.log'))).toBe(false);
    expect(fs.existsSync(path.join(project, 'node_modules'))).toBe(false);
  });

  it('fails the generation and names the file a broken copy dropped', async () => {
    const instance = manager();
    const copy = instance.copyDirectoryRecursive.bind(instance);
    // Simulate a copy that loses one file, as the old '*.log' matcher did with catalog.ts.
    instance.copyDirectoryRecursive = async (source, destination) => {
      await copy(source, destination);
      if (source === template) fs.rmSync(path.join(project, 'src', 'vendor', 'pos-ui', 'widgets', 'variants', 'catalog.ts'));
    };

    await expect(instance.copyTemplate()).rejects.toThrow(
      /Template copy incomplete: 1 file\(s\) missing from .*: src\/vendor\/pos-ui\/widgets\/variants\/catalog\.ts$/
    );
  });

  it('lists several missing files, sorted', async () => {
    const instance = manager();
    fs.mkdirSync(project, { recursive: true });
    fs.writeFileSync(path.join(project, 'index.html'), 'x');

    expect(instance.findMissingTemplateFiles()).toEqual([
      'src/components/ui/dialog.jsx',
      'src/vendor/pos-ui/widgets/variants/catalog.ts'
    ]);
  });
});
