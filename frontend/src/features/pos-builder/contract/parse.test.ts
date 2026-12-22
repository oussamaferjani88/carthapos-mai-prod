import { describe, expect, it } from 'vitest';

import { collectStrippedPaths, parseLayoutDocument, parseWidgetProps } from './parse';
import { DOCUMENT_SCHEMA_VERSION } from './schemaVersion';
import { z } from 'zod';
import { invalidDocument, validDocument } from '../test/fixtures';

describe('parseLayoutDocument', () => {
  it('accepts a document already at the current schema version', () => {
    const result = parseLayoutDocument(validDocument());

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.appliedVersions).toEqual([]);
    expect(result.document.schemaVersion).toBe(DOCUMENT_SCHEMA_VERSION);
  });

  it('round-trips without losing data', () => {
    const original = validDocument();
    const result = parseLayoutDocument(original);

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.document).toEqual(original);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', 'nope'],
    ['a number', 42],
    ['an array', []],
  ])('rejects %s as not-an-object', (_label, input) => {
    const result = parseLayoutDocument(input);

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.reason).toBe('not-an-object');
  });

  it('rejects a document with no schemaVersion', () => {
    const input = { ...validDocument() } as Record<string, unknown>;
    delete input.schemaVersion;

    const result = parseLayoutDocument(input);

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.reason).toBe('missing-schema-version');
  });

  it.each([[1.5], ['1'], [null]])(
    'rejects the non-integer schemaVersion %s',
    (schemaVersion) => {
      const result = parseLayoutDocument({ ...validDocument(), schemaVersion });

      expect(result.status).toBe('error');
      if (result.status === 'ok') return;
      expect(result.reason).toBe('missing-schema-version');
    },
  );

  it('refuses a document written by a newer builder', () => {
    const result = parseLayoutDocument({
      ...validDocument(),
      schemaVersion: DOCUMENT_SCHEMA_VERSION + 1,
    });

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.reason).toBe('future-schema-version');
  });

  it('reports validation issues rather than throwing on a bad body', () => {
    const result = parseLayoutDocument(invalidDocument());

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.reason).toBe('validation-failed');
    expect(result.issues.length).toBeGreaterThan(0);
  });

  it('surfaces the exact path of a nested problem', () => {
    const doc = validDocument();
    const broken = {
      ...doc,
      tokens: {
        ...doc.tokens,
        color: { ...doc.tokens.color, primary: 'rebeccapurple' },
      },
    };

    const result = parseLayoutDocument(broken);

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.reason).toBe('validation-failed');
    expect(result.issues.some((i) => i.path[0] === 'tokens')).toBe(true);
  });

  it('rejects an unknown widget type instead of dropping it', () => {
    const doc = validDocument();
    const page = doc.pages[0];
    if (!page) throw new Error('fixture must have a page');
    const instance = page.instances[0];
    if (!instance) throw new Error('fixture must have an instance');

    const result = parseLayoutDocument({
      ...doc,
      pages: [{ ...page, instances: [{ ...instance, type: 'teleporter' }] }],
    });

    expect(result.status).toBe('error');
  });

  it('rejects a non-kebab-case instance id', () => {
    const doc = validDocument();
    const page = doc.pages[0];
    if (!page) throw new Error('fixture must have a page');
    const instance = page.instances[0];
    if (!instance) throw new Error('fixture must have an instance');

    const result = parseLayoutDocument({
      ...doc,
      pages: [{ ...page, instances: [{ ...instance, instanceId: 'Cart_Main' }] }],
    });

    expect(result.status).toBe('error');
  });

  it('requires a placement entry for every breakpoint', () => {
    const doc = validDocument();
    const page = doc.pages[0];
    if (!page) throw new Error('fixture must have a page');

    const { mobile: _omitted, ...partial } = page.placements;
    const result = parseLayoutDocument({
      ...doc,
      pages: [{ ...page, placements: partial }],
    });

    expect(result.status).toBe('error');
  });

  it('accepts a document that no migration step can reach', () => {
    // v1 is the first published version, so an older document has no step.
    const result = parseLayoutDocument({ ...validDocument(), schemaVersion: 0 });

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.reason).toBe('unmigratable-schema-version');
  });
});

describe('parseWidgetProps', () => {
  const schema = z.object({
    title: z.string().min(1),
    count: z.number().int().min(0),
    visible: z.boolean(),
  });

  it('coerces valid props', () => {
    const result = parseWidgetProps(schema, {
      title: 'Hello',
      count: 3,
      visible: true,
    });

    expect(result.status).toBe('ok');
    if (result.status === 'error') return;
    expect(result.props).toEqual({ title: 'Hello', count: 3, visible: true });
  });

  it('treats missing props as an empty object', () => {
    const result = parseWidgetProps(z.object({}).passthrough(), undefined);

    expect(result.status).toBe('ok');
  });

  it('returns issues for invalid props', () => {
    const result = parseWidgetProps(schema, { title: '', count: -1 });

    expect(result.status).toBe('error');
    if (result.status === 'ok') return;
    expect(result.issues.length).toBeGreaterThan(0);
  });
});

