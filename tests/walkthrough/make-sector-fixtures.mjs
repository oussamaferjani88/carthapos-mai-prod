// Writes tests/walkthrough/fixtures/sector-<id>.json: for every sector of the module
// catalogue, the design a client gets when they open the editor and publish without
// changing anything (the sector's template + the pages its modules add), and the
// licence modules (mandatory + the sector's defaults).
//
// Built from the EDITOR's own code (frontend/src/features/pos-builder), bundled with
// esbuild, so the fixtures follow the editor. Re-run after changing a template:
//
//   node tests/walkthrough/make-sector-fixtures.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const require = createRequire(path.join(ROOT, 'pos-template', 'package.json'));
const esbuild = require('esbuild');
const BUILDER = path.join(ROOT, 'frontend', 'src', 'features', 'pos-builder');
const OUT = path.join(ROOT, 'tests', 'walkthrough', 'fixtures');

const entry = `
export { createEmptyDocument } from ${JSON.stringify(path.join(BUILDER, 'contract', 'emptyDocument.ts'))};
export { applyTemplate } from ${JSON.stringify(path.join(BUILDER, 'templates', 'sectorTemplates.ts'))};
export { withEnabledCatalogPages } from ${JSON.stringify(path.join(BUILDER, 'templates', 'pageCatalog.ts'))};
export { DESIGNS } from ${JSON.stringify(path.join(BUILDER, 'designs', 'registry.ts'))};
export { applyDesign } from ${JSON.stringify(path.join(BUILDER, 'designs', 'applyDesign.ts'))};
`;

const frontendAlias = {
  name: 'frontend-alias',
  setup(build) {
    build.onResolve({ filter: /^@\// }, (args) => build.resolve(`./${args.path.slice(2)}`, { resolveDir: path.join(ROOT, 'frontend', 'src'), kind: args.kind }));
  },
};

const bundle = path.join(OUT, '.editor-bundle.mjs');
fs.mkdirSync(OUT, { recursive: true });
await esbuild.build({
  stdin: { contents: entry, resolveDir: BUILDER, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundle,
  plugins: [frontendAlias],
  // UI code the document functions never run: kept out of the bundle.
  external: ['react', 'react-dom', 'react-i18next', 'i18next', 'lucide-react', 'sonner'],
  nodePaths: [path.join(ROOT, 'frontend', 'node_modules')],
  logLevel: 'error',
});
const editor = await import(pathToFileURL(bundle).href);
fs.rmSync(bundle);

const catalog = JSON.parse(fs.readFileSync(path.join(ROOT, 'backend', 'config', 'moduleCatalog.json'), 'utf8'));
const mandatory = catalog.modules.filter((module) => module.mandatory).map((module) => module.id);
for (const sector of catalog.sectors) {
  const modules = [...new Set([...mandatory, ...sector.modules])];
  const seeded = editor.applyTemplate(editor.createEmptyDocument(), sector.editorTemplate);
  const layoutDocument = editor.withEnabledCatalogPages(seeded, modules);
  const fixture = { sector: sector.id, editorTemplate: sector.editorTemplate, name: sector.name.fr, modules, layoutDocument };
  fs.writeFileSync(path.join(OUT, `sector-${sector.id}.json`), `${JSON.stringify(fixture, null, 2)}\n`);
  console.log(`${sector.id}: ${modules.join(', ')} | pages: ${layoutDocument.pages.map((page) => page.pageId).join(', ')}`);
}

// model-<id>.json: the café's design drawn in each of the editor's models (a model is a
// style: the colours stay the document's), for tests/walkthrough/models.test.jsx.
const cafe = catalog.sectors.find((sector) => sector.id === 'cafe');
const cafeModules = [...new Set([...mandatory, ...cafe.modules])];
const cafeDocument = editor.withEnabledCatalogPages(editor.applyTemplate(editor.createEmptyDocument(), cafe.editorTemplate), cafeModules);
for (const design of editor.DESIGNS) {
  const layoutDocument = editor.applyDesign(cafeDocument, design);
  fs.writeFileSync(path.join(OUT, `model-${design.id}.json`), `${JSON.stringify({ model: design.id, modules: cafeModules, layoutDocument }, null, 2)}\n`);
}
console.log(`models: ${editor.DESIGNS.map((design) => design.id).join(', ')}`);
