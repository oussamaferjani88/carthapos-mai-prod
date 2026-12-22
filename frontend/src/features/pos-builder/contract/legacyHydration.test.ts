import { describe, expect, it } from 'vitest';

import { buildLegacyPayload } from './legacyAdapter';
import { DEFAULT_TOKENS } from './designTokens';
import {
  buildDocumentFromConfiguration,
  EMIT_TO_TOKEN,
  legacyConfigToTokens,
  resolveSectorTemplateId,
} from './legacyHydration';
import { parseLayoutDocument } from './parse';
import { applyTemplate } from '../templates/sectorTemplates';
import { createEmptyDocument } from './emptyDocument';
import { VALID_TOKENS } from '../test/fixtures';

describe('EMIT_TO_TOKEN', () => {
  it('covers every key the forward adapter can emit', () => {
    const payload = buildLegacyPayload(VALID_TOKENS, {});
    expect(payload.status).toBe('ok');
    if (payload.status !== 'ok') return;
    const missing = payload.emitted.filter((key) => !(key in EMIT_TO_TOKEN));
    expect(missing).toEqual([]);
  });

  it('is a non-trivial reverse map', () => {
    expect(Object.keys(EMIT_TO_TOKEN).length).toBeGreaterThan(20);
  });
});

describe('legacyConfigToTokens', () => {
  it('adopts a mapped value that survives the schema', () => {
    const tokens = legacyConfigToTokens({ primaryColor: '#112233' });
    expect(tokens.color.primary).toBe('#112233');
  });

  it('rejects a mapped value that the schema would not accept', () => {
    const tokens = legacyConfigToTokens({ primaryColor: 'not-a-color' });
    expect(tokens.color.primary).toBe(DEFAULT_TOKENS.color.primary);
  });

  it('rejects a name that violates the nonEmpty constraints', () => {
    const tokens = legacyConfigToTokens({ businessName: '', appTitle: '' });
    expect(tokens.business.name).toBe(DEFAULT_TOKENS.business.name);
  });

  it('links businessName and appTitle so the identity stays nonEmpty', () => {
    const viaName = legacyConfigToTokens({ businessName: 'Chez Moi', appTitle: '' });
    expect(viaName.business.appTitle).toBe('Chez Moi');
    const viaTitle = legacyConfigToTokens({ businessName: '', appTitle: 'Le QG' });
    expect(viaTitle.business.name).toBe('Le QG');
  });
});

describe('resolveSectorTemplateId', () => {
  it('maps the known ids case- and space-insensitively', () => {
    expect(resolveSectorTemplateId('restaurant')).toBe('restaurant');
    expect(resolveSectorTemplateId(' RESTAURANT ')).toBe('restaurant');
    expect(resolveSectorTemplateId('Retail')).toBe('retail');
  });

  it('falls back to cafe for unknown or missing values', () => {
    expect(resolveSectorTemplateId('deli')).toBe('cafe');
    expect(resolveSectorTemplateId('')).toBe('cafe');
    expect(resolveSectorTemplateId(undefined)).toBe('cafe');
    expect(resolveSectorTemplateId(42)).toBe('cafe');
  });
});

describe('buildDocumentFromConfiguration', () => {
  it('produces a document that survives the parser', () => {
    const doc = buildDocumentFromConfiguration({
      businessName: 'Chez Moi',
      primaryColor: '#112233',
      sector: 'restaurant',
    });
    const parsed = parseLayoutDocument(doc);
    expect(parsed.status).toBe('ok');
    if (parsed.status !== 'ok') return;
    expect(parsed.document.tokens.color.primary).toBe('#112233');
    expect(parsed.document.tokens.business.name).toBe('Chez Moi');
  });

  it('seeds the default (cafe) template when no sector is given', () => {
    const doc = buildDocumentFromConfiguration({});
    // Every sector now seeds the same five reference pages.
    expect(doc.pages.map((page) => page.pageId)).toEqual(['dashboard', 'sales', 'stock', 'reports', 'settings', 'users']);
    expect(doc.pages[0]?.instances.length).toBeGreaterThan(0);
    expect(doc.tokens).toEqual(applyTemplate(createEmptyDocument(), 'cafe').tokens);
  });

  it('seeds the requested sector template, which is the same five reference pages', () => {
    const doc = buildDocumentFromConfiguration({ sector: 'pharmacy' });
    expect(doc.pages.map((page) => page.pageId)).toEqual(['dashboard', 'sales', 'stock', 'reports', 'settings', 'users']);
    expect(doc.pages[0]?.instances.length).toBeGreaterThan(0);
  });
});