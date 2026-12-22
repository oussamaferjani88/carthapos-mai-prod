import { describe, expect, it } from 'vitest';

import { dominantColor } from './logoColor';

/** Builds an RGBA byte array from runs of [r, g, b, a, count]. */
function pixels(...runs: readonly (readonly [number, number, number, number, number])[]): number[] {
  const out: number[] = [];
  for (const [r, g, b, a, count] of runs) {
    for (let i = 0; i < count; i += 1) out.push(r, g, b, a);
  }
  return out;
}

describe('dominantColor', () => {
  it('finds the brand colour of a red logo on white', () => {
    expect(dominantColor(pixels([255, 255, 255, 255, 300], [200, 30, 40, 255, 100]))).toBe('#C81E28');
  });

  it('ignores transparent pixels, even colourful ones', () => {
    expect(
      dominantColor(pixels([0, 0, 0, 0, 500], [255, 0, 0, 10, 500], [20, 90, 200, 255, 50])),
    ).toBe('#145AC8');
  });

  it('ignores black and greys: a dark wordmark with a green leaf picks the green', () => {
    expect(
      dominantColor(pixels([10, 10, 10, 255, 400], [128, 128, 130, 255, 200], [34, 139, 34, 255, 60])),
    ).toBe('#228B22');
  });

  it('averages a bucket so the answer is a real colour of the logo', () => {
    // Two shades in the same coarse bucket average to their midpoint.
    expect(dominantColor(pixels([240, 100, 16, 255, 10], [244, 104, 20, 255, 10]))).toBe('#F26612');
  });

  it('picks the larger of two colours', () => {
    expect(dominantColor(pixels([200, 20, 20, 255, 30], [20, 20, 200, 255, 70]))).toBe('#1414C8');
  });

  it('says there is no clear colour for a greyscale logo', () => {
    expect(dominantColor(pixels([0, 0, 0, 255, 100], [255, 255, 255, 255, 100], [90, 92, 95, 255, 50]))).toBeNull();
  });

  it('says there is no clear colour when the colour is only a few stray pixels', () => {
    expect(dominantColor(pixels([255, 255, 255, 255, 1000], [255, 0, 0, 255, 3]))).toBeNull();
  });

  it('says there is no clear colour for a rainbow with no winner', () => {
    const rainbow = Array.from({ length: 12 }, (_, i) => {
      const hue = i * 30;
      // Twelve evenly spread, fully saturated hues: no bucket holds 20%.
      const [r, g, b] = hsvToRgb(hue);
      return [r, g, b, 255, 10] as const;
    });
    expect(dominantColor(pixels(...rainbow))).toBeNull();
  });

  it('copes with an empty or fully transparent image', () => {
    expect(dominantColor([])).toBeNull();
    expect(dominantColor(pixels([255, 0, 0, 0, 50]))).toBeNull();
  });
});

function hsvToRgb(hue: number): [number, number, number] {
  const c = 255;
  const x = Math.round(c * (1 - Math.abs(((hue / 60) % 2) - 1)));
  if (hue < 60) return [c, x, 0];
  if (hue < 120) return [x, c, 0];
  if (hue < 180) return [0, c, x];
  if (hue < 240) return [0, x, c];
  if (hue < 300) return [x, 0, c];
  return [c, 0, x];
}
