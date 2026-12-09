// Move generation: enumerate every placement of a piece that is reachable
// under the same movement model the bench harness uses to execute moves
// (BFS over left / right / rotate CW / rotate CCW / rotate 180 / soft-drop,
// rotations resolved with SRS+ kicks, first fitting kick wins). Because the
// transition set and kick order mirror the harness, every placement emitted
// here can be executed by the harness (no "miss").
import { SHAPES, SPAWN_X, SPAWN_Y, kicksFor } from "./pieces.js";
import { H, cellsFree } from "./board.js";

function cellsAt(piece, x, y, r) {
  const s = SHAPES[piece][r];
  const out = new Array(4);
  for (let i = 0; i < 4; i++) out[i] = [x + s[i][0], y + s[i][1]];
  return out;
}

// Allocation-free legality test on raw offsets (the BFS hot path: dropY
// calls this once per row fallen, per state — building cell arrays there
// dominated the whole search's GC load).
function legalFlat(rows, s, x, y) {
  for (let i = 0; i < 4; i++) {
    const cx = x + s[i][0], cy = y + s[i][1];
    if (cx < 0 || cx >= 10 || cy < 0) return false;
    if (cy < H && (rows[cy] >> cx & 1)) return false;
  }
  return true;
}

function legal(rows, piece, x, y, r) {
  return legalFlat(rows, SHAPES[piece][r], x, y);
}

// One rotation step, kick-resolved exactly like the harness: try the rotated
// position as-is, then each kick offset in order; first fit wins.
function rotate(rows, piece, x, y, r, d) {
  if (piece === "o") return null;
  const nr = (r + d + 4) & 3;
  if (legal(rows, piece, x, y, nr)) return [x, y, nr];
  const table = kicksFor(piece, r, nr);
  for (let i = 0; i < table.length; i++) {
    const nx = x + table[i][0], ny = y + table[i][1];
    if (legal(rows, piece, nx, ny, nr)) return [nx, ny, nr];
  }
  return null;
}

function dropY(rows, piece, x, y, r) {
  const s = SHAPES[piece][r];
  while (legalFlat(rows, s, x, y - 1)) y--;
  return y;
}

// Classify the spin of a landed placement (the game re-judges; this is for
// attack accounting). spin: 0 none, 1 mini, 2 full T-spin.
function classifySpin(rows, piece, x, y, r, cells) {
  if (piece === "t") {
    // T junction is always anchor + (1, -1) in our offsets.
    const cx = x + 1, cy = y - 1;
    // Note: cells of the placed piece itself are not in `rows` yet, and the
    // T's own bar cells sit beside the junction, so test corners against
    // rows + the placed cells.
    const occ = (px, py) => {
      if (px < 0 || px >= 10 || py < 0) return true;
      if (py < H && (rows[py] >> px & 1)) return true;
      for (let i = 0; i < 4; i++) if (cells[i][0] === px && cells[i][1] === py) return true;
      return false;
    };
    const corners = [
      occ(cx - 1, cy + 1), occ(cx + 1, cy + 1),
      occ(cx - 1, cy - 1), occ(cx + 1, cy - 1),
    ];
    const n = corners.filter(Boolean).length;
    if (n < 3) return 0;
    // Front corners are on the side the nub points to.
    let front;
    if (r === 0) front = corners[0] && corners[1];       // nub up
    else if (r === 1) front = corners[1] && corners[3];  // nub right
    else if (r === 2) front = corners[2] && corners[3];  // nub down
    else front = corners[0] && corners[2];               // nub left
    return front ? 2 : 1;
  }
  // Non-T pieces: NOT classified as spins here. The game awards non-T spins
  // (all-mini+) only when the piece's last movement was a rotation into an
  // immobile position; geometry alone over-counts badly (any piece nestled
  // in a dip looks "immobile"), and the phantom attack made the search
  // prefer fake-spin singles over real tetrises. Non-T spin clears are
  // worth only 1-2 attack, so accounting them as plain clears is the
  // smaller error. (Experiment log, 2026-12-09: solo test showed 33/48
  // clears "spinning" — not credible.)
  return 0;
}

