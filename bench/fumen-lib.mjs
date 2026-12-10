// fumen-lib.mjs — shared library for the template collection (bench/collect-templates.mjs)
// and the checker (bench/check-templates.mjs).
//
// Coordinates everywhere: [x, y], x = 0..9 from the left, y = 0 at the bottom
// (same as tools/butter/opener-lib.json). Boards are 24 rows high (quiz-core's H).
//
// The 8 adoption checks (spec: reports/2026-12-10-template-collection-claude.md §3,
// plus the owner's 7-bag rule):
//   1. book ∪ then == the source fumen stage board, cell for cell, piece types included
//   2. no two pieces overlap
//   3. no piece floats when placed in book order
//   4. every piece is reachable from spawn (SRS+ kicks, hard/soft drop) — reuses
//      quiz-core.js's own pathTo so the model is exactly Butter's
//   5. `then` T-spins are real by the 3-corner rule and clear the stated lines
//   6. checks 3–4 hold for every placement order allowed by `after`
//   7. the mirrored form passes 1–6 as well
//   8. the piece sequence is drawable under the 7-bag rule with one hold slot,
//      and the stated `bag` numbers match a feasible draw witness
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let QUIZ = null;
try { QUIZ = require('../tools/ai-coach/quiz/quiz-core.js'); } catch { /* check 4/6 unavailable */ }

export const W = 10, H = 24;
export const TYPES = ['i', 'o', 't', 's', 'z', 'j', 'l'];
const key = (x, y) => x + ',' + y;

// ---------- boards ----------
// A board is a Map "x,y" -> type letter ('x' = gray/garbage cell).
export function boardFromStrLines(lines) {
  // lines: fumen field.str() output, line 0 = top (y = 22), extra trailing line ignored
  const b = new Map();
  for (let i = 0; i < 23 && i < lines.length; i++) {
    const y = 22 - i, line = lines[i];
    for (let x = 0; x < 10 && x < line.length; x++) {
      const ch = line[x];
      if (ch !== '_' && ch !== ' ') b.set(key(x, y), ch.toLowerCase());
    }
  }
  return b;
}
export function boardFromRows(rows) {
  // rows: strings, top row first, letters = piece types, '.'/' ' empty, '#'/'X' gray
  const b = new Map();
  rows.forEach((line, i) => {
    const y = rows.length - 1 - i;
    for (let x = 0; x < 10 && x < line.length; x++) {
      const ch = line[x];
      if (ch === '.' || ch === ' ') continue;
      b.set(key(x, y), ch === '#' ? 'x' : ch.toLowerCase());
    }
  });
  return b;
}
export function boardsEqual(a, b) {
  if (a.size !== b.size) return false;
  for (const [k, v] of a) if (b.get(k) !== v) return false;
  return true;
}
export function boardMinus(a, b) { const out = new Map(a); for (const k of b.keys()) out.delete(k); return out; }
export function clearFullRows(board) {
  const full = [];
  for (let y = 0; y < H; y++) { let n = 0; for (let x = 0; x < W; x++) if (board.has(key(x, y))) n++; if (n === W) full.push(y); }
  if (!full.length) return { board, lines: 0 };
  const out = new Map();
  for (const [k, v] of board) {
    const [x, y] = k.split(',').map(Number);
    if (full.includes(y)) continue;
    const drop = full.filter((fy) => fy < y).length;
    out.set(key(x, y - drop), v);
  }
  return { board: out, lines: full.length };
}
function quizBoard(board, extra) {
  const B = Array.from({ length: H }, () => Array(W).fill(null));
  for (const [k, v] of board) { const [x, y] = k.split(',').map(Number); if (y < H) B[y][x] = v; }
  if (extra) for (const [x, y] of extra) if (y < H) B[y][x] = 'x';
  return B;
}
export function reachable(board, t, cells) {
  if (!QUIZ) return null; // unknown
  return !!QUIZ.pathTo(quizBoard(board), t, cells);
}
export function restsOn(board, cells) {
  const own = new Set(cells.map(([x, y]) => key(x, y)));
  return cells.some(([x, y]) => y === 0 || (board.has(key(x, y - 1)) && !own.has(key(x, y - 1))));
}

