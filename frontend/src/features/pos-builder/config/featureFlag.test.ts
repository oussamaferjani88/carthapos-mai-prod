import { describe, expect, it } from 'vitest';

import { parseBuilderFlag } from './featureFlag';

describe('parseBuilderFlag', () => {
  it.each([
    ['true', true],
    ['TRUE', true],
    ['  true  ', true],
    ['1', true],
    ['yes', true],
    ['on', true],
  ])('treats %s as ON', (raw, expected) => {
    expect(parseBuilderFlag(raw)).toBe(expected);
  });

  it.each([
    ['false'],
    ['FALSE'],
    ['  false  '],
    ['0'],
    ['off'],
    ['no'],
  ])('treats the explicit off value %s as OFF', (raw) => {
    expect(parseBuilderFlag(raw)).toBe(false);
  });

  it('defaults OFF when the var is absent', () => {
    expect(parseBuilderFlag(undefined)).toBe(false);
  });

  it('passes a boolean through unchanged', () => {
    expect(parseBuilderFlag(true)).toBe(true);
    expect(parseBuilderFlag(false)).toBe(false);
  });

  it.each([[''], ['   '], ['ture'], ['enabled'], ['2']])(
    'fails safe on the unrecognised value %s instead of enabling on a typo',
    (raw) => {
      expect(parseBuilderFlag(raw)).toBe(false);
    },
  );
});