// All reachable placements of `piece` on `rows`.
// Returns [{ cells, spin, x, y, r }] deduplicated by cell set.
//
// The harness path-finder starts its BFS at the falling piece's current
// position. Logged ground truth (2026-12-09, patched harness): the start
// anchor row (bottom-first) is 20, 21 or 22 depending on how far the
// piece fell between spawning and the route running — and phase 5
// (2026-12-10) caught a start at 23 as well. A placement is only safe if
// it is reachable from ALL THREE starts: a higher start admits
// fly-overs a lower piece cannot perform once the stack reaches the
// spawn band, and a lower start admits mid-air rotations over a well
// that a piece arriving from above (which can only soft-drop straight
// to the ground) cannot perform. When the stack is low (<= 16) the whole
// spawn band is open sky, the three starts are equivalent, and one BFS
// suffices.
//
// Phase-5 miss root cause (2026-12-10): on very high stacks (deep
// garbage, height ~27) the three-start intersection can be EMPTY — some
// starts are entombed in the stack and the surviving starts share no
// landing. The old fallback emitted a straight drop in the spawn column
// computed from a fictitious start at y = H + 6; those cells rest on top
// of the stack and are unreachable from every real start (the piece
// spawns at/below the stack top and cannot climb), so the harness
// path-finder returned null and the move counted as a miss (phase-4
// cashW 100-seed run: miss 4, seeds 80/96; reproduced and confirmed with
// a PATHLOG-instrumented harness). The fallback is now a majority vote:
// run the BFS from five starts (19..23) and emit only the placements
// reachable from the most starts — the best executable guess when the
// true start is unknown. The H + 6 drop survives only as the last
// resort when every start is entombed (no legal spawn position at all;
// the game is lost regardless, but the interface needs one move).
export function placements(rows, piece) {
  let maxH = 0;
  for (let y = H - 1; y >= 0; y--) if (rows[y]) { maxH = y + 1; break; }
  if (maxH <= 16) {
    const single = bfsFrom(rows, piece, SPAWN_Y);
    if (single.size) return [...single.values()];
  } else {
    const runs = [bfsFrom(rows, piece, SPAWN_Y - 1), bfsFrom(rows, piece, SPAWN_Y), bfsFrom(rows, piece, SPAWN_Y + 1)];
    const out = [];
    if (runs[1].size) {
      for (const [k, v] of runs[1]) if (runs[0].has(k) && runs[2].has(k)) out.push(v);
    }
    if (out.length) return out;
  }
  const votes = new Map();
  for (let d = -2; d <= 2; d++) {
    for (const [k, v] of bfsFrom(rows, piece, SPAWN_Y + d)) {
      const e = votes.get(k);
      if (e) e.n++;
      else votes.set(k, { v, n: 1 });
    }
  }
  let best = 0;
  for (const e of votes.values()) if (e.n > best) best = e.n;
  const out = [];
  for (const e of votes.values()) if (e.n === best) out.push(e.v);
  if (out.length) return out;
  const sx = SPAWN_X[piece];
  const gy = dropY(rows, piece, sx, H + 6, 0);
  const cells = cellsAt(piece, sx, gy, 0);
  return [{ cells, spin: 0, x: sx, y: gy, r: 0 }];
}

function bfsFrom(rows, piece, sy) {
  const sx = SPAWN_X[piece];
  if (!legal(rows, piece, sx, sy, 0)) return new Map();
  const seen = new Set();
  // States are [x, y, r, rot]; `rot` records whether the last shift/rotate
  // action on the path was a rotation (soft drop leaves it unchanged).
  // The game awards a spin only when the piece's last movement before
  // locking was a rotation, so spin classification is gated on this flag;
  // without the gate the search chases "spins" that are really straight
  // drops into corner-heavy notches and never gets the attack it expects.
  // Keys are packed integers, not strings (this loop is the search's hot
  // path): state key = (x+4) + (y+4)*32 + r*4096; landing key = the four
  // cell indices (y*10+x, each < 512) sorted and packed base-512.
  const queue = [[sx, sy, 0, false]];
  seen.add((sx + 4) + (sy + 4) * 32);
  const out = new Map();
  for (let i = 0; i < queue.length; i++) {
    const [x, y, r, rot] = queue[i];
    // Landing from this state.
    const gy = dropY(rows, piece, x, y, r);
    const cells = cellsAt(piece, x, gy, r);
    const idx = [cells[0][1] * 10 + cells[0][0], cells[1][1] * 10 + cells[1][0],
      cells[2][1] * 10 + cells[2][0], cells[3][1] * 10 + cells[3][0]].sort((a, b) => a - b);
    const key = ((idx[0] * 512 + idx[1]) * 512 + idx[2]) * 512 + idx[3];
    if (!out.has(key)) out.set(key, { cells, spin: rot ? classifySpin(rows, piece, x, gy, r, cells) : 0, x, y: gy, r });
    // Transitions (same set as the harness BFS).
    const next = [];
    if (legal(rows, piece, x - 1, y, r)) next.push([x - 1, y, r, false]);
    if (legal(rows, piece, x + 1, y, r)) next.push([x + 1, y, r, false]);
    if (piece !== "o") {
      const cw = rotate(rows, piece, x, y, r, 1);
      if (cw) next.push([cw[0], cw[1], cw[2], true]);
      const ccw = rotate(rows, piece, x, y, r, -1);
      if (ccw) next.push([ccw[0], ccw[1], ccw[2], true]);
      const h = rotate(rows, piece, x, y, r, 2);
      if (h) next.push([h[0], h[1], h[2], true]);
    }
    if (gy !== y) next.push([x, gy, r, rot]);
    for (const s of next) {
      const k = (s[0] + 4) + (s[1] + 4) * 32 + s[2] * 4096;
      if (!seen.has(k)) { seen.add(k); queue.push(s); }
    }
  }
  return out;
}
