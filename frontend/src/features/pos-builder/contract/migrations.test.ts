import { describe, expect, it } from 'vitest';

import { DOCUMENT_SCHEMA_VERSION, isSupportedSchemaVersion } from './schemaVersion';
import {
  MIGRATIONS,
  migrate,
} from './migrations';
import { validDocument } from '../test/fixtures';

describe('schemaVersion', () => {
  it('starts at 1', () => {
    expect(DOCUMENT_SCHEMA_VERSION).toBe(1);
  });

  it.each([[1], [0], [2], ['1'], [null], [1.5]])(
    'reports %s support status correctly',
    (version) => {
      expect(isSupportedSchemaVersion(version)).toBe(version === 1);
    },
  );
});

describe('migrate', () => {
  it('has no steps yet because v1 is the first published version', () => {
    expect(Object.keys(MIGRATIONS)).toHaveLength(0);
  });

  it('validates a current-version document and applies no steps', () => {
    const result = migrate(validDocument());

    expect(result).not.toBeNull();
    expect(result?.appliedVersions).toEqual([]);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['a string', '{}'],
    ['a number', 1],
  ])('returns null for %s', (_label, input) => {
    expect(migrate(input)).toBeNull();
  });

  it('returns null for a version with no migration step', () => {
    // No step exists yet, so an older document cannot be upgraded.
    expect(migrate({ ...validDocument(), schemaVersion: 0 })).toBeNull();
  });

  it('returns null for a version newer than the current one', () => {
    expect(
      migrate({ ...validDocument(), schemaVersion: DOCUMENT_SCHEMA_VERSION + 1 }),
    ).toBeNull();
  });

  it('returns null when the document body fails validation', () => {
    const result = migrate({ ...validDocument(), pages: [] });

    expect(result).toBeNull();
  });

  it('returns null when schemaVersion is missing', () => {
    const doc = { ...validDocument() } as Record<string, unknown>;
    delete doc.schemaVersion;

    expect(migrate(doc)).toBeNull();
  });
});