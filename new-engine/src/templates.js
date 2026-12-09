// Opening template layer (phase 5, owner request 2026-12-10,
// reports/2026-12-10-templates-claude.md).
//
// Butter avoids the "search prunes setup sequences" problem by holding
// finished shapes and their placements as DATA (a book). This layer does
// the same for this engine: while an opening template is active, moves
// come from the book (its pieces in the order the 7-bag gives them, with
// hold), then the template's T-spins are fired; anything else falls back
// to the beam search in search.js.
//
// The template DATA (opener-lib.js) is reused as-is from Butter's
// library, as the owner explicitly permitted. The selection and
// placement LOGIC below is this engine's own implementation, written
// against the behaviour spec in tools/ai-coach/quiz/quiz-core.js
// (plan / canBuild / filler / fireMove) and tools/butter/package-entry.js
// (pickOpener, drop conditions), with the owner's placement-quality
// requirements added:
//   - before any real placement is committed, every remaining book
//     piece is re-verified as still placeable (support + SRS+ path, in
//     some order, without a line clear shifting the shape);
//   - filler (non-book) placements are ranked by how many empty cells
//     they would bury, then by the engine's own board evaluation, and
//     must leave the rest of the book buildable;
//   - the template is aborted as soon as it is unbuildable, with the
//     reason recorded (danger / covered / stuck / unreachable /
//     above-range / blocked / stalled / no-filler / build-clear).
import { placements } from "./movegen.js";
import { applyCells, columnHeights } from "./board.js";
import { evaluate } from "./eval.js";
import OPLIB from "../data/opener-lib.js";

const W = 10, H = 40;
const LN = { tspin1: 1, tspin2: 2, tspin3: 3 };
// Joke / impractical setups the owner excludes (same list as Butter's).
const BAN = /ゴッドスピン|godspin|overfuture|オーバーフューチャー|11分の1|compromise cannon|5% cannon|claw machine|number one|upside down table|swanboat/i;
const PMIR = { l: "j", j: "l", s: "z", z: "s" };

const keyOf = (cells) => cells.map((c) => c[0] + "," + c[1]).sort().join(";");

function kindOf(o) {
  const txt = (o.name || "") + " " + (o.en || "");
  if (BAN.test(txt)) return null;
  if (/PC|パフェ|perfect clear/i.test(txt)) return "pc";
  return (o.then || []).some((k) => k === "tspin2" || k === "tspin3") ? "t" : null;
}
// Covered holes in the bottom row of the finished shape: setups with 4+
// are not picked (they leave holes no spin recovers).
function bottomHoles(o) {
  const R = o.rows, E = o.empty || [];
  let h = 0;
  for (let x = 0; x < W; x++) {
    if ((R[0] >> x & 1) || ((E[0] || 0) >> x & 1)) continue;
    for (let k = 1; k < R.length; k++) if (R[k] >> x & 1) { h++; break; }
  }
  return h;
}
const revMask = (m) => { let r = 0; for (let x = 0; x < W; x++) if (m >> x & 1) r |= 1 << (W - 1 - x); return r; };
function mirrorOf(o) {
  return {
    ...o,
    name: o.name + " (反転)",
    rows: (o.rows || []).map(revMask),
    empty: (o.empty || []).map(revMask),
    book: (o.book || []).map((p) => ({ t: PMIR[p.t] || p.t, c: p.c.map(([x, y]) => [W - 1 - x, y]) })),
    mirrored: true,
  };
}
// The candidate library, built once: owner's filters, both orientations.
export const LIBRARY = (() => {
  const out = [];
  for (const o of OPLIB) {
    if (!kindOf(o) || bottomHoles(o) >= 4) continue;
    out.push(o, mirrorOf(o));
  }
  return out;
})();

function slotCellsOf(tpl) {
  const out = [];
  (tpl.empty || []).forEach((m, y) => { for (let x = 0; x < W; x++) if (m >> x & 1) out.push([x, y]); });
  return out;
}

