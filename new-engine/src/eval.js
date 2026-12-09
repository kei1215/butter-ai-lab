// Attack accounting (TETRA LEAGUE) and board evaluation.
// All weights are this engine's own, hand-set starting points; every one can
// be overridden per-bench through the config (see index.js).
import { columnHeights, holeStats, garbageTop, applyCells, FULL } from "./board.js";

export const DEFAULT_CONFIG = {
  // search — phase-2 best (2026-12-09, EXPERIMENTS.md): depth 7 / beam 48
  // fits the 100 ms budget under parallel bench load (~91 ms avg) and the
  // extra ply fights the horizon trap better than a wider shallow beam.
  budgetMs: 90,        // per-move thinking budget (10 PPS needs avg <= 100 ms)
  beamWidth: 48,
  depth: 7,            // pieces looked ahead (including the placed one)
  maxNodes: 80000,     // hard expansion cap per move, bounds slow devices
  // phase-5 setup-surviving search (all off by default; search.js):
  orderW: 0,           // (a) move-ordering bonus in node score only: credit for
                       // forming a T-slot (bestLines delta) and penalty for
                       // filling the tetris well without clearing
  adaptW: 0,           // (b) adaptive beam: extra children kept per ply beyond
                       // beamWidth when their parent just made a B2B clear
  extendW: 0,          // (c) selective extension width: after the normal
                       // depth, lines ending in a spin or a completed setup
                       // (formed T-slot / tetris-ready well) are expanded
                       // this wide for extendDepth more plies
  extendDepth: 2,      // extra plies for (c)
  // opening template layer (templates.js; owner request 2026-12-10):
  openers: 0,          // 1 = play Butter's opener book (data reused, own
                       // logic) before falling back to the search
  tstat: 0,            // 1 = emit one TSTAT JSON line per game (template
                       // completion / abort metrics) on console.log
  // move rewards (1 attack line ~ 100 points)
  atk: 100,            // per net attack line actually sent
  atkCancel: 35,       // per incoming line cancelled (defensive value)
  chainKeep: 26,       // bonus for a B2B-keeping clear, scaled by chain level
  breakPenalty: 55,    // plain clear that breaks the chain below chargeAt
  breakPenaltyHigh: 18,// plain clear that breaks at/above chargeAt (surge counted separately)
  comboW: 7,           // per combo count of a clearing move
  pcBonus: 130,        // flat bonus on top of the perfect clear's attack
  lineClear: 12,       // per line cleared (tempo: clearing cycles the stack and cancels)
  doublePenalty: 0,    // flat penalty for a PLAIN double clear (sends only 1 and
                       // disrupts a 9-wide build the same way, just less)
  singlePenalty: 35,   // flat penalty for a PLAIN single clear: it sends 0 attack,
                       // breaks the chain, and burns a piece's clearing potential —
                       // the v0 reward made singles the engine's favourite move
                       // (43 singles vs 1 tetris in a 140-piece solo game)
  holdRisk: 30,        // discount on hold moves while garbage is pending (see search.js)
  digW: 18,            // per filled cell capping the garbage hole (the material in
                       // the hole's column above the garbage block), scaled by
                       // pressure (stack height + pending incoming): under
                       // pressure the engine must dig TOWARD the hole, and every
                       // block parked over it is a move spent not digging
  tankSim: 0,          // 1 = simulate tanked garbage on the root child's board
                       // (post-tank position for deeper plies) instead of only
                       // charging dangerExtra height for a non-clearing move
  // leaf board penalties (negative weights subtract)
  aggH: -4.5,          // per unit of aggregate column height
  maxH: -6,            // per unit of max height above maxHAt
  maxHAt: 10,
  maxHQ: -1.1,         // quadratic max-height term above maxHQAt
  maxHQAt: 16,
  holes: -34,          // per hole
  cover: -7,           // per block stacked above a hole (beyond the hole itself)
  rowTrans: -6,        // per filled<->empty transition along a row (walls count as filled)
  colTrans: -12,       // per filled<->empty transition along a column (floor counts as filled)
  bump: -6.5,          // per unit of bumpiness
  well: -5,            // per squared well depth, excluding the deepest well
  wellBonus: 9,        // per unit of the deepest well's depth (a Tetris well is an asset), capped
  tslot: 22,           // per T-spin slot found (at most 2 counted)
  tspinPotW: 0,        // T-spin potential: per half attack line of the best slot's
                       // simulated clear (T-spin double = 4 attack -> 2x this),
                       // gated by a T being available soon (tSoon, same shape as
                       // iSoon) — an ungated slot-shape bonus made the engine
                       // hoard slots it could not cash; the quality of a slot is
                       // judged by the simulated spin (lines it completes, and
                       // whether the post-spin board gains buried holes).
                       // Phase 3: at 40 the term was win-neutral and T-spin
                       // frequency did not move (10.3 -> 9.8 attack lines/game);
                       // at 80 it cost win rate. Eval-side slot bonuses do not
                       // create T-spins at depth 7 — shelved at 0, code kept.
  tetrisPotW: 45,      // per row an I dropped into the best well column would clear
                       // right now (0-4), credited only when an I is available soon
                       // (next two pieces or hold) — fights the horizon trap where
                       // the beam prunes well-building lines before the payoff ply
  cashW: 0,            // leaf cash-in lookahead (search.js): weight on the best
                       // next-piece move reward (real attackFor/moveReward
                       // accounting for an I tetris or a T-spin the leaf board
                       // already enables), added to the leaf score so cashable
                       // attack at the horizon is credited at every depth.
                       // Phase 3: the mechanism works as designed (at 0.5, APP
                       // +0.015 and T-spin attack +~20% on both seed blocks)
                       // but wins did not follow — 0.338 over 40 seeds at 0.5,
                       // 0.275 at 0.3, vs 0.363 for the endpoint. Volume is
                       // being spent at the wrong moments; shelved at 0.
  chainAssetW: 0,      // leaf value of the LIVE b2b chain itself, per chain
                       // level (see evaluate): today a chain is only priced
                       // when a clear happens (chainKeep / break penalties),
                       // so the leaf treats a level-5 chain and a level-0
                       // board with the same stack as near-equal — the engine
                       // then breaks chains incidentally. Scaled by the
                       // board's continuation potential (tetrisPot + T-slot).
  chainSurgeW: 0,      // per stored surge line (chain at/above chargeAt) in
                       // the same chain-asset term: the surge is attack in
                       // escrow and the leaf should know it is holding it.
                       // Phase 3 (both knobs): at 8/20 the term was nearly
                       // invisible (typical chains are level 1-3, worth a
                       // handful of points); at 20/40 the engine hoarded
                       // chains, cleared less, and attack volume fell
                       // (quad 33.7 -> 26.2/game) for the same win rate.
                       // Shelved at 0 — valuing chains does not create the
                       // follow-up setups that sustain them.
  followW: 0,          // follow-up setup credit (search.js): when a move is a
                       // B2B clear, the board it leaves is the start of the
                       // next link of the streak — credit that board's own
                       // cash-in potential (tetrisPot rows gated by I
                       // availability + formed T-slot lines gated by T
                       // availability), scaled by the chain level the clear
                       // reaches. Prices the clear -> re-setup transition,
                       // which leaf terms cannot see: phase 3 priced states
                       // (slot bonuses, chain asset) and volume (cash-in
                       // lookahead), never the transition, and chains kept
                       // dying at level 1-3 for lack of a ready follow-up.
  nearSlotW: 0,        // near-slot T-spin credit (search.js): on post-clear
                       // boards (same transition point as followW), credit
                       // a T-slot that is ONE coverable cell short of formed
                       // (nearSlotInfo), per line the finished spin would
                       // clear, gated by T availability AND by a non-T
                       // cover piece arriving before the T. WS1's formed-
                       // slot credit only pays for setups already finished;
                       // Butter's streaks ride on slots that rebuild in
                       // 1-2 pieces, i.e. on near-slots.
  potFloor: 0,         // floor on the tetrisPot gate (standing credit for a
                       // ready well before an I is visible). Phase 3: 0.35
                       // made the engine cling to wells and cost ~8 points of
                       // win rate; stays 0 (knob kept for future tests)
  idep: -5,            // per surface parity break
  dangerW: -1.6,       // quadratic danger term: dangerW * max(0, danger - dangerAt)^2
  dangerAt: 18,
  deathW: -300,        // per row of stack at/above deathAt
  deathAt: 34,
};

