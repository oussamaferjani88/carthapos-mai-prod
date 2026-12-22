import { describe, expect, it } from 'vitest';

import {
  createDocument,
  createPage,
  createPlacement,
  createTokens,
  createWidgetInstance,
} from './factory';
import { layoutDocumentSchema } from './layoutDocument';
import { VALID_TOKENS, validDocument } from '../test/fixtures';

describe('createTokens', () => {
  it('accepts canonical tokens', () => {
    const result = createTokens(VALID_TOKENS);

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.value).toEqual(VALID_TOKENS);
  });

  it('reports issues instead of throwing', () => {
    const result = createTokens({ color: {} });

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.issues.length).toBeGreaterThan(0);
  });
});

describe('createWidgetInstance', () => {
  it('accepts a minimal instance', () => {
    const result = createWidgetInstance({
      instanceId: 'kpi-1',
      type: 'kpi-tile',
      props: {},
    });

    expect(result.status).toBe('ok');
  });

  it('rejects an unknown widget type', () => {
    const result = createWidgetInstance({
      instanceId: 'kpi-1',
      type: 'not-a-widget',
      props: {},
    });

    expect(result.status).toBe('error');
  });
});

describe('createPlacement', () => {
  it('accepts a valid box', () => {
    const result = createPlacement({ instanceId: 'kpi-1', x: 0, y: 0, w: 3, h: 2 });

    expect(result.status).toBe('ok');
  });

  it('rejects a zero-width box', () => {
    const result = createPlacement({ instanceId: 'kpi-1', x: 0, y: 0, w: 0, h: 2 });

    expect(result.status).toBe('error');
  });
});

describe('createPage', () => {
  it('defaults every breakpoint to an empty placement list', () => {
    const result = createPage({ pageId: 'page-new', name: 'Nouvelle page' });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.value.placements).toEqual({ desktop: [], tablet: [], mobile: [] });
    expect(result.value.instances).toEqual([]);
  });

  it('omits requiresModule and allowedPages when not supplied', () => {
    const result = createPage({ pageId: 'page-new', name: 'Nouvelle page' });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.value.requiresModule).toBeUndefined();
    expect(result.value.allowedPages).toBeUndefined();
  });

  it('keeps them when supplied', () => {
    const result = createPage({
      pageId: 'page-sales',
      name: 'Ventes',
      requiresModule: 'sales',
      allowedPages: ['sales', 'takeaway'],
    });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.value.requiresModule).toBe('sales');
    expect(result.value.allowedPages).toEqual(['sales', 'takeaway']);
  });

  it('rejects a non-canonical requiresModule', () => {
    const result = createPage({
      pageId: 'page-sales',
      name: 'Ventes',
      requiresModule: 'checkout' as never,
    });

    expect(result.status).toBe('error');
  });
});

describe('createDocument', () => {
  const page = {
    pageId: 'page-sales',
    name: 'Ventes',
    instances: [],
    placements: { desktop: [], tablet: [], mobile: [] },
  };

  it('builds a schema-valid document', () => {
    const result = createDocument({
      tokens: VALID_TOKENS,
      pages: [page],
      activePageId: 'page-sales',
    });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(layoutDocumentSchema.safeParse(result.value).success).toBe(true);
    expect(result.value.schemaVersion).toBe(1);
    expect(result.value.defaultBreakpoint).toBe('desktop');
  });

  it('honours an explicit defaultBreakpoint', () => {
    const result = createDocument({
      tokens: VALID_TOKENS,
      pages: [page],
      activePageId: 'page-sales',
      defaultBreakpoint: 'mobile',
    });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.value.defaultBreakpoint).toBe('mobile');
  });

  it('rejects an invalid token group', () => {
    const result = createDocument({
      tokens: { color: {} },
      pages: [page],
      activePageId: 'page-sales',
    });

    expect(result.status).toBe('error');
  });

  it('rejects an empty page list', () => {
    const result = createDocument({
      tokens: VALID_TOKENS,
      pages: [],
      activePageId: 'page-sales',
    });

    expect(result.status).toBe('error');
  });

  it('rejects a malformed activePageId', () => {
    const result = createDocument({
      tokens: VALID_TOKENS,
      pages: [page],
      activePageId: 'Page Sales!',
    });

    expect(result.status).toBe('error');
  });

  it('produces a document identical to the fixture when given the same input', () => {
    const doc = validDocument();
    const result = createDocument({
      tokens: doc.tokens,
      pages: doc.pages,
      activePageId: doc.activePageId,
      defaultBreakpoint: doc.defaultBreakpoint,
    });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.value).toEqual(doc);
  });
});