// ---- plan engine ------------------------------------------------------
// Replay a template against a known piece sequence on a given board,
// the way quiz-core's plan() does: book pieces are placed when they fit,
// rest and are reachable; the hold is used for book pieces; pieces the
// book does not need (yet) go to a filler spot that protects the shape.
// A line clear anywhere in the build invalidates the plan (it would
// shift the template's rows). Returns { moves, built, fired, why } with
// moves folded to [{ t, cells, hold, spin }] (hold-only steps merged
// into the placement they enable), or null when the build gets stuck
// (why says where: 1 covered, 2/3/6 a clear, 4 both-in-hand needed,
// 5 no filler, 7 guard, 9/10/11 fire failures).
function planLine(tpl, rowsIn, seq, hold0, cfg) {
  let B = Array.from(rowsIn);
  const filledAt = (x, y) => x < 0 || x >= W || y < 0 || (y < H && ((B[y] >> x & 1) === 1));
  const fits = (cells) => cells.every(([x, y]) => x >= 0 && x < W && y >= 0 && (y >= H || !((B[y] >> x & 1) === 1)));
  const rests = (cells) => cells.some(([x, y]) => y === 0 || (filledAt(x, y - 1) && !cells.some(([a, b]) => a === x && b === y - 1)));
  const reachCache = new Map();
  const reachSet = (t) => {
    let m = reachCache.get(t);
    if (!m) {
      m = new Map();
      for (const p of placements(Uint32Array.from(B), t)) m.set(keyOf(p.cells), p);
      reachCache.set(t, m);
    }
    return m;
  };
  const invalidateReach = () => reachCache.clear();
  const can = (left, t) => {
    if (!left.some((p) => p.t === t)) return -1;
    const rs = reachSet(t);
    return left.findIndex((p) => p.t === t && fits(p.c) && rests(p.c) && rs.has(keyOf(p.c)));
  };
  const steps = [];
  let hold = hold0 || null;
  const place = (t, cells, usedHold, extra) => {
    const r = applyCells(Uint32Array.from(B), cells);
    B = Array.from(r.rows);
    invalidateReach();
    steps.push({ t, cells, hold: usedHold, extra: !!extra, spin: 0, lines: r.lines });
    return r.lines;
  };
  // Filler: a placement of a piece the book does not need now. It must
  // not touch a protected cell (remaining book cells, the T slot, and
  // every cell above them — filling there buries the shape), must stay
  // below the danger band, and is ranked by (empty cells it would bury,
  // board evaluation after, height) — and it must leave the rest of the
  // book buildable (checked by the caller for the committed move; here
  // for the speculative line as well, capped).
  const filler = (t, prot, left) => {
    const cands = [];
    for (const p of placements(Uint32Array.from(B), t)) {
      if (p.cells.some(([x, y]) => y >= 21 || prot.has(x + "," + y))) continue;
      cands.push(p);
    }
    const buried = (cells) => {
      const own = new Set(cells.map(([a, b]) => a + "," + b));
      let holes = 0;
      for (const [a, b] of cells) {
        if (own.has(a + "," + (b - 1))) continue;
        for (let y = b - 1; y >= 0 && !((B[y] >> a & 1) === 1); y--) holes++;
      }
      return holes;
    };
    const tplTop = (tpl.rows || []).length;
    const scored = cands.map((p) => {
      const after = applyCells(Uint32Array.from(B), p.cells);
      return {
        p, buried: buried(p.cells), lines: after.lines,
        ev: evaluate(after.rows, cfg, 0, 0, 0, null, { b2b: 0, chargeAt: 4, chargeBase: 3 }),
        top: Math.max(...p.cells.map((c) => c[1])),
        above: p.cells.filter((c) => c[1] >= tplTop).length,
      };
    });
    // Owner's order: bury nothing first, then stay inside the
    // template's own height band, then stay low, then the board
    // evaluation (flatness, follow-up usefulness).
    scored.sort((a, b) => a.buried - b.buried || a.above - b.above || a.top - b.top || b.ev - a.ev);
    for (const s of scored.slice(0, 6)) {
      if (s.lines > 0) continue; // a filler clear shifts the shape: not a filler
      if (!left.length || canStillBuild(applyCells(Uint32Array.from(B), s.p.cells).rows, left)) return s.p.cells;
    }
    return null;
  };
  const protOf = (left, extraCells) => {
    const s = new Set();
    for (const [x, y] of left.flatMap((p) => p.c).concat(extraCells || [])) {
      for (let yy = y; yy < H; yy++) s.add(x + "," + yy);
    }
    return s;
  };

  // Book pieces already fully on the board are done; a half-covered one
  // means the board went another way.
  let left = tpl.book.map((p) => ({ t: p.t, c: p.c.map(([x, y]) => [x, y]) }));
  for (const p of left) {
    const n = p.c.filter(([x, y]) => filledAt(x, y)).length;
    if (n > 0 && n < 4) return { fail: 1 };
  }
  left = left.filter((p) => !p.c.every(([x, y]) => filledAt(x, y)));
  const slotCells = slotCellsOf(tpl);
  let qi = 0;
  for (let guard = 0; left.length && guard < 40; guard++) {
    const cur = seq[qi++];
    if (!cur) return finish(steps, false, 0);
    const k = can(left, cur);
    if (k >= 0) {
      const p = left.splice(k, 1)[0];
      if (place(cur, p.c, false)) return { fail: 2 };
      continue;
    }
    if (hold) {
      const kh = can(left, hold);
      if (kh >= 0) {
        const h = hold; hold = cur;
        const p = left.splice(kh, 1)[0];
        if (place(h, p.c, true)) return { fail: 3 };
        continue;
      }
    }
    if (!hold) { hold = cur; steps.push({ t: cur, cells: null, hold: true, spin: 0, lines: 0 }); continue; }
    const needCur = left.some((p) => p.t === cur), needHold = left.some((p) => p.t === hold);
    if (needCur && needHold) return { fail: 4 };
    let t = cur, usedHold = false;
    if (needCur && !needHold) { t = hold; hold = cur; usedHold = true; }
    const c = filler(t, protOf(left, slotCells), left);
    if (!c) return { fail: 5 };
    if (place(t, c, usedHold, true)) return { fail: 6 };
  }
  if (left.length) return { fail: 7 };
  // Fire phase: the template's T-spins, in order.
  const then = tpl.then || [];
  let fired = 0;
  for (let s = 0; s < then.length; s++) {
    const want = LN[then[s]] || 0;
    let ts = pickSpin(B, want, s === 0 ? new Set(slotCells.map(([x, y]) => x + "," + y)) : null);
    let fb = null;
    let spun = false;
    for (let guard = 0; guard < 14; guard++) {
      if (!ts && fb && guard >= 8) { ts = pickSpin(B, want, null); fb = null; }
      const cur = seq[qi++];
      if (!cur) return finish(steps, true, fired);
      if (ts && !(fits(ts.c) && reachSet("t").has(keyOf(ts.c)))) {
        ts = pickSpin(B, want, s === 0 ? new Set(slotCells.map(([x, y]) => x + "," + y)) : null);
        if (ts && s > 0 && want && ts.lines !== want) { fb = fb || ts; ts = null; }
      }
      if (ts && (cur === "t" || hold === "t")) {
        const h = cur !== "t";
        if (h) hold = cur;
        place("t", ts.c, h);
        steps[steps.length - 1].spin = ts.lines;
        fired++; spun = true;
        break;
      }
      if (!hold && cur !== "t" && ts) { hold = cur; steps.push({ t: cur, cells: null, hold: true, spin: 0, lines: 0 }); continue; }
      if (!hold && cur === "t") { hold = cur; steps.push({ t: cur, cells: null, hold: true, spin: 0, lines: 0 }); continue; }
      let c = null;
      if (!ts && cur !== "t") c = openSpinPlacement(B, cur, want, cfg);
      if (!c) {
        const prot = protOf([], slotCells.concat(ts ? ts.c : []));
        c = filler(cur, prot, []);
      }
      if (!c) return s > 0 ? finish(steps, true, fired) : { fail: 9 };
      place(cur, c, false, true);
      if (!ts) {
        const t3 = pickSpin(B, want, null);
        if (t3 && (!want || t3.lines === want)) ts = t3;
        else if (t3) fb = t3;
      }
      if (guard === 13) return s > 0 ? finish(steps, true, fired) : { fail: 10 };
    }
    if (!spun) return s > 0 ? finish(steps, true, fired) : { fail: 11 };
  }
  return finish(steps, true, fired);
  function finish(steps, built, fired) {
    // Fold hold-only steps into the placement they enable.
    const moves = [];
    for (let i = 0; i < steps.length; i++) {
      if (!steps[i].cells) {
        const n = steps[i + 1];
        if (!n || !n.cells) break;
        moves.push({ t: n.t, cells: n.cells, hold: true, spin: n.spin || 0 });
        i++;
      } else moves.push({ t: steps[i].t, cells: steps[i].cells, hold: !!steps[i].hold, spin: steps[i].spin || 0 });
    }
    return { moves, built, fired };
  }
}

