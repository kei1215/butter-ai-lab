// Piece geometry and SRS+ wall kicks, in this engine's own coordinates:
// x grows right, y grows UP, board row 0 is the bottom row.
// Shapes and kick tables are the standard SRS+ rules data (the geometry the game
// itself enforces), transcribed here — no code from any other AI is used.
//
// Each piece's rotation state 0 is its spawn orientation, given as [x, y] cell
// offsets from the piece anchor. States 1..3 are produced by rotating state 0
// clockwise (as seen on screen) inside the piece's bounding box, which is the
// SRS definition: for a box of width w, a cell (x, y) maps to (w - 1 + y, -x)
// in these offset coordinates. (Verified cell-for-cell against the rotation
// matrices the bench harness uses.)

// Spawn-orientation offsets (state 0).
const BASE = {
  t: [[1, 0], [0, -1], [1, -1], [2, -1]],
  s: [[1, 0], [2, 0], [0, -1], [1, -1]],
  z: [[0, 0], [1, 0], [1, -1], [2, -1]],
  l: [[2, 0], [0, -1], [1, -1], [2, -1]],
  j: [[0, 0], [0, -1], [1, -1], [2, -1]],
  i: [[0, -1], [1, -1], [2, -1], [3, -1]],
  o: [[0, 0], [1, 0], [0, -1], [1, -1]],
};
const BOXW = { t: 3, s: 3, z: 3, l: 3, j: 3, i: 4, o: 2 };

function rotateCW(cells, w) {
  return cells.map(([x, y]) => [w - 1 + y, -x]);
}

export const SHAPES = {};
for (const p of Object.keys(BASE)) {
  const states = [BASE[p]];
  for (let r = 1; r < 4; r++) states.push(p === "o" ? BASE[p] : rotateCW(states[r - 1], BOXW[p]));
  SHAPES[p] = states;
}

// Anchor x of the spawn state (matches the game: floor(10/2 - boxWidth/2)).
export const SPAWN_X = { t: 3, s: 3, z: 3, l: 3, j: 3, i: 3, o: 4 };
// Anchor y of the spawn state. The falling piece spawns at the top of the
// 20-row visible field: the game reports location[1] ~= 22.0 at spawn, and
// by the time the harness path-finder runs (same frame as the think, a
// few gravity ticks later) floor(location[1]) is 21 in every observed
// case (21.79-21.99). The path-finder's BFS therefore starts at anchor
// row 21 (bottom-first) — NOT above the 40-row board. An earlier version
// of this generator started at 42, which let it "fly over" a tall stack
// and emit placements the real path-finder cannot reach once the stack
// intrudes into the spawn band; those returns are counted as "miss" and
// the piece hard-drops at spawn. (Diagnosed 2026-12-09 from a patched
// harness log; see EXPERIMENTS.md.)
export const SPAWN_Y = 21;

// SRS+ wall kicks, converted to y-up coordinates. Keyed by "" + from + to
// (rotation states). The base test (0, 0) is always tried first by the caller;
// these are the additional offsets, in the order they must be tried (the first
// one that fits wins — the same order the harness's own rotation uses).
export const KICKS = {
  "01": [[-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "10": [[1, 0], [1, -1], [0, 2], [1, 2]],
  "12": [[1, 0], [1, -1], [0, 2], [1, 2]],
  "13": [[1, 0], [1, 2], [1, 1], [0, 2], [0, 1]],
  "20": [[0, -1], [-1, -1], [1, -1], [-1, 0], [1, 0]],
  "21": [[-1, 0], [-1, 1], [0, -2], [-1, -2]],
  "23": [[1, 0], [1, 1], [0, -2], [1, -2]],
  "30": [[-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "31": [[-1, 0], [-1, 2], [-1, 1], [0, 2], [0, 1]],
  "32": [[-1, 0], [-1, -1], [0, 2], [-1, 2]],
  "03": [[1, 0], [1, 1], [0, -2], [1, -2]],
  "02": [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0]],
};
export const I_KICKS = {
  "01": [[1, 0], [-2, 0], [-2, -1], [1, 2]],
  "03": [[-1, 0], [2, 0], [2, -1], [-1, 2]],
  "02": [[0, 1]],
  "10": [[-1, 0], [2, 0], [-1, -2], [2, 1]],
  "12": [[-1, 0], [2, 0], [-1, 2], [2, -1]],
  "13": [[1, 0]],
  "20": [[0, -1]],
  "21": [[-2, 0], [1, 0], [-2, 1], [1, -2]],
  "23": [[2, 0], [-1, 0], [2, 1], [-1, -2]],
  "30": [[1, 0], [-2, 0], [1, -2], [-2, 1]],
  "31": [[-1, 0]],
  "32": [[1, 0], [-2, 0], [1, 2], [-2, -1]],
};

export function kicksFor(piece, from, to) {
  return (piece === "i" ? I_KICKS : KICKS)["" + from + to] || [];
}