// ---------- shapes / spins ----------
const SH = { i: [[0, 0], [1, 0], [2, 0], [3, 0]], o: [[0, 0], [1, 0], [0, 1], [1, 1]], t: [[0, 0], [1, 0], [2, 0], [1, 1]], s: [[0, 0], [1, 0], [1, 1], [2, 1]], z: [[1, 0], [2, 0], [0, 1], [1, 1]], j: [[0, 0], [1, 0], [2, 0], [0, 1]], l: [[0, 0], [1, 0], [2, 0], [2, 1]] };
export function rotationsOf(t) {
  const out = []; let c = SH[t];
  for (let i = 0; i < 4; i++) {
    const mx = Math.min(...c.map((p) => p[0])), my = Math.min(...c.map((p) => p[1]));
    const n = c.map(([x, y]) => [x - mx, y - my]);
    const k = n.map((p) => p.join()).sort().join(';');
    if (!out.some((o) => o.k === k)) out.push({ k, cells: n });
    c = c.map(([x, y]) => [y, -x]);
  }
  return out.map((o) => o.cells);
}
export function rotOf(t, cells) {
  const mx = Math.min(...cells.map((c) => c[0])), my = Math.min(...cells.map((c) => c[1]));
  const norm = cells.map(([x, y]) => [x - mx, y - my]).map((p) => p.join()).sort().join(';');
  const rots = rotationsOf(t);
  for (let r = 0; r < rots.length; r++) if (rots[r].map((p) => p.join()).sort().join(';') === norm) return r;
  return -1;
}
export function classifySpin(board, piece) {
  // board: Map WITHOUT the piece. Returns {spin, lines, rot} or null when the piece
  // placed on board is not a valid line-clearing move. For a T piece, applies the
  // 3-corner rule; front corners decide mini vs full for 1-line spins.
  const withPiece = new Map(board);
  for (const [x, y] of piece.c) withPiece.set(key(x, y), piece.t);
  // Lines cleared BY this piece = full rows among the rows the piece spans. (Schematic
  // mid-game boards can contain other full rows that belong to the pre-existing stack;
  // on real play boards the two counts coincide.)
  let lines = 0;
  for (const y of new Set(piece.c.map((c) => c[1]))) {
    let n = 0; for (let x = 0; x < W; x++) if (withPiece.has(key(x, y))) n++;
    if (n === W) lines++;
  }
  if (!lines) return null;
  const rot = rotOf(piece.t, piece.c);
  if (piece.t !== 't') return { spin: null, lines, rot };
  // T center = the cell adjacent to the other three
  let center = null;
  for (const c of piece.c) {
    const adj = piece.c.filter((o) => Math.abs(o[0] - c[0]) + Math.abs(o[1] - c[1]) === 1).length;
    if (adj === 3) center = c;
  }
  if (!center) return null;
  const [cx, cy] = center;
  const filledAt = (x, y) => x < 0 || x >= W || y < 0 || withPiece.has(key(x, y)) && !(piece.c.some(([a, b]) => a === x && b === y));
  const corners = [[cx - 1, cy - 1], [cx + 1, cy - 1], [cx - 1, cy + 1], [cx + 1, cy + 1]];
  const filledCount = corners.filter(([x, y]) => filledAt(x, y)).length;
  if (filledCount < 3) return { spin: null, lines, rot, notSpin: true };
  // pointing direction by rot: 0 = up, 1 = right, 2 = down, 3 = left (spawn orientation points up)
  const front = { 0: [corners[2], corners[3]], 1: [corners[1], corners[3]], 2: [corners[0], corners[1]], 3: [corners[0], corners[2]] }[rot] || [];
  const frontFilled = front.filter(([x, y]) => filledAt(x, y)).length;
  let spin = lines === 3 ? 'tst' : lines === 2 ? 'tsd' : 'tss';
  if (lines === 1 && frontFilled < 2) spin = 'mini';
  return { spin, lines, rot };
}

