import { describe, expect, it } from 'vitest';

import {
  BREAKPOINT_COLUMNS,
  BREAKPOINTS,
  DEFAULT_BREAKPOINT,
  breakpointForWidth,
  columnsFor,
  isBreakpoint,
} from './breakpoints';
import { layoutDocumentSchema } from './layoutDocument';
import { validDocument, VALID_TOKENS } from '../test/fixtures';

describe('breakpoints', () => {
  it('has three breakpoints', () => {
    expect(BREAKPOINTS).toEqual(['desktop', 'tablet', 'mobile']);
  });

  it('uses the 12-column grid on desktop', () => {
    expect(BREAKPOINT_COLUMNS.desktop).toBe(12);
    expect(DEFAULT_BREAKPOINT).toBe('desktop');
  });

  it.each([
    ['desktop', 12],
    ['tablet', 8],
    ['mobile', 4],
  ] as const)('reports %s as %i columns', (breakpoint, expected) => {
    expect(columnsFor(breakpoint)).toBe(expected);
  });

  it.each([
    [1600, 'desktop'],
    [1280, 'desktop'],
    [1024, 'desktop'],
    [768, 'desktop'],
    [767, 'tablet'],
    [600, 'tablet'],
    [599, 'mobile'],
    [0, 'mobile'],
  ] as const)('maps width %i to %s', (width, expected) => {
    expect(breakpointForWidth(width)).toBe(expected);
  });

  it.each([['desktop'], ['tablet'], ['mobile']])(
    'recognises %s as a breakpoint',
    (value) => {
      expect(isBreakpoint(value)).toBe(true);
    },
  );

  it.each([['lg'], ['Desktop'], [''], [null], [12]])(
    'rejects %s as a breakpoint',
    (value) => {
      expect(isBreakpoint(value)).toBe(false);
    },
  );
});

describe('layoutDocumentSchema', () => {
  it('accepts the canonical fixture', () => {
    expect(layoutDocumentSchema.safeParse(validDocument()).success).toBe(true);
  });

  it('defaults defaultBreakpoint to desktop when absent', () => {
    const doc = { ...validDocument() } as Record<string, unknown>;
    delete doc.defaultBreakpoint;

    const parsed = layoutDocumentSchema.safeParse(doc);

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.defaultBreakpoint).toBe(DEFAULT_BREAKPOINT);
  });

  it('requires at least one page', () => {
    expect(layoutDocumentSchema.safeParse({ ...validDocument(), pages: [] }).success).toBe(
      false,
    );
  });

  it.each([[-1], [1.5], ['desktop']])(
    'rejects the fractional or negative placement coordinate %s',
    (x) => {
      const doc = validDocument();
      const page = doc.pages[0];
      if (!page) throw new Error('fixture must have a page');
      const placement = page.placements.desktop[0];
      if (!placement) throw new Error('fixture must have a placement');

      const result = layoutDocumentSchema.safeParse({
        ...doc,
        pages: [
          {
            ...page,
            placements: {
              ...page.placements,
              desktop: [{ ...placement, x }],
            },
          },
        ],
      });

      expect(result.success).toBe(false);
    },
  );

  it.each([[0], [-2], [1.5]])('rejects the invalid placement width %s', (w) => {
    const doc = validDocument();
    const page = doc.pages[0];
    if (!page) throw new Error('fixture must have a page');
    const placement = page.placements.desktop[0];
    if (!placement) throw new Error('fixture must have a placement');

    const result = layoutDocumentSchema.safeParse({
      ...doc,
      pages: [
        {
          ...page,
          placements: {
            ...page.placements,
            desktop: [{ ...placement, w }],
          },
        },
      ],
    });

    expect(result.success).toBe(false);
  });

  it('keeps the placements of each breakpoint independent', () => {
    const doc = validDocument();
    const page = doc.pages[0];
    if (!page) throw new Error('fixture must have a page');
    const placement = page.placements.desktop[0];
    if (!placement) throw new Error('fixture must have a placement');

    const withMobile = {
      ...doc,
      pages: [
        {
          ...page,
          placements: {
            ...page.placements,
            mobile: [{ ...placement, x: 0, y: 0, w: 4, h: 4 }],
          },
        },
      ],
    };

    const parsed = layoutDocumentSchema.safeParse(withMobile);

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    const parsedPage = parsed.data.pages[0];
    if (!parsedPage) throw new Error('parsed document must have a page');
    expect(parsedPage.placements.mobile).toHaveLength(1);
    expect(parsedPage.placements.desktop[0]?.x).toBe(8);
  });

  it('constrains allowedPages to canonical nav ids', () => {
    const doc = validDocument();
    const page = doc.pages[0];
    if (!page) throw new Error('fixture must have a page');

    expect(
      layoutDocumentSchema.safeParse({
        ...doc,
        pages: [{ ...page, allowedPages: ['sales', 'customers'] }],
      }).success,
    ).toBe(true);

    expect(
      layoutDocumentSchema.safeParse({
        ...doc,
        pages: [{ ...page, allowedPages: ['not-a-page'] }],
      }).success,
    ).toBe(false);
  });

  it.each([['customCSS'], ['maxWidth'], ['spacingScale'], ['posConfigVersion']])(
    'strips the non-contract key %s instead of carrying it into the document',
    (key) => {
      const doc = validDocument();
      const result = layoutDocumentSchema.safeParse({ ...doc, [key]: 'anything' });

      // Unknown keys are stripped, not rejected, so a client with an extra key
      // keeps their layout. The point is that `customCSS` has no home in the
      // document: the builder's posture is "no client-authored code", and
      // strip-means-inert is what guarantees it.
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(Object.keys(result.data)).not.toContain(key);
    },
  );

  it('carries tokens through unchanged', () => {
    const parsed = layoutDocumentSchema.safeParse(validDocument());

    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.tokens).toEqual(VALID_TOKENS);
  });
});