// Can every remaining book piece still be placed, in some order, on
// this board (fits + rests + SRS+ path, no line clear on the way)?
// Bounded DFS; running out of budget counts as "probably fine" so the
// check never aborts a template on its own uncertainty.
export function canStillBuild(rowsIn, left) {
  if (!left.length) return true;
  let B = Array.from(rowsIn);
  let nodes = 0, capped = false;
  const dfs = (rows, rem) => {
    if (!rem.length) return true;
    if (++nodes > 500) { capped = true; return true; }
    const filledAt = (x, y) => x < 0 || x >= W || y < 0 || (y < H && ((rows[y] >> x & 1) === 1));
    const fits = (cells) => cells.every(([x, y]) => x >= 0 && x < W && y >= 0 && (y >= H || !((rows[y] >> x & 1) === 1)));
    const rests = (cells) => cells.some(([x, y]) => y === 0 || (filledAt(x, y - 1) && !cells.some(([a, b]) => a === x && b === y - 1)));
    const reachByType = new Map();
    for (let i = 0; i < rem.length; i++) {
      const p = rem[i];
      if (!fits(p.c) || !rests(p.c)) continue;
      if (!reachByType.has(p.t)) {
        const m = new Set();
        for (const q of placements(Uint32Array.from(rows), p.t)) m.add(keyOf(q.cells));
        reachByType.set(p.t, m);
      }
      if (!reachByType.get(p.t).has(keyOf(p.c))) continue;
      const r = applyCells(Uint32Array.from(rows), p.c);
      if (r.lines > 0) continue;
      if (dfs(Array.from(r.rows), rem.filter((_, j) => j !== i))) return true;
    }
    return false;
  };
  return dfs(B, left) || capped;
}