// ---------- after / support ----------
// Minimal prerequisites: j depends on i when a cell of j rests directly on a cell of i.
// Then repair: if some topological order breaks support or reachability, add the
// blocking piece as a successor constraint; fall back to the full chain if needed.
export function computeAfter(book, startBoard) {
  const n = book.length;
  const after = Array.from({ length: n }, () => new Set());
  const cellOwner = new Map();
  book.forEach((p, i) => p.c.forEach(([x, y]) => cellOwner.set(key(x, y), i)));
  book.forEach((p, j) => {
    for (const [x, y] of p.c) {
      const below = key(x, y - 1);
      if (cellOwner.has(below) && cellOwner.get(below) !== j) after[j].add(cellOwner.get(below));
    }
  });
  const orders = (aft) => topoOrders(aft, n, 25); // sampled verification: full enumeration x pathTo is too slow on many-piece stages
  let ords = orders(after);
  if (!ords.length) return book.map((_, i) => Array.from({ length: i }, (_, k) => k)); // cycle -> chain
  if (ords.every((o) => orderOk(book, startBoard, o))) return after.map((s) => [...s].sort((a, b) => a - b));
  // repair attempts: for each failing order, find first failing piece and a blocker
  for (let iter = 0; iter < 24; iter++) {
    const bad = ords.find((o) => !orderOk(book, startBoard, o));
    if (!bad) return after.map((s) => [...s].sort((a, b) => a - b));
    const fail = firstFailing(book, startBoard, bad);
    if (!fail) break;
    // pieces placed before the failing one that are not its prerequisites may block it:
    // require the failing piece to come before each earlier non-prerequisite piece that
    // intersects its drop columns... conservative: before ALL earlier non-prereq pieces
    // that share a column with it.
    const posInOrder = bad.indexOf(fail.piece);
    let added = false;
    for (let k = 0; k < posInOrder; k++) {
      const m = bad[k];
      if (after[fail.piece].has(m)) continue;
      const cols = new Set(book[fail.piece].c.map(([x]) => x));
      if (book[m].c.some(([x]) => cols.has(x))) { after[m].add(fail.piece); added = true; }
    }
    if (!added) break;
    ords = orders(after);
    if (!ords.length) break;
  }
  return book.map((_, i) => Array.from({ length: i }, (_, k) => k)); // fallback: book order only
}
export function topoOrders(after, n, cap = 200) {
  const out = [];
  const indeg = after.map((s) => new Set(s));
  const used = new Array(n).fill(false);
  const cur = [];
  (function dfs() {
    if (out.length >= cap) return;
    if (cur.length === n) { out.push([...cur]); return; }
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      let ready = true;
      for (const p of indeg[i]) if (!used[p]) { ready = false; break; }
      if (!ready) continue;
      used[i] = true; cur.push(i); dfs(); cur.pop(); used[i] = false;
      if (out.length >= cap) return;
    }
  })();
  return out;
}
function orderOk(book, startBoard, order) { return firstFailing(book, startBoard, order) === null; }
function firstFailing(book, startBoard, order) {
  const board = new Map(startBoard);
  for (const i of order) {
    const p = book[i];
    if (!restsOn(board, p.c)) return { piece: i, why: 'float' };
    const r = reachable(board, p.t, p.c);
    if (r === false) return { piece: i, why: 'unreachable' };
    for (const [x, y] of p.c) board.set(key(x, y), p.t);
  }
  return null;
}