const PLAIN = [0, 0, 1, 2, 4];
const TSPIN = [0, 2, 4, 6];
const MINI = [0, 1, 2, 2];
const COMBO_BONUS = [0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6];

// Resolve one placement's clear into attack and the new chain/combo state.
// st: { b2b, combo, incomingTotal, rules } — b2b/combo are display counts
// (0 = no chain). move: { lines, spin, pc }.
export function attackFor(st, move) {
  const rules = st.rules || { charging: true, chargeAt: 4, chargeBase: 3, pcAttack: 5, pcB2B: 1 };
  let attack = 0;
  let b2b = st.b2b, combo = 0, surge = 0;
  const isB2BClear = move.lines > 0 && (move.lines === 4 || move.spin > 0);
  if (move.lines > 0) {
    if (move.spin === 2) attack += TSPIN[move.lines] || 0;
    else if (move.spin === 1) attack += MINI[move.lines] || 0;
    else attack += PLAIN[move.lines] || 0;
    const comboCount = (st.combo > 0 ? st.combo : 0) + 1; // consecutive clears incl. this one
    combo = comboCount;
    attack += COMBO_BONUS[Math.min(COMBO_BONUS.length - 1, comboCount - 1)];
    if (isB2BClear) {
      if (b2b >= 1) attack += 1; // B2B bonus while the chain is live
      b2b = b2b + 1;
    } else {
      if (rules.charging && b2b >= rules.chargeAt) {
        surge = b2b - rules.chargeAt + rules.chargeBase;
        attack += surge;
      }
      b2b = 0;
    }
  }
  if (move.pc) {
    attack += rules.pcAttack;
    b2b += rules.pcB2B;
  }
  const cancelled = Math.min(attack, st.incomingTotal || 0);
  const sent = attack - cancelled;
  return { attack, sent, cancelled, surge, b2b, combo, isB2BClear };
}

