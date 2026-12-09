// Attack accounting (TETRA LEAGUE) and board evaluation.
// All weights are this engine's own, hand-set starting points; every one can
// be overridden per-bench through the config (see index.js).
import { columnHeights, holeStats } from "./board.js";

export const DEFAULT_CONFIG = {
  // search
  budgetMs: 55,        // per-move thinking budget (10 PPS needs avg <= 100 ms)
  beamWidth: 40,
  depth: 4,            // pieces looked ahead (including the placed one)
  maxNodes: 30000,     // hard expansion cap per move, bounds slow devices
  // move rewards (1 attack line ~ 100 points)
  atk: 100,            // per net attack line actually sent
  atkCancel: 35,       // per incoming line cancelled (defensive value)
  chainKeep: 26,       // bonus for a B2B-keeping clear, scaled by chain level
  breakPenalty: 55,    // plain clear that breaks the chain below chargeAt
  breakPenaltyHigh: 18,// plain clear that breaks at/above chargeAt (surge counted separately)
  comboW: 7,           // per combo count of a clearing move
  pcBonus: 130,        // flat bonus on top of the perfect clear's attack
  lineClear: 12,       // per line cleared (tempo: clearing cycles the stack and cancels)
  holdRisk: 30,        // discount on hold moves while garbage is pending (see search.js)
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

// Count T-spin slots: positions where a T junction could sit with both front
// corners filled (a spin-shaped notch). Approximation for potential, capped.
function tSlots(rows, heights) {
  let count = 0;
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
        count++;
        if (count >= 2) return count;
      }
    }
  }
  return count;
}

// Leaf board evaluation (higher is better). dangerExtra is uncancelled
// incoming garbage that will tank under this stack (root nodes only).
export function evaluate(rows, w, dangerExtra) {
  const { heights, max, agg } = columnHeights(rows);
  const { holes, coverDepth } = holeStats(rows, heights);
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
  if (w.tslot) score += w.tslot * tSlots(rows, heights);
  const danger = max + (dangerExtra || 0);
  score += w.dangerW * Math.pow(Math.max(0, danger - w.dangerAt), 2);
  if (max >= w.deathAt) score += w.deathW * (max - w.deathAt + 1);
  return score;
}

// Reward of one move, given the pre-move state and the attack resolution.
export function moveReward(w, st, move, res) {
  let r = 0;
  r += w.atk * res.sent + w.atkCancel * res.cancelled;
  r += (w.lineClear || 0) * move.lines;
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
