/**
 * @vitest-environment node
 *
 * This file runs in the `node` environment on purpose. It is the only builder test
 * that imports `vite`, and Vite needs Node's real `TextEncoder`/`Uint8Array`; under
 * the DOM environment those globals are polyfilled and Vite dies on its first
 * invariant check before a single assertion runs. Nothing here touches the DOM — it
 * reads config and, opt-in, an in-memory build.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { build, resolveConfig } from 'vite';

import { WIDGET_DEFINITIONS } from './registry';

/**
 * The dev gallery must not reach production.
 *
 * `gallery.html` sits at the frontend root so Vite can serve it as a second entry in
 * dev, and `widgets/gallery-entry.tsx` mounts the whole widget matrix there. Vite's
 * default build only takes `index.html`, so the gallery should be absent from
 * `dist/` — but "should be", by default, is not a guarantee. Adding a second entry
 * to `build.rollupOptions.input`, or a plugin that picks up root HTML files, would
 * silently ship a page that renders every widget with mock data to production users.
 *
 * These tests assert the SOURCE invariant (no build config references the gallery)
 * and, when `dist/` exists, the OUTPUT invariant.
 */

const ROOT = process.cwd();

/** Opt-in flag for the in-memory production build. See the test for why. */
const CHECK_BUILD = process.env['PB_BUILD_CHECK'] === '1';

/** Rollup's chunk shape, without depending on rollup's own types here. */
interface RollupOutputLike {
  readonly output?: readonly {
    readonly fileName: string;
    readonly code?: string;
    readonly source?: string;
  }[];
}

/** A chunk's text, whether it is a JS module or a CSS/asset emission. */
function readCode(chunk: { code?: string; source?: string }): string {
  return chunk.code ?? chunk.source ?? '';
}

function readIfPresent(path: string): string | null {
  return existsSync(path) ? readFileSync(path, 'utf8') : null;
}

