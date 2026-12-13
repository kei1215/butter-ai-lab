// T-spin Keeper: the search and the board value (2026-12-13, user: できるだけTspin(ドネイト・テンプレ)のみを見る戦い方のbotも
// 作ってほしい TSTとTSDのみ / できるだけ遠くをみて判断してほしい / 最終的にTspinを維持しまくる 掘る時はゴミのみquad / B2B 切るのは禁止).
// A separate bot from Butter: it shares only the move generator of the project (ai-spin-planner.js: SRS+ moves, 180s,
// all-mini+ spin rules), everything else is its own.
//  - Clears: T-spin Double and T-spin Triple are the goal. A Quad is allowed only when it digs garbage (2+ of its 4 rows are
//    garbage). Every other clear that keeps B2B (T-spin Single, minis, other spins, a Quad of its own stack) costs a lot, so
//    it is only taken when the line would otherwise top out. A clear that breaks B2B (a plain Single / Double / Triple) is
//    never taken (only ahead of a certain top-out, if `breakToLive` is set; off by default: the user forbade breaking).
//  - Look-ahead: a beam search through every known piece (current, hold and the whole queue it is given), widened step by step
//    (24, 64, 160, 400 ... lines) while the time / work budget lasts, so the best finished pass is always ready (anytime).
//  - The board at the end of a line: ready TSD / TST slots (with the T in hand or coming), slots one piece short, sealed holes,
//    height, bumpiness, a template's cells if one is being built.
import SP from "../patch/ai-src/engine/ai-spin-planner.js";

export const W = 10, FULL = (1 << W) - 1;
// Math taken once: in a sandbox (the Node bench runs packages in vm contexts) every global lookup is slow
const imul = Math.imul, clz32 = Math.clz32, mabs = Math.abs, mmin = Math.min, mmax = Math.max, now = () => Date.now();
export const DEFAULTS = {
  tsd: 1000, tst: 2600,           // reward of each T-spin Double / Triple
  b2bStep: 40,                    // a little more for each link of the B2B chain (B2B kill: the chain is the weapon)
  digQuad: 500,                   // a Quad that clears 2+ garbage rows
  offStyle: -400000,              // a clear that keeps B2B but is not a TSD / TST / garbage Quad
  breakB2B: -1e7,                 // a plain clear (breaks B2B, or is not a T-spin at the start)
  dead: -1e8,
  wastedT: -1e6,                  // a T used for anything but a TSD / TST (2026-12-13, user: Tミノを無駄にするのも禁止 /
                                  // TSDまたはTSTを作れないTを作った時点でアウト): counted as a loss, the same as topping out
  tstOnly: false,                 // (user: TSTのみでやるのはどう?) a TSD counts as an off-style clear: only TSTs are aimed at
  tsdSlot: 320, tstSlot: 900,     // ready slots on the board at the end of the line
  slotNear: 0.45,                 // a slot one or two cells short counts this much (times 0.5 per missing cell)
  tInHand: 160,                   // a ready slot and a T in hold / current at the end of the line
  sealed: -160, covered: -18,     // holes no piece can reach / empty cells under a block (not in a slot)
  bump: -9, bumpSq: -2, height: -14, highSq: -3.5, highFrom: 6, danger: -400, dangerFrom: 16,
  well: -45,                      // each row of a 1-wide well past the first (+ squared past 3): only an I fits there
  tpl: 140,                       // a template piece placed exactly
  shapeFill: 10, shapeBlock: -60, // mid-game template target: each of its cells filled / each of its open or T cells covered
  decay: 0.985,                   // later rewards count slightly less (they are less sure)
  widths: [24, 64, 160, 400, 900], // beam widths tried in order
  maxWork: 0,                     // stop after this many placements generated (0 = only the time budget); bench uses it
  breakToLive: false,
  digSpin: null,                  // set (e.g. -300) to let any B2B-keeping spin clear dig garbage; null = the user's rule (Quads only)
};

let tablesSet = false;
export function setTables(T) { SP.setTables(T); tablesSet = true; }