// ---------- bag rule (check 8) ----------
// DFS over draw/hold states. Returns a witness {bags: [bagPerPlacement]} or null.
// holdType (optional) forces the first draw to be held before anything is placed.
export function bagWitness(seqTypes, holdType = null, statedBags = null) {
  const n = seqTypes.length;
  const FULL = 0b1111111;
  const bit = (t) => 1 << TYPES.indexOf(t);
  const memo = new Set(), onStack = new Set();
  let budget = 80000; // abort pathological searches; caller treats null as "not proven drawable"
  // state: pos, mask (types drawn in current bag), bagIdx, cur, curBag, hold, holdBag
  function dfs(pos, mask, bagIdx, cur, curBag, hold, holdBag, bags) {
    if (pos === n) return bags;
    if (--budget < 0) return null;
    const mk = [pos, mask, bagIdx, cur, curBag, hold, holdBag].join('|');
    if (memo.has(mk) || onStack.has(mk)) return null;
    onStack.add(mk);
    const out = dfsInner(pos, mask, bagIdx, cur, curBag, hold, holdBag, bags);
    onStack.delete(mk);
    if (!out) memo.add(mk);
    return out;
  }
  function dfsInner(pos, mask, bagIdx, cur, curBag, hold, holdBag, bags) {
    // place current
    if (cur !== null && cur === seqTypes[pos] && (statedBags === null || statedBags[pos] === curBag)) {
      const r = dfs(pos + 1, mask, bagIdx, null, 0, hold, holdBag, [...bags, curBag]);
      if (r) return r;
    }
    // swap (place hold via swap, or hold the current piece)
    if (cur !== null && hold === null) {
      const r = dfs(pos, mask, bagIdx, null, 0, cur, curBag, bags);
      if (r) return r;
    } else if (cur !== null && hold !== null) {
      const r = dfs(pos, mask, bagIdx, hold, holdBag, cur, curBag, bags);
      if (r) return r;
    } else if (cur === null && hold !== null) {
      const r = dfs(pos, mask, bagIdx, hold, holdBag, null, 0, bags);
      if (r) return r;
    }
    // draw next piece
    if (cur === null) {
      let m = mask, b = bagIdx;
      if (m === FULL) { m = 0; b = bagIdx + 1; }
      for (const t of TYPES) {
        if (m & bit(t)) continue;
        const r = dfs(pos, m | bit(t), b, t, b, hold, holdBag, bags);
        if (r) return r;
      }
    }
    return null;
  }
  if (holdType !== null) {
    // first draw is the held piece
    return dfs(0, bit(holdType), 1, null, 0, holdType, 1, []);
  }
  return dfs(0, 0, 1, null, 0, null, 0, []);
}
export function assignBags(seqTypes, holdType = null) {
  const w = bagWitness(seqTypes, holdType, null);
  return w; // array of bag numbers per placement, or null
}

// ---------- rows / empty (opener-lib semantics) ----------
export function rowsEmpty(book, thenPieces) {
  let maxY = -1;
  for (const p of book) for (const [, y] of p.c) maxY = Math.max(maxY, y);
  for (const p of thenPieces || []) for (const [, y] of p.c) maxY = Math.max(maxY, y);
  const rows = new Array(maxY + 1).fill(0), empty = new Array(maxY + 1).fill(0);
  for (const p of book) for (const [x, y] of p.c) rows[y] |= 1 << x;
  if (thenPieces && thenPieces.length) for (const [x, y] of thenPieces[0].c) empty[y] |= 1 << x;
  return { rows, empty };
}

// ---------- mirroring ----------
const MIR = { j: 'l', l: 'j', s: 'z', z: 's' };
export const mirrorType = (t) => MIR[t] || t;
export function mirrorCells(cells) { return cells.map(([x, y]) => [W - 1 - x, y]); }
export function mirrorBoard(board) { const out = new Map(); for (const [k, v] of board) { const [x, y] = k.split(',').map(Number); out.set(key(W - 1 - x, y), mirrorType(v)); } return out; }
export function mirrorEntry(e) {
  const mp = (p) => ({ ...p, t: mirrorType(p.t), c: mirrorCells(p.c) });
  const out = { ...e, book: e.book.map(mp) };
  if (e.then) out.then = e.then.map((p) => ({ ...p, t: mirrorType(p.t), c: mirrorCells(p.c), rot: p.rot === 1 ? 3 : p.rot === 3 ? 1 : p.rot }));
  if (e.hold) out.hold = mirrorType(e.hold);
  const { rows, empty } = rowsEmpty(out.book, out.then);
  out.rows = rows; out.empty = empty;
  return out;
}

