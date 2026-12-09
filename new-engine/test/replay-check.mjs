// Replay check: for every move recorded by the bench's DUMP env (both
// sides), test whether the harness's own path-finder could reach the
// chosen cells. The replica below mirrors bench/vs.mjs path() in
// bottom-first coordinates: BFS from the true spawn (anchor y = 42) over
// [left, right, CW, CCW, 180, softDrop], first-fit SRS+ kicks, and the
// same 2e4 dequeue cap. A null result = the move would be a "miss".
import fs from "node:fs";
import { SHAPES, SPAWN_X, kicksFor } from "../src/pieces.js";
import { cellsFree } from "../src/board.js";

const file = process.argv[2];
const entries = fs.readFileSync(file, "utf8").trim().split("\n").map((l) => JSON.parse(l));

function cellsAt(piece, x, y, r) {
  const s = SHAPES[piece][r];
  return s.map(([cx, cy]) => [x + cx, y + cy]);
}
function legal(rows, piece, x, y, r) {
  return cellsFree(rows, cellsAt(piece, x, y, r));
}
function rotate(rows, piece, x, y, r, d) {
  if (piece === "o") return null;
  const nr = (r + d + 4) & 3;
  if (legal(rows, piece, x, y, nr)) return [x, y, nr];
  const table = kicksFor(piece, r, nr);
  for (const [kx, ky] of table) {
    if (legal(rows, piece, x + kx, y + ky, nr)) return [x + kx, y + ky, nr];
  }
  return null;
}
const keyOf = (cells) => cells.map((c) => c[0] + "," + c[1]).sort().join(";");

const START_Y = Number(process.env.START_Y || 21);
// With PATHLOG=<file>, each dump entry is paired with the harness's own
// path() arguments for that move (same step order), and the replica uses
// the exact logged start: anchor y (bottom-first) = 39 - sy.
const pathlog = process.env.PATHLOG
  ? fs.readFileSync(process.env.PATHLOG, "utf8").trim().split("\n").map((l) => JSON.parse(l))
  : null;
// Returns the dequeue index at which the target was found, or -1.
function pathIndex(rows, piece, target, startY = START_Y, startX = SPAWN_X[piece]) {
  const want = keyOf(target);
  const start = [startX, startY, 0];
  const seen = new Set([start.join()]);
  const q = [start];
  for (let i = 0; i < q.length && i < 2e4; i++) {
    const [x, y, r] = q[i];
    let gy = y;
    while (legal(rows, piece, x, gy - 1, r)) gy--;
    if (keyOf(cellsAt(piece, x, gy, r)) === want) return i;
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
  return -1;
}

let checked = 0, misses = 0, nearCap = 0;
entries.forEach((e, idx) => {
  // Dump rows are top-first masks; convert to bottom-first rows array.
  const rows = new Uint32Array(40);
  for (let y = 0; y < 40; y++) rows[y] = e.rows[39 - y] || 0;
  const piece = e.held ? (e.hold ?? e.queue[0]) : e.cur;
  if (!piece) return;
  // Dump cells are game coords [x, 39 - yb]; convert back to bottom-first.
  const target = e.cells.map(([x, yg]) => [x, 39 - yg]);
  let at;
  if (pathlog) {
    const p = pathlog[idx];
    if (!p || p.t !== piece) { console.log("pairing mismatch at", idx, p, piece); return; }
    at = pathIndex(rows, piece, target, 39 - p.sy, p.sx);
    if (p.ok && at === -1) console.log("REPLICA-DIVERGES entry", idx, piece, "logged start sy", p.sy, "but replica cannot reach (game could)");
    if (!p.ok && at !== -1) console.log("REPLICA-DIVERGES entry", idx, piece, "logged start sy", p.sy, "but replica CAN reach (game could not)");
  } else {
    at = pathIndex(rows, piece, target);
  }
  checked++;
  if (at === -1) {
    misses++;
    console.log("MISS entry", idx, "piece", piece, "held", e.held, "target", JSON.stringify(target), "queueLen-at-check n/a");
    console.log("  board top-first:");
    for (let y = 0; y < 40; y++) if (e.rows[y]) console.log("   ", e.rows[y].toString(2).padStart(10, "0").replace(/0/g, ".").replace(/1/g, "#"));
  } else if (at > 15000) {
    nearCap++;
    console.log("near-cap entry", idx, "piece", piece, "found at dequeue", at);
  }
});
console.log("checked", checked, "misses", misses, "nearCap", nearCap);