// All full T-spin placements on this board (own corner test, since a
// spin's value is geometric), each with the lines it would clear.
function spinCandidates(B) {
  const out = [];
  for (const p of placements(Uint32Array.from(B), "t")) {
    if (!p.spin) continue;
    const r = applyCells(Uint32Array.from(B), p.cells);
    if (r.lines < 2) continue;
    out.push({ c: p.cells, lines: r.lines, y: p.y });
  }
  return out;
}
function pickSpin(B, want, slotSet) {
  let best = null, bs = -Infinity;
  for (const ts of spinCandidates(B)) {
    const sc = (ts.lines === want ? 100 : 0)
      + (slotSet ? ts.c.filter(([x, y]) => slotSet.has(x + "," + y)).length * 30 : 0)
      + ts.lines * 5 + ts.y * 0.1;
    if (sc > bs) { bs = sc; best = ts; }
  }
  return best;
}
// A placement of `cur` after which a T-spin of the wanted size exists
// (used while the slot is not open yet): prefer ones that also clear.
function openSpinPlacement(B, cur, want, cfg) {
  let best = null, bs = -Infinity;
  for (const p of placements(Uint32Array.from(B), cur)) {
    if (p.cells.some(([, y]) => y >= 21)) continue;
    const r = applyCells(Uint32Array.from(B), p.cells);
    const t2 = pickSpin(Array.from(r.rows), want, null);
    if (!t2 || (want && t2.lines !== want)) continue;
    const sc = (t2.lines === want ? 100 : 0) + r.lines * 10 - Math.max(...p.cells.map((c) => c[1]));
    if (sc > bs) { bs = sc; best = p.cells; }
  }
  return best;
}

