import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';

import { TOKEN_VARIABLE_NAMES } from './tokens';

/**
 * Forbidden-import guard.
 *
 * The builder's widget layer has to stay independent of three things, and none of
 * those separations can be reviewed by eye once there are 21 widgets:
 *
 *  1. THE LEGACY PREVIEW. `src/components/pos/preview` is the current, hand-rolled
 *     POS preview. A widget that imports a class or helper from it would inherit
 *     legacy behaviour — and its Tailwind classes, which are theme-scoped, not
 *     token-scoped — into a system whose entire point is that a token edit changes
 *     every surface at once.
 *
 *  2. A drag-and-drop grid library. Cards move inside their section (`store/sections.ts`),
 *     which no such library can express; one creeping back in would be a second owner of
 *     the geometry.
 *
 *  3. GLOBAL CSS SIDE EFFECTS. A widget must not import anything that writes to
 *     `:root`, `body`, or `document.documentElement`, and must not import the
 *     portal's theme applier — `tokenScoping.test.tsx` proves the behaviour, this
 *     proves the static import list.
 */

const BUILDERSRC = 'src/features/pos-builder';
const WIDGETS = join(BUILDERSRC, 'widgets');

const FORBIDDEN_SUBSTRINGS: ReadonlyArray<{ needle: string; why: string }> = [
  {
    needle: 'components/pos/preview',
    why: 'the legacy hand-rolled POS preview',
  },
  {
    needle: 'mapThemeForApplier',
    why: 'it writes CSS custom properties to :root, which would leak out of the frame',
  },
  {
    needle: 'POSGeneratorPage',
    why: 'the builder must not depend on the page that hosts it',
  },
  {
    needle: '@/i18n/locales',
    why: 'the builder ships its own posBuilder bundles; the global locale files are unchanged',
  },
];

/** Widget source files, excluding tests and the dev-only gallery. */
function widgetSources(): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(WIDGETS)) {
    if (!/\.(ts|tsx)$/.test(entry)) continue;
    if (/\.test\.(ts|tsx)$/.test(entry)) continue;
    if (entry === 'gallery-entry.tsx') continue;
    out.push(join(WIDGETS, entry));
  }
  return out.sort();
}

function read(path: string): string {
  return readFileSync(path, 'utf8');
}

/** Import specifiers only, so prose in a comment cannot trip the guard. */
function importSpecifiers(source: string): string[] {
  const out: string[] = [];
  const pattern = /(?:^|\n)\s*import\s+(?:[\s\S]*?)\s*from\s*['"]([^'"]+)['"]/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) out.push(match[1]!);
  const bare = /(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;
  while ((match = bare.exec(source)) !== null) out.push(match[1]!);
  return out;
}