// Scan T-spin slots: positions where a T junction could sit with both front
// corners filled (a spin-shaped notch). Returns { count (capped at 2, for the
// flat shape credit), bestLines, bestCells } where bestLines is the number of
// rows the best slot's simulated T placement would complete right now — the
// slot is judged by the spin it actually enables, not just its shape.
export function tSlotInfo(rows, heights, quality = true) {
  let count = 0, bestLines = -1, bestCells = null;
  const filled = (x, y) => x < 0 || x >= 10 || y < 0 || (rows[y] >> x & 1) === 1;
  const empty = (x, y) => y >= 0 && y < 40 && !((rows[y] >> x & 1) === 1);
  // 4 nub directions; junction at (cx, cy).
  const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let cx = 0; cx < 10; cx++) {
    for (let cy = 0; cy <= heights[cx] + 1 && cy < 39; cy++) {
      if (!empty(cx, cy)) continue;
      for (const [dx, dy] of dirs) {
        const px = -dy, py = dx; // perpendicular
        // bar cells and nub cell must be empty
        if (!empty(cx + px, cy + py) || !empty(cx - px, cy - py) || !empty(cx + dx, cy + dy)) continue;
        // front corners (beside the nub) must be filled
        if (!filled(cx + dx + px, cy + dy + py) || !filled(cx + dx - px, cy + dy - py)) continue;
        // at least one back corner filled (the slot has a floor side)
        if (!filled(cx - dx + px, cy - dy + py) && !filled(cx - dx - px, cy - dy - py)) continue;
        if (count < 2) count++;
        // With no quality consumer (all of tspinPotW / chainAssetW /
        // cash-in off), keep the phase-2 cost profile: stop at 2 slots
        // without simulating any of them.
        if (!quality && count >= 2) return { count, bestLines: 0, bestCells: null };
        // Simulate the spin: how many of the touched rows complete?
        const cells = [[cx, cy], [cx + px, cy + py], [cx - px, cy - py], [cx + dx, cy + dy]];
        let lines = 0;
        for (let i = 0; i < 4; i++) {
          const y = cells[i][1];
          let dup = false;
          for (let j = 0; j < i; j++) if (cells[j][1] === y) { dup = true; break; }
          if (dup) continue;
          let m = rows[y];
          for (let j = 0; j < 4; j++) if (cells[j][1] === y) m |= 1 << cells[j][0];
          if (m === FULL) lines++;
        }
        if (lines > bestLines) { bestLines = lines; bestCells = cells; }
      }
    }
  }
  return { count, bestLines: Math.max(0, bestLines), bestCells };
}

