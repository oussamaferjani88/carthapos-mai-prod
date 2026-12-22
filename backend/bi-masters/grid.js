/** Metabase's 24-column grid, shared by the master sync and the clients' copies. */
const GRID_WIDTH = 24;

/** Places a section's cards left to right, then on the next line: { placed: [{ item, row, col, width, height }], height }. */
function layoutSection(items, sizeOf) {
  const placed = [];
  let row = 0;
  let col = 0;
  let lineHeight = 0;
  for (const item of items) {
    const size = sizeOf(item);
    const width = Math.min(size.width, GRID_WIDTH);
    if (col + width > GRID_WIDTH) { row += lineHeight; col = 0; lineHeight = 0; }
    placed.push({ item, row, col, width, height: size.height });
    col += width;
    lineHeight = Math.max(lineHeight, size.height);
  }
  return { placed, height: row + lineHeight };
}

module.exports = { GRID_WIDTH, layoutSection };