const popc = (m) => { m -= (m >> 1) & 0x55555555; m = (m & 0x33333333) + ((m >> 2) & 0x33333333); return (((m + (m >> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24; };

// place a piece (rows top first); returns the new rows, lines cleared and garbage rows among them (garbage = the bottom g rows)
function placeOn(rows, shape, p, g) {
  const H = rows.length, next = rows.slice();
  let topCell = H;
  for (const [cx, cy] of shape) { const y = p.y + cy; if (y < 0) { topCell = -1; continue; } next[y] |= 1 << (p.x + cx); if (y < topCell) topCell = y; }
  let lines = 0, gl = 0; const kept = [];
  for (let y = 0; y < H; y++) { if (next[y] === FULL) { lines++; if (y >= H - g) gl++; } else kept.push(next[y]); }
  while (kept.length < H) kept.unshift(0);
  return { rows: kept, lines, gl, topCell };
}

function heights(rows) {
  const H = rows.length, h = new Array(W).fill(0);
  let seen = 0;
  for (let y = 0; y < H && seen !== FULL; y++) { const m = rows[y] & ~seen; if (!m) continue; for (let x = 0; x < W; x++) if (m >> x & 1) h[x] = H - y; seen |= rows[y]; }
  return h;
}
const filled = (rows, x, y) => x < 0 || x >= W || y >= rows.length || (y >= 0 && (rows[y] >> x & 1) === 1);

// T-spin slots on the board. Each is a T place (pointing down = TSD, upright on its side = TST) with its rows full but for the
// T, the corners a T-spin needs, and a way in from above. `miss` = cells still missing in its rows (0 = ready).
// Candidates come from bit masks of each row pair (speed: this runs for every line of the search).
function slots(rows, h, top) {
  const H = rows.length; let tsd = 0, tst = 0, tsdN = 0, tstN = 0; const cells = [];
  const IN = 0b0111111110;   // x = 1..8
  for (let y = mmax(1, top - 1); y < H - 1; y++) {
    const rm = rows[y - 1], r0 = rows[y], r1 = rows[y + 1];
    const p0 = popc(r0), p1 = popc(r1);
    // TSD: T pointing down, centre (x, y): cells (x-1..x+1, y) and (x, y+1); its rows may miss 3 cells at most
    if (p0 >= 4 && p1 >= 6) {
      let m = ~r1 & (r1 << 1) & (r1 >> 1) & ~r0 & ~(r0 << 1) & ~(r0 >> 1) & IN;
      for (; m; m &= m - 1) {
        const x = 31 - clz32(m & -m);
        const tl = filled(rows, x - 1, y - 1), tr = filled(rows, x + 1, y - 1);
        if (tl === tr || filled(rows, x, y - 1)) continue;
        // the way in: the open top corner and the centre column are clear up to the sky
        const ox = tl ? x + 1 : x - 1;
        if (H - h[x] <= y || H - h[ox] <= y) continue;
        const miss = (7 - p0) + (9 - p1);
        if (miss > 3) continue;
        const v = miss === 0 ? 1 : 0.5 ** miss; if (v > tsd) tsd = v;
        if (!miss) { tsdN++; cells.push(y * W + x - 1, y * W + x, y * W + x + 1, (y + 1) * W + x); }
      }
    }
    // TST: T on its side, centre (x, y), cells (x, y-1..y+1) and the nub at (x-1, y) or (x+1, y)
    if (p0 >= 5 && p1 >= 6 && popc(rm) >= 6) {
      const col = ~rm & ~r0 & ~r1 & FULL;   // the centre column is open in all three rows
      for (const d of [-1, 1]) {
        // nub open in r0, roof over the nub and the far corner filled in rm, bottom corners filled in r1
        let m = col & (d < 0 ? (~r0 << 1) & (rm << 1) & (rm >> 1) & (r1 << 1) & (r1 >> 1) : (~r0 >> 1) & (rm >> 1) & (rm << 1) & (r1 >> 1) & (r1 << 1)) & IN;
        for (; m; m &= m - 1) {
          const x = 31 - clz32(m & -m), nx = x + d, fx = x + 2 * d;
          // the way in (the SRS TST kick): a T flat on the roof one row above the slot, its stem up at x+d, turned into the
          // slot. That row needs x, x+d, x+2d open; the row above it x closed (so the easier kicks fail) and x+d open.
          if (fx < 0 || fx >= W || y < 3) continue;
          if (filled(rows, x, y - 2) || filled(rows, nx, y - 2) || filled(rows, fx, y - 2) || filled(rows, nx, y - 3)) continue;
          if (H - h[nx] < y - 3 || H - h[fx] < y - 2) continue;
          const roof = filled(rows, x, y - 3) ? 0 : 1;   // the cell over the slot (often the last piece placed: a donation)
          const miss = (9 - popc(rm)) + (8 - p0) + (9 - p1) + roof;
          if (miss > 3) continue;
          const v = miss === 0 ? 1 : 0.5 ** miss; if (v > tst) tst = v;
          if (!miss) { tstN++; cells.push((y - 1) * W + x, y * W + x, (y + 1) * W + x, y * W + nx); }
        }
      }
    }
  }
  return { tsd, tst, tsdN, tstN, cells };
}

// sealed: empty cells no piece can reach (flood from the top, sideways under overhangs); covered: empty cells with a block above
function holes(rows, top, slotCells) {
  const H = rows.length; let reach = FULL, above = 0, sealed = 0, covered = 0;
  for (let y = top; y < H; y++) {
    const empty = ~rows[y] & FULL; let r = reach & empty;
    for (let k = 0; k < W; k++) { const m = r | (((r << 1) | (r >> 1)) & empty); if (m === r) break; r = m; }
    reach = r;
    for (let b = empty & above; b; b &= b - 1) { const x = 31 - clz32(b & -b); if (slotCells.length && slotCells.includes(y * W + x)) continue; if (!(r >> x & 1)) sealed++; else covered++; }
    above |= rows[y];
  }
  return { sealed, covered };
}

export function boardValue(rows, P, tHand, incoming) {
  let top = 0; while (top < rows.length && !rows[top]) top++;
  const h = heights(rows), s = slots(rows, h, top), ho = holes(rows, top, s.cells);
  let v = 0, bump = 0, maxH = 0, wells = 0;
  for (let x = 0; x < W; x++) { if (h[x] > maxH) maxH = h[x]; if (x < W - 1) { const d = mabs(h[x] - h[x + 1]); bump += d; v += P.bumpSq * d * d; } }
  // wells: a 1-wide column below both sides (an edge column: below its one side). Only an I fills it, and the rows beside it
  // can then only go with a Quad, which the bot does not want on its own stack: each row of depth past 1 costs
  for (let x = 0; x < W; x++) { const l = x > 0 ? h[x - 1] : 99, r = x < W - 1 ? h[x + 1] : 99, d = mmin(l, r) - h[x]; if (d > 1) wells += d - 1 + (d > 3 ? (d - 3) * (d - 3) : 0); }
  const eff = maxH + mmin(12, incoming || 0);
  v += P.bump * bump + P.height * maxH + P.well * wells + P.sealed * ho.sealed + P.covered * ho.covered;
  if (eff > P.highFrom) v += P.highSq * (eff - P.highFrom) ** 2;
  if (eff > P.dangerFrom) v += P.danger * (eff - P.dangerFrom);
  // slots: the best TST and TSD (ready = 1, one / two cells short = less), plus each extra ready slot a little
  const ready = s.tsdN + s.tstN;
  v += P.tstSlot * (s.tst < 1 ? s.tst * P.slotNear : 1) + P.tsdSlot * (s.tsd < 1 ? s.tsd * P.slotNear : 1);
  if (ready > 1) v += 0.35 * P.tsdSlot * mmin(2, ready - 1);
  if (ready && tHand) v += P.tInHand;
  return v;
}

// state: {rows (top first, H rows), cur, hold, queue[], b2b, combo, incoming (lines), g (garbage rows at the bottom),
// tpl: [{t, cells: Set of y*W+x}] template pieces still to place, holdAllowed}
const PIECE = { t: 1, s: 2, z: 3, l: 4, j: 5, i: 6, o: 7 };
export function* search(state, P0 = {}, out = {}) {
  const P = { ...DEFAULTS, ...P0 }, SH = SP.__shapes(), H = state.rows.length;
  const queue = (state.queue || []).filter((t) => SH[t]);
  const root = { rows: state.rows, cur: state.cur, hold: state.hold || null, qi: 0, b2b: state.b2b | 0, g: state.g | 0, inc: state.incoming | 0, score: 0, first: null, mult: 1, tpl: state.tpl || null, shape: state.shape || null, val: 0 };
  const depthMax = 1 + queue.length;
  let work = 0; const t0 = now();
  out.best = null; out.passes = 0; out.depth = 0;
  for (const width of P.widths) {
    let beam = [root], bestLeaf = null, d = 0;
    for (; d < depthMax && beam.length; d++) {
      const kids = new Map();
      for (const node of beam) {
        const opts = [[node.cur, node.hold, node.qi, false]];
        if (state.holdAllowed !== false) {
          if (node.hold && node.hold !== node.cur) opts.push([node.hold, node.cur, node.qi, true]);
          else if (!node.hold && node.qi < queue.length) opts.push([queue[node.qi], node.cur, node.qi + 1, true]);
        }
        let hb = 0; for (let y = 0; y < H; y++) if (node.rows[y]) { hb = H - y; break; }
        for (const [type, hold, qi, held] of opts) {
          if (!type) continue;
          const shape = SH[type];
          const ps = SP.placements(node.rows, type, 4, 19, hb >= 12 ? 5 : 3);
          work += ps.length;
          for (const p of ps) {
            const res = placeOn(node.rows, shape[p.r], p, node.g);
            const isT = type === "t", full = isT && p.spin === 2;
            let rw = 0, b2b = node.b2b, g = node.g - res.gl, inc = node.inc;
            if (res.topCell < H - 21) rw += P.dead;   // locked above the field
            if (res.lines) {
              if (full && res.lines >= 2) { rw += (res.lines === 3 ? P.tst : P.tstOnly ? P.offStyle : P.tsd) + P.b2bStep * mmin(b2b, 30); b2b++; inc = mmax(0, inc - (res.lines === 3 ? 6 : 4) - (b2b > 1 ? 1 : 0)); }
              else if (res.lines === 4) { rw += res.gl >= 2 ? P.digQuad : P.offStyle; b2b++; inc = mmax(0, inc - 4 - (b2b > 1 ? 1 : 0)); }
              else if (p.spin) { rw += P.digSpin != null && res.gl >= 1 ? P.digSpin : P.offStyle; b2b++; }   // digSpin: off unless asked (test of a looser rule)
              else { rw += P.breakToLive ? P.breakB2B : P.dead * 10; b2b = 0; }   // breaking B2B: never (user: 切るのは禁止), worse than topping out
            }
            if (isT && !(full && res.lines >= 2)) rw += P.wastedT;   // a T that is not a TSD / TST: out
            // template pieces placed exactly
            let tpl = node.tpl;
            if (tpl && tpl.length && !res.lines) {
              const key = shape[p.r].map(([cx, cy]) => (p.y + cy) * W + p.x + cx);
              const i = tpl.findIndex((m) => m.t === type && key.every((k) => m.cells.has(k)));
              if (i >= 0) { rw += P.tpl; tpl = tpl.slice(0, i).concat(tpl.slice(i + 1)); }
            } else if (res.lines) tpl = null;
            // mid-game template target (the shape fitted on the board now): its cells to fill and its open cells
            let shapeT = node.shape;
            if (shapeT && !res.lines) { for (const [cx, cy] of shape[p.r]) { const k = (p.y + cy) * W + p.x + cx; if (shapeT.fill.has(k)) rw += P.shapeFill; else if (shapeT.keep.has(k) && !full) rw += P.shapeBlock; } }
            else if (res.lines) shapeT = null;
            let cur, nq = qi;
            if (held && !node.hold) { cur = queue[nq]; nq++; } else { cur = queue[nq]; nq++; }
            // after the move the piece in hand is the next of the queue (hold kept / swapped as chosen)
            const child = { rows: res.rows, cur: cur || null, hold, qi: nq, b2b, g: mmax(0, g), inc, mult: node.mult * P.decay, tpl, shape: shapeT,
              score: node.score + rw * node.mult, first: node.first || { type, p, held, spin: p.spin, lines: res.lines } };
            const tHand = child.cur === "t" || child.hold === "t";
            child.val = child.score + (rw <= P.dead / 2 ? 0 : boardValue(child.rows, P, tHand, child.inc) * child.mult);
            let hk = (PIECE[child.hold] || 0) * 8 + (PIECE[child.cur] || 0);
            for (let y = 0; y < H; y++) hk = imul(hk ^ child.rows[y], 0x9e3779b1) >>> 0;
            const k = hk * 4096 + (child.qi & 4095);
            const old = kids.get(k); if (!old || old.val < child.val) kids.set(k, child);
          }
        }
        yield work;
      }
      const list = [...kids.values()].sort((a, b) => b.val - a.val);
      beam = list.slice(0, width);
      if (beam.length) bestLeaf = beam[0];
      if (P.timeMs && now() - t0 > P.timeMs && out.best) break;
    }
    if (bestLeaf && (d >= depthMax || !out.best)) { out.best = bestLeaf.first; out.value = bestLeaf.val; out.depth = d; out.width = width; out.passes++; }
    if (P.maxWork && work >= P.maxWork) break;
    if (P.timeMs && now() - t0 > P.timeMs) break;
  }
  out.work = work;
  return out.best;
}

// the bottom-first rows of a placement
export function cellsOf(type, p) { return SP.__shapes()[type][p.r].map(([cx, cy]) => [p.x + cx, p.y + cy]); }
export { SP };
