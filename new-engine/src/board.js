// Bitboard: rows[y] is a 10-bit mask of row y; y = 0 is the BOTTOM row.
export const W = 10;
export const H = 40;
export const FULL = 0x3ff;

// Build the internal board from the harness input board (board[0] = bottom row,
// filled cells are truthy strings, empty is null).
export function boardFromInput(board) {
  const rows = new Uint32Array(H);
  const n = Math.min(H, board ? board.length : 0);
  for (let y = 0; y < n; y++) {
    const row = board[y];
    if (!row) continue;
    let m = 0;
    for (let x = 0; x < W; x++) if (row[x]) m |= 1 << x;
    rows[y] = m;
  }
  return rows;
}

// Are the given cells free? Cells above the board (y >= H) are allowed; cells
// below the floor or outside the walls are not (mirrors the harness's legal()).
export function cellsFree(rows, cells) {
  for (let i = 0; i < cells.length; i++) {
    const x = cells[i][0], y = cells[i][1];
    if (x < 0 || x >= W || y < 0) return false;
    if (y < H && (rows[y] >> x & 1)) return false;
  }
  return true;
}

// Place 4 cells and clear any full rows. Returns { rows, lines, pc } with a
// fresh rows array (the input board is not modified).
export function applyCells(rows, cells) {
  const next = Uint32Array.from(rows);
  for (let i = 0; i < cells.length; i++) {
    const x = cells[i][0], y = cells[i][1];
    if (y >= 0 && y < H) next[y] |= 1 << x;
  }
  let lines = 0, write = 0;
  for (let y = 0; y < H; y++) {
    if (next[y] === FULL) { lines++; continue; }
    next[write++] = next[y];
  }
  for (let y = write; y < H; y++) next[y] = 0;
  let pc = lines > 0;
  if (pc) for (let y = 0; y < H; y++) if (next[y] !== 0) { pc = false; break; }
  return { rows: next, lines, pc };
}

// Column heights (0 = empty column). Returns { heights, max, agg }.
export function columnHeights(rows) {
  const heights = new Int32Array(W);
  let max = 0, agg = 0;
  let top = H - 1;
  while (top > 0 && rows[top] === 0) top--;
  for (let x = 0; x < W; x++) {
    let h = 0;
    for (let y = top; y >= 0; y--) if (rows[y] >> x & 1) { h = y + 1; break; }
    heights[x] = h;
    agg += h;
    if (h > max) max = h;
  }
  return { heights, max, agg };
}

function popcount(v) {
  v = v - (v >> 1 & 0x55555555);
  v = (v & 0x33333333) + (v >> 2 & 0x33333333);
  return (v + (v >> 4)) & 0x0f0f0f0f;
}

// Holes: empty cells with at least one block above in the same column.
// coverDepth: for each hole, how many blocks sit above it (summed) — a hole
// under 1 block is cheap to uncover, a hole under 6 is not.
export function holeStats(rows, heights) {
  let holes = 0, coverDepth = 0;
  for (let x = 0; x < W; x++) {
    const h = heights[x];
    if (h === 0) continue;
    let filled = 0;
    for (let y = 0; y < h; y++) if (rows[y] >> x & 1) filled++;
    const colHoles = h - filled;
    if (colHoles > 0) {
      holes += colHoles;
      // blocks above the lowest hole ≈ filled blocks above the first empty cell
      let seenEmpty = false, above = 0;
      for (let y = 0; y < h; y++) {
        if (!(rows[y] >> x & 1)) seenEmpty = true;
        else if (seenEmpty) above++;
      }
      coverDepth += above;
    }
  }
  return { holes, coverDepth };
}