// ---------- the checks ----------
// ctx: {startBoard: Map, expectedBoard: Map|null} — expectedBoard is the fumen stage's
// final board (book ∪ then ∪ startBoard). Check 1 is skipped when null.
export function checkEntry(e, ctx = {}) {
  const fails = [];
  const startBoard = ctx.startBoard || new Map();
  const bookBoard = new Map(startBoard);
  // 2. overlaps
  const seen = new Map();
  const allPieces = [...e.book, ...(e.then || [])];
  for (const p of allPieces) for (const [x, y] of p.c) {
    const k = key(x, y);
    if (seen.has(k) || startBoard.has(k)) fails.push('overlap at ' + k);
    seen.set(k, p.t);
  }
  if (fails.length) return fails;
  for (const p of e.book) for (const [x, y] of p.c) bookBoard.set(key(x, y), p.t);
  // 1. union == expected board
  if (ctx.expectedBoard) {
    const union = new Map(bookBoard);
    for (const p of e.then || []) for (const [x, y] of p.c) union.set(key(x, y), p.t);
    if (!boardsEqual(union, ctx.expectedBoard)) fails.push('check1: book+then != fumen stage board');
  }
  // 3+4 in book order
  const f0 = firstFailing(e.book, startBoard, e.book.map((_, i) => i));
  if (f0) fails.push(`check${f0.why === 'float' ? 3 : 4}: piece ${f0.piece} ${f0.why} in book order`);
  // 5. then validity
  if (e.then && e.then.length) {
    const boardBefore = new Map(bookBoard);
    for (const tp of e.then) {
      const cls = classifySpin(boardBefore, tp);
      if (!cls) { fails.push('check5: then piece clears no lines'); break; }
      if (tp.spin !== undefined && cls.spin !== tp.spin) fails.push(`check5: spin is ${cls.spin}, entry says ${tp.spin}`);
      if (tp.lines !== undefined && cls.lines !== tp.lines) fails.push(`check5: lines ${cls.lines} != ${tp.lines}`);
      if (cls.notSpin) fails.push('check5: T placement is not a T-spin by the 3-corner rule');
      for (const [x, y] of tp.c) boardBefore.set(key(x, y), tp.t);
      const cleared = clearFullRows(boardBefore);
      boardBefore.clear(); for (const [k, v] of cleared.board) boardBefore.set(k, v);
    }
  }
  // 6. every after-ordering
  if (e.book.length > 1) {
    const after = e.book.map((p) => p.after || []);
    const ords = topoOrders(after, e.book.length, 400);
    for (const o of ords) {
      const f = firstFailing(e.book, startBoard, o);
      if (f) { fails.push(`check6: order ${o.join(',')} fails at piece ${f.piece} (${f.why})`); break; }
    }
  }
  // 8. bag rule
  const seq = [...e.book.map((p) => p.t), ...(e.then || []).map((p) => p.t)];
  const stated = [...e.book.map((p) => p.bag || null), ...(e.then || []).map((p) => p.bag || null)];
  const w = bagWitness(seq, e.hold || null, stated.some((b) => b === null) ? null : stated);
  if (!w) fails.push('check8: bag rule violated (sequence not drawable under 7-bag + hold, or stated bags inconsistent)');
  else if (stated.some((b) => b === null)) { /* bags unstated: feasibility alone passes */ }
  return fails;
}
export function checkEntryWithMirror(e, ctx = {}) {
  const fails = checkEntry(e, ctx);
  if (fails.length) return fails;
  const mctx = {};
  if (ctx.startBoard) mctx.startBoard = mirrorBoard(ctx.startBoard);
  if (ctx.expectedBoard) mctx.expectedBoard = mirrorBoard(ctx.expectedBoard);
  const mf = checkEntry(mirrorEntry(e), mctx);
  for (const f of mf) fails.push('mirror: ' + f);
  return fails;
}