// Near T-spin slots: junctions that fail the formed-slot test by exactly
// ONE filled cell — one front corner empty (with at least one back corner
// filled), or both back corners empty with both front corners filled
// (filling either back corner completes the shape). The missing cell must
// be coverable: no filled cell above it in its column, so a piece played
// onto the surface can fill it (a buried corner is a dig, not a setup).
// Returns the lines the spin would complete once the missing cell is
// filled (0 = no such near-slot, or the finished spin would clear
// nothing — a near-slot whose spin clears nothing is not a setup).
export function nearSlotInfo(rows, heights) {
  let best = 0;
  const bit = (x, y) => (rows[y] >> x & 1) === 1;
  const filled = (x, y) => x < 0 || x >= 10 || y < 0 || bit(x, y);
  const empty = (x, y) => y >= 0 && y < 40 && !bit(x, y);
  const coverable = (x, y) => {
    for (let yy = y + 1; yy < heights[x]; yy++) if (bit(x, yy)) return false;
    return true;
  };
  const dirs = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  for (let cx = 0; cx < 10; cx++) {
    for (let cy = 0; cy <= heights[cx] + 1 && cy < 39; cy++) {
      if (!empty(cx, cy)) continue;
      for (const [dx, dy] of dirs) {
        const px = -dy, py = dx; // perpendicular
        if (!empty(cx + px, cy + py) || !empty(cx - px, cy - py) || !empty(cx + dx, cy + dy)) continue;
        const f1 = [cx + dx + px, cy + dy + py], f2 = [cx + dx - px, cy + dy - py];
        const b1 = [cx - dx + px, cy - dy + py], b2 = [cx - dx - px, cy - dy - py];
        const f1F = filled(f1[0], f1[1]), f2F = filled(f2[0], f2[1]);
        const b1F = filled(b1[0], b1[1]), b2F = filled(b2[0], b2[1]);
        let missing = null;
        if (f1F && f2F && !b1F && !b2F) {
          if (coverable(b1[0], b1[1])) missing = b1;
          else if (coverable(b2[0], b2[1])) missing = b2;
        } else if ((f1F !== f2F) && (b1F || b2F)) {
          const m = f1F ? f2 : f1;
          if (coverable(m[0], m[1])) missing = m;
        }
        if (!missing) continue;
        // Simulate: fill the missing cell, place the T, count full rows.
        const cells = [[cx, cy], [cx + px, cy + py], [cx - px, cy - py], [cx + dx, cy + dy]];
        let lines = 0;
        const seen = [];
        for (let i = 0; i < 4; i++) {
          const y = cells[i][1];
          if (seen.includes(y)) continue;
          seen.push(y);
          let m = rows[y];
          if (missing[1] === y) m |= 1 << missing[0];
          for (let j = 0; j < 4; j++) if (cells[j][1] === y) m |= 1 << cells[j][0];
          if (m === FULL) lines++;
        }
        if (lines > best) best = lines;
      }
    }
  }
  return best;
}