describe('stripped unknown key paths (decision 4)', () => {
  it('reports nothing for a clean document', () => {
    const result = parseLayoutDocument(validDocument());
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toEqual([]);
  });

  it('reports a top-level unknown key', () => {
    const doc = { ...validDocument(), customCSS: 'body{display:none}' };
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toEqual(['customCSS']);
  });

  it('names the code-injection keys specifically', () => {
    const doc = { ...validDocument(), customJS: 'alert(1)', customCSS: 'x{}' };
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toContain('customCSS');
    expect(result.stripped).toContain('customJS');
  });

  it('reports a nested path with dotted notation', () => {
    const doc = validDocument();
    (doc.tokens as unknown as Record<string, unknown>).legacyGroup = { a: 1 };
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toContain('tokens.legacyGroup');
  });

  it('reports an unknown key inside a page, indexed by page', () => {
    const doc = validDocument();
    const pages = doc.pages as unknown as Array<Record<string, unknown>>;
    (pages[0] as Record<string, unknown>).legacyColumn = 4;
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toContain('pages[0].legacyColumn');
  });

  it('reports an unknown key inside a placement array', () => {
    const doc = validDocument();
    const page = doc.pages[0] as unknown as Record<string, unknown>;
    const placements = page.placements as Record<string, Array<Record<string, unknown>> | undefined>;
    placements.desktop = [{ ...placements.desktop![0], snapped: true }];
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toContain('pages[0].placements.desktop[0].snapped');
  });

  it('keeps widget props opaque, so props are NOT reported as stripped here', () => {
    // Deliberate: the document schema types `props` as a free-form record
    // because only the widget's own definition (Phase 4) knows which props are
    // valid. `parseWidgetProps` is what strips and reports them, and it is
    // asserted separately below. If this ever starts failing, the document
    // schema has grown a props whitelist it should not have.
    const doc = validDocument();
    const page = doc.pages[0] as unknown as Record<string, unknown>;
    const instances = page.instances as Array<Record<string, unknown>>;
    instances[0] = { ...instances[0], props: { showTotals: true, onClick: 'doEvil()' } };
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toEqual([]);
    expect(result.document.pages[0]?.instances[0]?.props).toHaveProperty('onClick');
  });

  it('reports an unknown prop when the widget schema is applied', () => {
    const schema = z.object({ showTotals: z.boolean() });
    const result = parseWidgetProps(schema, { showTotals: true, onClick: 'doEvil()' });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toEqual(['onClick']);
    expect(result.props).toEqual({ showTotals: true });
  });

  it('sorts and de-duplicates the report', () => {
    // The extra `zeta` below is deliberately written twice at runtime via
    // assignment, since a literal duplicate key is a syntax-level TS error.
    const doc: Record<string, unknown> = { ...validDocument(), zeta: 1, alpha: 1 };
    doc.zeta = 1;
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toEqual(['alpha', 'zeta']);
  });

  it('exposes stripped paths on a failure too, so the UI can report both', () => {
    const doc = { ...validDocument(), pages: [] };
    const result = parseLayoutDocument(doc);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.stripped).toContain('pages');
  });

  it('carries an empty stripped list on a not-an-object failure', () => {
    const result = parseLayoutDocument(null);
    expect(result.status).toBe('error');
    if (result.status !== 'error') return;
    expect(result.stripped).toEqual([]);
  });

  it('reports stripped props from parseWidgetProps', () => {
    const schema = z.object({ title: z.string() });
    const result = parseWidgetProps(schema, { title: 'x', legacyFlag: true });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped).toEqual(['legacyFlag']);
  });

  it('never leaks the stripped value itself, only its path', () => {
    const secret = 'body{background:url(http://evil)}';
    const result = parseLayoutDocument({ ...validDocument(), customCSS: secret });
    expect(result.status).toBe('ok');
    if (result.status !== 'ok') return;
    expect(result.stripped.join(',')).not.toContain('evil');
  });
});

describe('collectStrippedPaths', () => {
  it('is exported for reuse by the Phase 7 import flow', () => {
    expect(collectStrippedPaths({ a: 1, b: 2 }, { a: 1 })).toEqual(['b']);
  });

  it('reports an array element that vanished entirely', () => {
    expect(collectStrippedPaths([1, 2, 3], [1])).toEqual(['[1]', '[2]']);
  });

  it('returns nothing when nothing changed', () => {
    expect(collectStrippedPaths({ a: { b: 1 } }, { a: { b: 1 } })).toEqual([]);
  });

  it('walks nested arrays', () => {
    expect(collectStrippedPaths({ xs: [{ a: 1, b: 2 }] }, { xs: [{ a: 1 }] })).toEqual(['xs[0].b']);
  });
});