// ---------- gray (base) helpers ----------
// Owner rule: gray cells in a source diagram/fumen are a free-fill foundation
// ("fill it flat with anything"), the same role as '#' in hd-mids — unless the
// gray is sequential graying (see fumenStages), where the identity comes from
// earlier pages' operations. A gray region is a valid foundation iff it has
// no gaps: no empty cell enclosed within/under the gray region. A gap is an
// empty cell that cannot be reached by flood-filling empty space from above
// the board AND has a gray cell somewhere above it in its column.
// board: Map "x,y" -> type ('x' = gray). Returns the list of gap cells [x,y].
export function grayGaps(board) {
  if (!board.size) return [];
  let maxY = -1;
  for (const k of board.keys()) { const y = Number(k.split(',')[1]); if (y > maxY) maxY = y; }
  const seen = new Set();
  const stack = [];
  for (let x = 0; x < W; x++) stack.push([x, maxY + 1]);
  while (stack.length) {
    const [x, y] = stack.pop();
    if (x < 0 || x >= W || y < 0 || y > maxY + 1) continue;
    const k = key(x, y);
    if (seen.has(k) || board.has(k)) continue;
    seen.add(k);
    stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
  }
  const gaps = [];
  for (let x = 0; x < W; x++) {
    let grayAbove = false;
    for (let y = maxY; y >= 0; y--) {
      const v = board.get(key(x, y));
      if (v === 'x') { grayAbove = true; continue; }
      if (v !== undefined) continue;
      if (grayAbove && !seen.has(key(x, y))) gaps.push([x, y]);
    }
  }
  return gaps;
}
// Split a board into its gray base cells and its colored cells.
export function splitBase(board) {
  const base = new Map(), colored = new Map();
  for (const [k, v] of board) (v === 'x' ? base : colored).set(k, v);
  return { base, colored };
}

// ---------- fumen -> stages ----------
// pages: tetris-fumen decoded pages. Returns {stages, needsCheck: [{pages, reason}]}
// A stage = {startBoard, placements: [{t, c}], clearPiece: {t,c}|null, pageRange: [a,b]}
// where the stage's final board (before clear) = startBoard + placements + clearPiece.
export function fumenStages(pages, Mino) {
  let boards;
  try {
    boards = pages.map((pg) => boardFromStrLines(pg.field.str({ reduced: false }).split('\n')));
  } catch (e) {
    // some fumens (e.g. multi-solution sets from newer editors) contain page fields
    // tetris-fumen cannot render; nothing about them is derivable -> needsCheck
    return { stages: [], needsCheck: [{ pages: [1, pages.length], reason: 'fumen page field not readable by tetris-fumen (' + String(e).slice(0, 60) + ')' }], grayResolved: 0 };
  }
  // Sequential graying (owner rule): later pages often re-draw earlier steps'
  // pieces in gray (color removed for display). A cell that turns gray keeps
  // the identity given by the earlier operation that placed it — it is a book
  // piece, not free-fill base. Only gray present on the first page of a stage
  // with no operation history is free-fill base. `resolved[i]` is page i's
  // board with graying undone; transitions are validated against the raw page
  // modulo graying (a raw 'x' accepts any resolved color at that cell).
  let grayResolved = 0;
  const matchModuloGraying = (cand, raw) => {
    let grayed = 0;
    for (const [k, v] of raw) {
      const cv = cand.get(k);
      if (cv === undefined) return -1;
      if (v === 'x') { if (cv !== 'x') grayed++; }
      else if (cv !== v) return -1;
    }
    for (const k of cand.keys()) if (!raw.has(k)) return -1;
    return grayed;
  };
  const resolved = [boards[0]];
  const trans = []; // per page i: {piece, lines} | null
  for (let i = 0; i < pages.length - 1; i++) {
    const B = resolved[i], N = boards[i + 1];
    const op = pages[i].operation;
    let piece = null, ok = false, lines = 0, candidate = null;
    const tryCandidate = (placed, pc) => {
      const g0 = matchModuloGraying(placed, N);
      if (g0 >= 0) { candidate = placed; grayResolved += g0; return true; }
      const cleared = clearFullRows(placed);
      if (cleared.lines) {
        const g1 = matchModuloGraying(cleared.board, N);
        if (g1 >= 0) { candidate = cleared.board; lines = cleared.lines; grayResolved += g1; return true; }
      }
      return false;
    };
    if (op) {
      try {
        const cells = Mino.from(op).positions().map((p) => [p.x, p.y]);
        const placed = new Map(B); for (const [x, y] of cells) placed.set(key(x, y), op.type.toLowerCase());
        if (tryCandidate(placed)) { piece = { t: op.type.toLowerCase(), c: cells }; ok = true; }
      } catch { /* fall through to diff */ }
    }
    if (!ok) {
      // diff-based: added cells must be exactly one piece; cells that merely
      // turned gray are neither added nor removed (identity from history)
      const added = [], removed = [];
      for (const [k, v] of N) {
        if (!B.has(k)) { if (v !== 'x') added.push([k, v]); else removed.push([k, v]); }
        else if (B.get(k) !== v && v !== 'x') removed.push([k, v]);
      }
      for (const [k, v] of B) if (!N.has(k)) removed.push([k, v]);
      if (added.length === 4 && new Set(added.map(([, v]) => v)).size === 1) {
        const placed = new Map(B);
        for (const [k, v] of added) placed.set(k, v);
        const pc = { t: added[0][1], c: added.map(([k]) => k.split(',').map(Number)) };
        if (tryCandidate(placed, pc)) { piece = pc; ok = true; }
      }
    }
    trans.push(ok ? { piece, lines } : null);
    resolved.push(ok ? candidate : N);
  }
  const stages = [], needsCheck = [];
  let cur = null; // {startBoard, startPage, placements}
  const openStage = (i) => { cur = { startBoard: resolved[i], startPage: i, placements: [] }; };
  const closeStage = (endPage, clearPiece, lines) => {
    if (cur && (cur.placements.length || clearPiece)) stages.push({ ...cur, endPage, clearPiece: clearPiece || null, lines: lines || 0 });
    cur = null;
  };
  openStage(0);
  for (let i = 0; i < pages.length - 1; i++) {
    const tr = trans[i];
    if (!tr) {
      // messy transition: close any open run as needsCheck (positions not derivable)
      if (cur && cur.placements.length) needsCheck.push({ pages: [cur.startPage, i + 1], reason: 'page transition is not a single-piece placement (multiple pieces changed, animation frame, or branch)' });
      cur = null;
      // resync: next stage starts at page i+1 if it is a plausible fresh board
      openStage(i + 1);
      continue;
    }
    if (!cur) openStage(i);
    if (tr.lines) {
      closeStage(i + 1, tr.piece, tr.lines);
      openStage(i + 1);
    } else {
      cur.placements.push(tr.piece);
    }
  }
  if (cur && cur.placements.length) closeStage(pages.length - 1, null, 0);
  return { stages, needsCheck, grayResolved };
}

