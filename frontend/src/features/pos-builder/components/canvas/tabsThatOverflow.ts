/** Room for the « + 3 » button, its gap and the bar's own padding and border. */
const MORE_WIDTH = 56;
export const BAR_EDGES = 10;

/**
 * Which tabs do not fit on the line, last ones first. The open page always stays on it.
 * Measured on the tabs themselves, so it follows the language, the font and the window.
 */
export function tabsThatOverflow(widths: readonly number[], room: number, active: number): readonly number[] {
  const total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= room) return [];
  const out: number[] = [];
  let used = total;
  for (let index = widths.length - 1; index >= 0 && used > room - MORE_WIDTH; index -= 1) {
    if (index === active) continue;
    out.unshift(index);
    used -= widths[index]!;
  }
  return out;
}
