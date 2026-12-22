import { describe, expect, it } from 'vitest';

import { SECTOR_IDS } from '../templates/sectorTemplates';
import { byTrade, isAdvised } from './advisedDesigns';
import { DESIGNS } from './registry';

describe('models advised for a trade', () => {
  it.each(SECTOR_IDS)('%s: three advised models first, and every model still there once', (sector) => {
    const ordered = byTrade(DESIGNS, sector);
    expect(ordered.map((design) => design.id).sort()).toEqual(DESIGNS.map((design) => design.id).sort());
    expect(ordered.map((design) => isAdvised(design, sector))).toEqual(ordered.map((_, index) => index < 3));
  });

  it('keeps the usual order for an unknown trade', () => {
    expect(byTrade(DESIGNS, 'florist')).toEqual(DESIGNS);
  });
});