// How many lines an I piece dropped into column c right now would clear:
// the consecutive rows from the top of column c's stack whose only gap is
// column c itself. Max over columns = the board's tetris potential (0-4).
// (Phase 3 tried partial credit for near-complete rows plus a standing
// "potFloor" gate: both reduced the 40-seed win rate — see EXPERIMENTS.md
// rows 30-32 — so the exact version stays.)
export function tetrisPot(rows, heights) {
  let best = 0;
  for (let c = 0; c < 10; c++) {
    const target = FULL ^ (1 << c);
    let k = 0;
    for (let y = heights[c]; y < 40 && k < 4; y++) {
      if (rows[y] === target) k++;
      else break;
    }
    if (k > best) best = k;
  }
  return best;
}

// Leaf board evaluation (higher is better). dangerExtra is uncancelled
// incoming garbage that will tank under this stack (root nodes only).
// iSoon: 1 when an I is placeable within the next two plies (or from hold),
// 0.5 when it is the third piece out, 0 otherwise — gates tetrisPotW.
// tSoon: same shape for the T piece — gates tspinPotW.
export function evaluate(rows, w, dangerExtra, iSoon, tSoon, preHeights, chain) {
  const { heights, max, agg } = preHeights || columnHeights(rows);
  const gTop = garbageTop(rows);
  const { holes, coverDepth } = holeStats(rows, heights, gTop);
  // Wells: depth of each column below the lower of its neighbours.
  let wellSq = 0, wellMax = 0, wellCol = -1;
  for (let x = 0; x < 10; x++) {
    const l = x === 0 ? 40 : heights[x - 1];
    const r = x === 9 ? 40 : heights[x + 1];
    const d = Math.min(l, r) - heights[x];
    if (d > 0) {
      wellSq += d * d;
      if (d > wellMax) { wellMax = d; wellCol = x; }
    }
  }
  const wellsExcess = wellSq - wellMax * wellMax; // the deepest well is an asset, the rest are not
  // Bumpiness, excluding the edges of the deepest well (a well is supposed
  // to be a step in the surface, not roughness).
  let bump = 0;
  for (let x = 0; x < 9; x++) {
    if (x === wellCol || x + 1 === wellCol) continue;
    bump += Math.abs(heights[x] - heights[x + 1]);
  }
  // Surface parity breaks: adjacent columns whose heights differ by an odd
  // amount leave a surface that is hard to fill flat without an I piece.
  let parity = 0;
  for (let x = 0; x < 9; x++) if (Math.abs(heights[x] - heights[x + 1]) % 2 === 1) parity++;
  // Surface transitions (classic stacking-quality features): a holey,
  // cheese-like surface has many transitions in both directions.
  let rowTrans = 0, colTrans = 0;
  for (let y = 0; y < max; y++) {
    let prev = 1; // wall counts as filled
    const row = rows[y];
    for (let x = 0; x < 10; x++) {
      const c = row >> x & 1;
      if (c !== prev) { rowTrans++; prev = c; }
    }
    if (prev === 0) rowTrans++; // transition to the right wall
  }
  for (let x = 0; x < 10; x++) {
    let prev = 1; // floor counts as filled
    for (let y = 0; y < max; y++) {
      const c = rows[y] >> x & 1;
      if (c !== prev) { colTrans++; prev = c; }
    }
    if (prev === 0) colTrans++; // open top of a hole column still transitions once more
  }
  let score = 0;
  score += (w.rowTrans || 0) * rowTrans + (w.colTrans || 0) * colTrans;
  score += w.aggH * agg;
  score += w.maxH * Math.max(0, max - w.maxHAt);
  score += w.maxHQ * Math.pow(Math.max(0, max - w.maxHQAt), 2);
  score += w.holes * holes + w.cover * coverDepth;
  score += w.bump * bump;
  score += w.well * wellsExcess;
  score += w.wellBonus * Math.min(wellMax, 5);
  score += w.idep * parity;
  // T-slot info and tetris potential are computed once and shared between
  // their own terms and the chain-asset continuation factor below.
  const ts = (w.tslot || w.tspinPotW || w.chainAssetW)
    ? tSlotInfo(rows, heights, !!(w.tspinPotW || w.chainAssetW)) : null;
  const pot = (w.tetrisPotW || w.chainAssetW) ? tetrisPot(rows, heights) : 0;
  if (ts) {
    if (w.tslot) score += w.tslot * ts.count;
    if (w.tspinPotW && tSoon && ts.count > 0) {
      let credit;
      if (ts.bestLines > 0) {
        credit = w.tspinPotW * (TSPIN[ts.bestLines] || 0) / 2;
        // Judge the slot by the post-spin board: if cashing it buries new
        // holes, the spin is worth half — a T-spin that wrecks the stack
        // trades one attack for several digging moves.
        const post = applyCells(rows, ts.bestCells);
        const ph = columnHeights(post.rows);
        const postHoles = holeStats(post.rows, ph.heights, garbageTop(post.rows)).holes;
        if (postHoles > holes) credit *= 0.5;
      } else {
        // A formed slot that completes nothing yet still has setup value
        // when a T is coming — the spin fills its own rows as they fill.
        credit = w.tspinPotW * 0.3;
      }
      score += credit * tSoon;
    }
  }
  if (w.tetrisPotW) {
    const gate = Math.max(iSoon || 0, w.potFloor || 0);
    if (gate > 0) score += w.tetrisPotW * pot * gate;
  }
  if (w.chainAssetW && chain && chain.b2b > 0) {
    // The live chain is an asset: its level, plus the surge already stored
    // once it passes chargeAt. Scaled by continuation potential — a chain
    // on a board that can feed it (tetris-ready well, T-slot that clears)
    // is worth close to face value; a chain on a board with no B2B clear
    // in sight is worth the floor fraction, because it will likely have
    // to be broken or will stall.
    const surge = chain.b2b >= chain.chargeAt ? chain.b2b - chain.chargeAt + chain.chargeBase : 0;
    const contRaw = pot + (ts ? (ts.bestLines >= 2 ? 2 : ts.bestLines) : 0);
    const cont = 0.35 + 0.65 * Math.min(1, contRaw / 4);
    score += cont * (w.chainAssetW * chain.b2b + (w.chainSurgeW || 0) * surge);
  }
  const danger = max + (dangerExtra || 0);
  score += w.dangerW * Math.pow(Math.max(0, danger - w.dangerAt), 2);
  if (w.digW && gTop >= 0) {
    // Dig target: the hole of the topmost garbage row. Cap = filled cells
    // in that column above the garbage block. Clearing lines anywhere
    // shaves the cap; parking blocks on it grows it.
    const gRow = rows[gTop];
    let holeCol = -1;
    for (let x = 0; x < 10; x++) if (!(gRow >> x & 1)) { holeCol = x; break; }
    if (holeCol >= 0) {
      let cap = 0;
      for (let y = gTop + 1; y < heights[holeCol]; y++) if (rows[y] >> holeCol & 1) cap++;
      const pressure = Math.min(1, Math.max(0, danger - 8) / 10);
      score -= w.digW * cap * pressure;
    }
  }
  if (max >= w.deathAt) score += w.deathW * (max - w.deathAt + 1);
  return score;
}

// Reward of one move, given the pre-move state and the attack resolution.
export function moveReward(w, st, move, res) {
  let r = 0;
  r += w.atk * res.sent + w.atkCancel * res.cancelled;
  r += (w.lineClear || 0) * move.lines;
  if ((w.singlePenalty || 0) && move.lines === 1 && move.spin === 0) r -= w.singlePenalty;
  if ((w.doublePenalty || 0) && move.lines === 2 && move.spin === 0) r -= w.doublePenalty;
  if (move.lines > 0) {
    if (res.isB2BClear) r += w.chainKeep * (1 + 0.12 * Math.max(0, st.b2b));
    else if (st.b2b >= 1) {
      const chargeAt = (st.rules && st.rules.chargeAt) || 4;
      r -= st.b2b >= chargeAt ? w.breakPenaltyHigh : w.breakPenalty;
    }
    r += w.comboW * Math.max(0, res.combo - 1);
  }
  if (move.pc) r += w.pcBonus;
  return r;
}
