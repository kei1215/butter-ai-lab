// Regression test for the phase-5 miss bug (2026-12-10).
//
// Root cause: on very high stacks the three-start intersection in
// placements() can be empty, and the old fallback emitted a straight
// drop computed from a fictitious start at y = H + 6 — cells resting on
// top of the stack, unreachable from every real spawn anchor, so the
// harness path-finder returned null (a "miss"). Fixtures below are the
// two real miss positions from the phase-4 cashW 100-seed run
// (seed 80, candidate side; boards are the bench DUMP rows, bottom-first
// masks exactly as logged), with the harness's logged route starts:
//   L piece: start anchor (bottom-first) 22 — old target unreachable.
//   O piece: start anchor 23 (outside the old {20,21,22} window) —
//            old target unreachable.
// The fix (majority-vote fallback over starts 19..23) must emit only
// placements the harness replica below can reach from the logged start.
//
// The replica mirrors bench/vs.mjs path() in bottom-first coordinates
// (same code shape as test/replay-check.mjs).
import { SHAPES, SPAWN_X, kicksFor } from "../src/pieces.js";
import { cellsFree } from "../src/board.js";
import { placements } from "../src/movegen.js";

function cellsAt(piece, x, y, r) {
  return SHAPES[piece][r].map(([cx, cy]) => [x + cx, y + cy]);
}
function legal(rows, piece, x, y, r) {
  return cellsFree(rows, cellsAt(piece, x, y, r));
}
function rotate(rows, piece, x, y, r, d) {
  if (piece === "o") return null;
  const nr = (r + d + 4) & 3;
  if (legal(rows, piece, x, y, nr)) return [x, y, nr];
  for (const [kx, ky] of kicksFor(piece, r, nr)) {
    if (legal(rows, piece, x + kx, y + ky, nr)) return [x + kx, y + ky, nr];
  }
  return null;
}
const keyOf = (cells) => cells.map((c) => c[0] + "," + c[1]).sort().join(";");
function reachable(rows, piece, target, startY, startX = SPAWN_X[piece]) {
  const want = keyOf(target);
  const start = [startX, startY, 0];
  const seen = new Set([start.join()]);
  const q = [start];
  for (let i = 0; i < q.length && i < 2e4; i++) {
    const [x, y, r] = q[i];
    let gy = y;
    while (legal(rows, piece, x, gy - 1, r)) gy--;
    if (keyOf(cellsAt(piece, x, gy, r)) === want) return true;
    const next = [];
    if (legal(rows, piece, x - 1, y, r)) next.push([x - 1, y, r]);
    if (legal(rows, piece, x + 1, y, r)) next.push([x + 1, y, r]);
    const cw = rotate(rows, piece, x, y, r, 1);
    if (cw) next.push(cw);
    const ccw = rotate(rows, piece, x, y, r, -1);
    if (ccw) next.push(ccw);
    const h = rotate(rows, piece, x, y, r, 2);
    if (h) next.push(h);
    if (gy !== y) next.push([x, gy, r]);
    for (const s of next) {
      const k = s.join();
      if (!seen.has(k)) { seen.add(k); q.push(s); }
    }
  }
  return false;
}

// Dump rows are bottom-first masks (rows[0] = bottom row of the logged
// 40-row board); the engine's rows array is bottom-first too, reversed:
// engine rows[y] = dumpRows[39 - y] per test/replay-check.mjs conversion.
const FIXTURES = [
  {
    piece: "l", actualStart: 22,
    dumpRows: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 48, 24, 520, 908, 964, 967, 991, 991, 991, 1019, 1019, 1019, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895],
    oldTarget: [[5, 28], [3, 27], [4, 27], [5, 27]],
  },
  {
    piece: "o", actualStart: 23,
    dumpRows: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 48, 24, 520, 908, 996, 991, 991, 991, 1019, 1019, 1019, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895, 895],
    oldTarget: [[4, 27], [5, 27], [4, 26], [5, 26]],
  },
];

let failures = 0;
for (const f of FIXTURES) {
  const rows = new Uint32Array(40);
  for (let y = 0; y < 40; y++) rows[y] = f.dumpRows[39 - y] || 0;
  // Sanity: the old fallback target really was unreachable from the
  // logged start (guards against fixture/conversion rot).
  if (reachable(rows, f.piece, f.oldTarget, f.actualStart)) {
    console.log("FIXTURE STALE: old target reachable for", f.piece);
    failures++;
  }
  const pls = placements(rows, f.piece);
  if (!pls.length) { console.log("FAIL: no placements for", f.piece); failures++; continue; }
  for (const p of pls) {
    if (!cellsFree(rows, p.cells)) {
      console.log("FAIL: emitted cells not free", f.piece, JSON.stringify(p.cells));
      failures++;
    }
    if (!reachable(rows, f.piece, p.cells, f.actualStart)) {
      console.log("FAIL: emitted placement unreachable from actual start", f.actualStart, f.piece, JSON.stringify(p.cells));
      failures++;
    }
  }
  console.log("fixture", f.piece, "->", pls.length, "placements, all reachable from start", f.actualStart);
}

// Property sweep: on random high garbage stacks (single hole column,
// surface irregularity only downward — like real tanked garbage), every
// emitted placement must have free cells and be reachable from at least
// one start in 19..23, whenever at least one start is a legal spawn
// position at all. (If every start is entombed the game is already
// over; placements() then returns its last-resort drop and no
// reachability is promised.)
let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
const PIECES = ["t", "i", "o", "l", "j", "s", "z"];
let swept = 0;
for (let n = 0; n < 300; n++) {
  const rows = new Uint32Array(40);
  const hgt = 17 + Math.floor(rnd() * 10); // 17..26
  const hole = Math.floor(rnd() * 10);
  for (let y = 0; y < hgt; y++) rows[y] = 1023 ^ (1 << hole);
  for (let y = hgt; y < hgt + 4; y++) {
    let m = 1023 ^ (1 << hole);
    for (let k = 0; k < 4; k++) m &= ~(1 << Math.floor(rnd() * 10)); // extra holes only
    rows[y] = m;
  }
  const piece = PIECES[n % 7];
  const pls = placements(rows, piece);
  if (!pls.length) { console.log("FAIL: sweep board", n, "no placements"); failures++; continue; }
  let anyLegalStart = false;
  for (let sy = 19; sy <= 23; sy++) {
    if (cellsFree(rows, cellsAt(piece, SPAWN_X[piece], sy, 0))) { anyLegalStart = true; break; }
  }
  for (const p of pls) {
    if (!cellsFree(rows, p.cells)) { console.log("FAIL: sweep cells not free", n, piece); failures++; }
    if (!anyLegalStart) continue;
    let any = false;
    for (let sy = 19; sy <= 23 && !any; sy++) any = reachable(rows, piece, p.cells, sy);
    if (!any) { console.log("FAIL: sweep placement reachable from no start", n, piece, JSON.stringify(p.cells)); failures++; }
  }
  swept++;
}
console.log("swept", swept, "random high boards");
console.log(failures ? `movegen-reach-test: ${failures} FAILURES` : "movegen-reach-test: OK");
process.exit(failures ? 1 : 0);