describe('gallery stays out of the production bundle', () => {
  beforeAll(() => {
    // A skipped test that says nothing is indistinguishable from a passing one, and
    // the output invariant is the one assertion here that no source read can fully
    // replace. So the skip is announced rather than silent.
    if (!CHECK_BUILD) {
      console.warn(
        '[galleryExcluded] SKIPPED: the in-memory production build did not run. ' +
          'It asserts no gallery marker in the real bundle. Run it with ' +
          '`PB_BUILD_CHECK=1 npx vitest run src/features/pos-builder/widgets`.',
      );
    }
  });

  it('has no build config entry for the gallery page', () => {
    const configs = ['vite.config.ts', 'vite.config.js', 'vite.config.mts'];
    for (const name of configs) {
      const source = readIfPresent(join(ROOT, name));
      if (source === null) continue;
      // `gallery.html` must not appear as a rollup input.
      expect(source, `${name} references gallery.html`).not.toMatch(/gallery\.html/);
    }
  });

  it('is reachable only through its own entry script, not through index.html', () => {
    const indexHtml = readIfPresent(join(ROOT, 'index.html'));
    expect(indexHtml).not.toBeNull();
    expect(indexHtml!).not.toMatch(/gallery/);
  });

  it('mounts through gallery-entry, which the app entry does not import', () => {
    const galleryEntry = readIfPresent(
      join(ROOT, 'src/features/pos-builder/widgets/gallery-entry.tsx'),
    );
    expect(galleryEntry).not.toBeNull();

    // Nothing under `src/` outside the gallery may IMPORT the entry or the
    // component, or the matrix would be pulled into the app chunk through a
    // side-effect import. The two gallery files themselves are excluded: each
    // necessarily mentions the other.
    const galleryFiles = [
      join('widgets', 'gallery-entry.tsx'),
      join('widgets', 'WidgetGallery.tsx'),
    ];
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;
        if (/\.test\./.test(entry)) continue;
        if (galleryFiles.some((name) => full.endsWith(name))) continue;
        const source = readFileSync(full, 'utf8');
        if (/gallery-entry|WidgetGallery/.test(source)) {
          offenders.push(full.replace(ROOT, '.'));
        }
      }
    };
    walk(join(ROOT, 'src'));
    expect(offenders).toEqual([]);
  });

  it('does not resolve gallery.html to a rollup entry', async () => {
    // THE DETERMINISTIC FORM OF THE OUTPUT INVARIANT, and the one that cannot race.
    //
    // These two tests used to read the repository's own `dist/`, which is a SHARED,
    // CONCURRENTLY WRITTEN directory. A `vite build` running alongside the suite
    // rewrites it underneath the reader, and the scan then sees a half-written file:
    // the suite failed once with a gallery marker that was not in the finished build.
    // A test that fails on someone else's build schedule is a broken test, so the
    // shared directory is no longer read.
    //
    // What actually decides the outcome is the RESOLVED rollup input set, so that is
    // what is asserted here: load the project's real Vite config and check the entry
    // list Vite would build. No build, no disk, no shared state, and it catches the
    // exact regression the scan was written for — someone adding `gallery.html` to
    // `build.rollupOptions.input`, or a plugin that sweeps up root HTML files.
    // `resolveConfig` (not `loadConfig`, removed in Vite 6) loads the project's real
    // config and returns it fully resolved, which is what the build would use.
    const config = await resolveConfig({ mode: 'production' }, 'build');
    const input = config.build.rollupOptions?.input;

    if (input === undefined) {
      // Vite's default, which is what this project uses: the root `index.html` and
      // nothing else. A second HTML file in the root is invisible to the build unless
      // it is named as an input, so this is the state the gallery must stay in.
      expect(readFileSync(join(ROOT, 'index.html'), 'utf8')).not.toMatch(/gallery/i);
      return;
    }

    const entries = (Array.isArray(input) ? input : [input]).filter(
      (entry): entry is string => typeof entry === 'string',
    );
    expect(entries, 'no rollup input resolved').not.toHaveLength(0);
    for (const entry of entries) {
      expect(entry, `${entry} would ship the gallery`).not.toMatch(/gallery/i);
    }
  });

  it.runIf(CHECK_BUILD)('left no gallery marker in the built output', async () => {
    // The belt-and-braces check on real output, run IN MEMORY with `write: false`.
    // Nothing is written, so there is no directory to race on and nothing to clean
    // up, and the bundle is the one the project's own config produces.
    //
    // It is opt-in because a full app build does not belong in the default unit run
    // (it dominates the suite's wall clock and tests the bundler, not the gallery).
    // Run it with `PB_BUILD_CHECK=1 npx vitest run src/features/pos-builder/widgets`.
    const output = await build({ build: { write: false } });
    const outputs = (Array.isArray(output) ? output : [output]) as RollupOutputLike[];
    const emitted = outputs.flatMap((result) => result.output ?? []);

    const offenders = emitted
      .filter((chunk) => /pb-gallery|posBuilder\.gallery/.test(readCode(chunk)))
      .map((chunk) => chunk.fileName);
    expect(offenders).toEqual([]);

    // And the page itself must not be an emitted document.
    expect(emitted.map((chunk) => chunk.fileName)).not.toContain('gallery.html');
    // A whole app build, hence the timeout: the default 5s is not enough and a
    // timeout here would look like a gallery leak rather than a slow build.
  }, 180_000);
});

describe('the gallery still renders every widget in dev', () => {
  it('is wired to the same registry the canvas uses', () => {
    const gallery = readFileSync(
      join(ROOT, 'src/features/pos-builder/widgets/WidgetGallery.tsx'),
      'utf8',
    );
    expect(gallery).toMatch(/WIDGET_DEFINITIONS|widgetDefinition\(/);
    // Rendering from a hand-written list would mean the gallery could pass while a
    // newly registered widget was never looked at.
  });

  it('has a gallery document that parses against the contract', async () => {
    const { galleryDocument } = await import('./galleryDocument');
    const { layoutDocumentSchema } = await import('../contract/layoutDocument');
    expect(layoutDocumentSchema.safeParse(galleryDocument()).success).toBe(true);
  });

  it('registers a script for it in package.json', () => {
    const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };
    expect(pkg.scripts['dev:gallery']).toMatch(/gallery\.html/);
  });

  it('covers all twenty-eight widget types', () => {
    expect(WIDGET_DEFINITIONS).toHaveLength(28);
  });
});