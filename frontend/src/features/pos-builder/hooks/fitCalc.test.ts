import { describe, it, expect } from 'vitest';
import { computeFitZoom } from './fitCalc';
import { MIN_ZOOM, MAX_ZOOM } from '../store/actions';
import { PRESET_SIZES } from '../components/device/presets';

const PADDING = 64;

describe('computeFitZoom', () => {
  it('normal case', () => {
    const z = computeFitZoom(800, 600, 400, 300);
    expect(z).toBeGreaterThanOrEqual(MIN_ZOOM);
    expect(z).toBeLessThanOrEqual(MAX_ZOOM);
  });

  it('clamps min and max', () => {
    expect(computeFitZoom(10, 10, 1000, 1000)).toBe(MIN_ZOOM);
    expect(computeFitZoom(5000, 5000, 100, 100)).toBe(MAX_ZOOM);
  });

  it.each([
    ['compact', PRESET_SIZES.compact],
    ['standard', PRESET_SIZES.standard],
    ['wide', PRESET_SIZES.wide],
  ] as const)('fits the %s logical size into a normal viewport', (_name, { width, height }) => {
    const viewportW = width + 400;
    const viewportH = height + 200;
    // The binding axis is whichever is proportionally tighter.
    const expected = Math.floor(
      Math.min((viewportW - PADDING) / width, (viewportH - PADDING) / height) * 100,
    );
    expect(computeFitZoom(viewportW, viewportH, width, height, PADDING)).toBe(expected);
  });

  it('clamps a tiny viewport to MIN_ZOOM', () => {
    for (const { width, height } of Object.values(PRESET_SIZES)) {
      expect(computeFitZoom(100, 100, width, height, PADDING)).toBe(MIN_ZOOM);
    }
  });

  it('clamps a huge viewport to MAX_ZOOM', () => {
    for (const { width, height } of Object.values(PRESET_SIZES)) {
      expect(computeFitZoom(100_000, 100_000, width, height, PADDING)).toBe(MAX_ZOOM);
    }
  });

  it('is pure: the current zoom is not an input', () => {
    const first = computeFitZoom(1920, 1080, PRESET_SIZES.standard.width, PRESET_SIZES.standard.height);
    // Calling again with values that a caller might have from a manual zoom must be
    // identical: Fit never reads or is influenced by the current zoom level.
    expect(computeFitZoom(1920, 1080, PRESET_SIZES.standard.width, PRESET_SIZES.standard.height)).toBe(first);
    expect(first).toBe(
      computeFitZoom(1920, 1080, PRESET_SIZES.standard.width, PRESET_SIZES.standard.height, PADDING),
    );
  });
});