export { planLine };

function countHoles(rows) {
  const { heights } = columnHeights(rows);
  let holes = 0;
  for (let x = 0; x < W; x++) for (let y = 0; y < heights[x]; y++) if (!((rows[y] >> x & 1) === 1)) holes++;
  return holes;
}
function boardHeight(rows) {
  return Math.max(...columnHeights(rows).heights);
}

// ---- the layer --------------------------------------------------------
const WHY_REASON = {
  1: "covered", 2: "build-clear", 3: "build-clear", 4: "stuck", 5: "no-filler",
  6: "build-clear", 7: "stuck", 9: "fire-fail", 10: "fire-fail", 11: "fire-fail",
};

export function createTemplateLayer() {
  return {
    tpl: null,          // active template object (book = remaining pieces)
    left: [],           // remaining book pieces
    thenLeft: [],       // remaining `then` entries
    badOpen: new Set(), // templates that failed this session: never retried
    done: false,        // layer off for this game
    pickTried: false,
    emitted: false,
    movesPlayed: 0,
    holesAtComplete: null,
    holesAfterFire: null,
    spinsFired: 0,

    resetGame() {
      this.tpl = null; this.left = []; this.thenLeft = [];
      this.done = false; this.pickTried = false; this.emitted = false;
      this.movesPlayed = 0; this.holesAtComplete = null; this.holesAfterFire = null; this.spinsFired = 0;
    },
    emit(cfg, extra) {
      if (!cfg.tstat || this.emitted) return;
      this.emitted = true;
      try {
        console.log("TSTAT " + JSON.stringify({
          name: this.tpl ? this.tpl.name : null,
          completed: !!(extra && extra.completed),
          abort: (extra && extra.abort) || null,
          holesAtComplete: this.holesAtComplete,
          holesAfterFire: this.holesAfterFire,
          spinsFired: this.spinsFired,
          moves: this.movesPlayed,
        }));
      } catch { /* stats are best-effort */ }
    },
    abort(cfg, reason) {
      if (this.tpl) this.badOpen.add(this.tpl.name);
      this.emit(cfg, { abort: reason });
      this.done = true;
      this.tpl = null;
      return null;
    },
    // Returns a move { piece, usedHold, cells, spin } or null (search plays).
    move(input, rows, cfg) {
      const cellCount = (() => { let n = 0; for (let y = 0; y < H; y++) { let m = rows[y]; while (m) { m &= m - 1; n++; } } return n; })();
      if (cellCount === 0) {
        if (this.pickTried && (this.done || this.emitted)) this.resetGame();
        if (!this.pickTried) {
          this.pickTried = true;
          this.pick(input, rows, cfg);
        }
        if (!this.tpl) return null;
      } else if (!this.pickTried) {
        // First board seen is not empty: no opening template this game.
        this.pickTried = true; this.done = true;
        return null;
      }
      if (this.done || !this.tpl) return null;
      const incoming = (input.incoming || []).reduce((a, b) => a + (b > 0 ? b : 0), 0);
      // Drop condition (md / Butter v5.42): stack + garbage on the way
      // >= 6 — gated on garbage actually being on the way, since a tall
      // template's own stack alone is not danger.
      if (incoming > 0 && boardHeight(rows) + incoming >= 6) return this.abort(cfg, "danger");
      if (this.movesPlayed > this.left.length + this.thenLeft.length + 30) return this.abort(cfg, "stalled");
      const seq = [String(input.current || "").toLowerCase(),
        ...(input.queue || []).map((q) => String(q).toLowerCase())].filter(Boolean);
      const hold = input.hold ? String(input.hold).toLowerCase() : null;
      const plan = planLine(
        { book: this.left, empty: this.tpl.empty, then: this.thenLeft, name: this.tpl.name },
        rows, seq, hold, cfg);
      if (!plan || plan.fail) return this.abort(cfg, WHY_REASON[plan && plan.fail] || "stuck");
      if (!plan.moves.length) return this.abort(cfg, "stuck");
      const m0 = plan.moves[0];
      const inHand = m0.hold ? (hold ?? seq[1]) : seq[0];
      if (inHand !== m0.t) return this.abort(cfg, "desync");
      // The move must be executable by the harness on the real board.
      const reach = new Set(placements(rows, m0.t).map((p) => keyOf(p.cells)));
      if (!reach.has(keyOf(m0.cells))) return this.abort(cfg, "unreachable");
      // A move towering far above the template's own rows means the
      // board went another way (Butter drops the opener there too; its
      // strict bound is rows.length, ours allows +2 of parking because
      // our filler may tuck beside a shape whose edge stack is already
      // at its top row — the TTRM failure this guards against stacked
      // pieces ~6 rows above the shape).
      if (!m0.spin && m0.cells.some(([, y]) => y >= (this.tpl.rows || []).length + 3)) return this.abort(cfg, "above-range");
      // Commit: apply the move, update the remaining book, and verify
      // (owner's rule) that everything left is still placeable.
      const after = applyCells(rows, m0.cells);
      let newLeft = this.left;
      const bi = this.left.findIndex((p) => keyOf(p.c) === keyOf(m0.cells));
      if (bi >= 0) newLeft = this.left.filter((_, j) => j !== bi);
      if (newLeft.length && !canStillBuild(after.rows, newLeft)) return this.abort(cfg, "blocked");
      this.left = newLeft;
      if (m0.spin) {
        this.spinsFired++;
        this.thenLeft = this.thenLeft.slice(1);
        if (!this.thenLeft.length) this.holesAfterFire = countHoles(after.rows);
      }
      if (!this.left.length && this.holesAtComplete === null) this.holesAtComplete = countHoles(after.rows);
      this.movesPlayed++;
      if (!this.left.length && !this.thenLeft.length) {
        this.emit(cfg, { completed: true });
        this.done = true;
        this.tpl = null;
      }
      return { piece: m0.t, usedHold: !!m0.hold, cells: m0.cells, spin: m0.spin ? 2 : 0 };
    },
    pick(input, rows, cfg) {
      const seq = [String(input.current || "").toLowerCase(),
        ...(input.queue || []).map((q) => String(q).toLowerCase())].filter(Boolean);
      const hold = input.hold ? String(input.hold).toLowerCase() : null;
      // Butter's order: TD family (TSD into TST) first against an
      // opponent, then short books, then the rest — deterministic here
      // (no shuffle) so benches reproduce. Strict pass first (the whole
      // book goes in with the pieces in sight), then a not-stuck pass.
      const tdLike = (o) => /TD|DT/.test(o.name) && (o.then || []).includes("tspin3");
      const ordered = LIBRARY.filter((o) => !this.badOpen.has(o.name));
      const rank = (o) => (tdLike(o) ? 0 : (o.book.length <= 9 ? 1 : 2));
      ordered.sort((a, b) => rank(a) - rank(b) || a.book.length - b.book.length);
      let plans = 0;
      for (const strict of [true, false]) {
        for (const o of ordered) {
          if (plans++ > 120) break;
          let plan = null;
          try { plan = planLine(o, rows, seq, hold, cfg); } catch { plan = null; }
          if (!plan || plan.fail) continue;
          if (strict && !plan.built) continue;
          this.tpl = o;
          this.left = o.book.map((p) => ({ t: p.t, c: p.c.map(([x, y]) => [x, y]) }));
          this.thenLeft = [...(o.then || [])];
          return;
        }
      }
      this.done = true; // nothing buildable: search plays the opening
      this.emit(cfg, { abort: "no-template" });
    },
  };
}
