// Writes tests/fixtures/publish-payload-<design>.json: the configuration the portal sends
// when a client applies a design to a new document and presses « Publier » (the flat legacy
// keys plus `layoutDocument`; persistence/PersistenceProvider.tsx `publish`).
//
// Built from the EDITOR's own code (frontend/src/features/pos-builder), bundled with
// esbuild, so the fixtures follow the editor. Re-run after changing a design:
//
//   node tests/fixtures/export-layout-fixture.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const OUT = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(OUT, '..', '..');
const esbuild = createRequire(path.join(ROOT, 'pos-template', 'package.json'))('esbuild');
const BUILDER = path.join(ROOT, 'frontend', 'src', 'features', 'pos-builder');
const from = (...parts) => JSON.stringify(path.join(BUILDER, ...parts));

const entry = `
export { createEmptyDocument } from ${from('contract', 'emptyDocument.ts')};
export { parseLayoutDocument } from ${from('contract', 'parse.ts')};
export { buildLegacyPayload } from ${from('contract', 'legacyAdapter.ts')};
export { DESIGNS } from ${from('designs', 'registry.ts')};
export { applyDesign } from ${from('designs', 'applyDesign.ts')};
`;

const bundle = path.join(OUT, '.editor-bundle.mjs');
await esbuild.build({
  stdin: { contents: entry, resolveDir: BUILDER, loader: 'ts' },
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: bundle,
  plugins: [{
    name: 'frontend-alias',
    setup(build) {
      build.onResolve({ filter: /^@\// }, (args) => build.resolve(`./${args.path.slice(2)}`, { resolveDir: path.join(ROOT, 'frontend', 'src'), kind: args.kind }));
    },
  }],
  // UI code the document functions never run: kept out of the bundle.
  external: ['react', 'react-dom', 'react-i18next', 'i18next', 'lucide-react', 'sonner'],
  nodePaths: [path.join(ROOT, 'frontend', 'node_modules')],
  logLevel: 'error',
});
const editor = await import(pathToFileURL(bundle).href);
fs.rmSync(bundle);

for (const design of editor.DESIGNS) {
  const parsed = editor.parseLayoutDocument(editor.applyDesign(editor.createEmptyDocument(), design));
  if (parsed.status === 'error') throw new Error(`${design.id}: ${parsed.stripped.join(', ')}`);
  const built = editor.buildLegacyPayload(parsed.document.tokens, { businessName: 'Café Tuiles' });
  if (built.status === 'error') throw new Error(`${design.id}: ${built.issues.join(', ')}`);
  const payload = { ...built.configuration, layoutDocument: parsed.document };
  fs.writeFileSync(path.join(OUT, `publish-payload-${design.id}.json`), `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`${design.id}: ${parsed.document.pages.map((page) => page.pageId).join(', ')}`);
}
