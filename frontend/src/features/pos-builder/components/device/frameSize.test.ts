import { describe, expect, it } from 'vitest';

import { PRESET_SIZES } from './presets';
import {
  CHROME_FOOTER_HEIGHT,
  CHROME_HEADER_HEIGHT,
  CHROME_SIDEBAR_WIDTH,
  gridAreaSize,
} from './frameSize';

/**
 * The grid area inside the terminal chrome.
 *
 * The frame is a terminal: the sidebar, header and footer are FIXED chrome, so
 * the editable grid only gets the rectangle that remains. These numbers are the
 * contract every other test (and both canvases) relies on; if the inset constants
 * ever change, FIDELITY_SPEC §F.1 and these expectations must move together.
 */
describe('gridAreaSize', () => {
  it('subtracts the left rail and both horizontal bands (standard 1302x684)', () => {
    expect(gridAreaSize(1366, 768)).toEqual({ width: 1302, height: 684 });
  });

  it('subtracts the same insets for the compact preset (1216x636)', () => {
    expect(gridAreaSize(PRESET_SIZES.compact.width, PRESET_SIZES.compact.height)).toEqual({ width: 1216, height: 636 });
  });

  it('stays consistent with the preset table it is used beside', () => {
    for (const { width, height } of Object.values(PRESET_SIZES)) {
      expect(gridAreaSize(width, height)).toEqual({
        width: width - CHROME_SIDEBAR_WIDTH,
        height: height - CHROME_HEADER_HEIGHT - CHROME_FOOTER_HEIGHT,
      });
    }
  });
});