describe('widget layer import hygiene', () => {
  const files = widgetSources();

  it('finds the widget sources it is meant to check', () => {
    // If this ever returns 0 the guard is silently passing.
    expect(files.length).toBeGreaterThanOrEqual(20);
  });

  it.each(FORBIDDEN_SUBSTRINGS)(
    'no widget imports $needle ($why)',
    ({ needle }) => {
      const offenders: string[] = [];
      for (const file of files) {
        for (const specifier of importSpecifiers(read(file))) {
          if (specifier.includes(needle)) {
            offenders.push(`${relative(BUILDERSRC, file).split(sep).join('/')} -> ${specifier}`);
          }
        }
      }
      expect(offenders, `forbidden import: ${needle}`).toEqual([]);
    },
  );

  it('never reaches outside the builder except for shadcn primitives', () => {
    const offenders: string[] = [];
    for (const file of files) {
      for (const specifier of importSpecifiers(read(file))) {
        if (specifier.startsWith('@/')) {
          // The `@/` alias points at the portal. Only shadcn primitives may be
          // used from it; anything else would couple the widget layer to the app.
          if (!specifier.startsWith('@/components/ui/')) {
            offenders.push(`${relative(BUILDERSRC, file)} -> ${specifier}`);
          }
          continue;
        }
        if (!specifier.startsWith('.')) continue; // a library
        const resolved = relative(BUILDERSRC, resolve(join(BUILDERSRC, 'widgets'), specifier));
        if (resolved.startsWith('..')) {
          offenders.push(`${relative(BUILDERSRC, file)} -> ${specifier}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it('lets no grid library own the geometry', () => {
    const offenders: string[] = [];
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        const full = join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;
        for (const specifier of importSpecifiers(read(full))) {
          if (specifier.includes('react-grid-layout')) {
            offenders.push(`${relative(BUILDERSRC, full).split(sep).join('/')} -> ${specifier}`);
          }
        }
      }
    };
    walk(BUILDERSRC);
    expect(offenders).toEqual([]);
  });

  it('keeps the canvas from reaching back into the widget layer for geometry', () => {
    // The canvas may import widgets (it renders them) and the library, but it must
    // not import a widget's internals. Rendering goes through `WidgetRenderer`
    // alone, so a direct widget import would mean two paths into a widget and a
    // second place for a widget's props plumbing to drift.
    //
    // `registry` is allowed, and is the one non-rendering exception: it is the
    // definition table (min/max/default sizes and module gating), i.e. DATA the
    // guardrails need, not a component. Without it, `evaluateDrop` would have to
    // read size limits off an existing placement, and a brand-new widget with no
    // placement yet would be droppable at any size.
    const ALLOWED = /widgets\/(WidgetRenderer|WidgetFrame|useMeasuredWidth|tokens|styles|registry|visibility)$/;
    const offenders: string[] = [];
    const canvasDir = join(BUILDERSRC, 'components', 'canvas');
    for (const entry of readdirSync(canvasDir)) {
      if (!/\.(ts|tsx)$/.test(entry) || /\.test\.(ts|tsx)$/.test(entry)) continue;
      for (const specifier of importSpecifiers(read(join(canvasDir, entry)))) {
        if (!specifier.includes('widgets/')) continue;
        if (ALLOWED.test(specifier)) continue;
        offenders.push(`${relative(BUILDERSRC, join(canvasDir, entry))} -> ${specifier}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('takes every colour from a token, never from a literal', () => {
    // Colours must come from `var(--pb-*)`. The one literal allowed is `#ffffff`:
    // the text colour on a primary / accent / status fill, which is white in both
    // palettes, so hardcoding it is correct and keeps the contrast predictable.
    //
    // `mockData.ts` is excluded because it holds DATA, not styles — order numbers
    // like `#1042` are hex-shaped but are not colours.
    const allowed = new Set(['#ffffff', '#FFFFFF']);
    const offenders: string[] = [];
    const components = files.filter(
      (file) => file.endsWith('.tsx') && !file.endsWith(join('widgets', 'tokens.ts')),
    );

    for (const file of components) {
      for (const colour of read(file).match(/#[0-9a-fA-F]{3,8}\b/g) ?? []) {
        if (!allowed.has(colour)) {
          offenders.push(`${relative(BUILDERSRC, file)}: ${colour}`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });

  it('only reads token variables the bag actually emits', () => {
    // A widget reading `var(--pb-dnager)` would render `unset` with no error, and
    // the layout would quietly lose its emphasis colours.
    // The last two exist only on a card given a colour of its own (styleOverrides.ts); each
    // is read with the theme's colour as its fallback.
    const emitted = new Set([...TOKEN_VARIABLE_NAMES, '--pb-fill', '--pb-on-fill']);
    const offenders: string[] = [];

    for (const file of files) {
      if (file.endsWith(join('widgets', 'tokens.ts'))) continue;
      for (const declaration of read(file).match(/var\((--pb-[a-z0-9-]+)/g) ?? []) {
        const name = declaration.slice(4);
        if (!emitted.has(name)) {
          offenders.push(`${relative(BUILDERSRC, file)}: var(${name}) is not emitted`);
        }
      }
    }

    expect(offenders).toEqual([]);
  });
});