// Build a spec-format entry from a stage. Returns {entry} or {error}.
export function entryFromStage(stage, meta) {
  const book = stage.placements.map((p) => ({ t: p.t, c: p.c }));
  const then = [];
  if (stage.clearPiece) {
    const boardBefore = new Map(stage.startBoard);
    for (const p of book) for (const [x, y] of p.c) boardBefore.set(key(x, y), p.t);
    const cls = classifySpin(boardBefore, stage.clearPiece);
    if (!cls) return { error: 'clearing piece does not clear lines on the built board' };
    const tp = { t: stage.clearPiece.t, c: stage.clearPiece.c, lines: cls.lines, rot: cls.rot };
    if (cls.spin) tp.spin = cls.spin;
    then.push(tp);
  }
  const seq = [...book.map((p) => p.t), ...then.map((p) => p.t)];
  const bags = assignBags(seq, meta.hold || null);
  if (!bags) return { error: 'bag rule violated' };
  book.forEach((p, i) => { p.bag = bags[i]; });
  then.forEach((p, i) => { p.bag = bags[book.length + i]; });
  const after = computeAfter(book, stage.startBoard);
  book.forEach((p, i) => { p.after = after[i]; });
  const { rows, empty } = rowsEmpty(book, then);
  const entry = {
    name: meta.name, stage: meta.stageLabel || '1巡目',
    source: meta.source, mirror: true,
    book, then, rows, empty,
  };
  if (meta.en) entry.en = meta.en;
  if (meta.hold) entry.hold = meta.hold;
  const expected = new Map(stage.startBoard);
  for (const p of book) for (const [x, y] of p.c) expected.set(key(x, y), p.t);
  for (const p of then) for (const [x, y] of p.c) expected.set(key(x, y), p.t);
  entry._expected = expected; entry._startBoard = stage.startBoard;
  return { entry };
}
