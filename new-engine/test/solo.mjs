// Solo diagnostic: play N pieces on an empty board with a fixed 7-bag
// sequence and no opponent. Shows the engine's natural stacking style:
// clear mix (singles/doubles/triples/tetrises), T-spin count, PCs, APP
// under the engine's own accounting, and the final board.
// Config: DEFAULT_CONFIG with depth 6 / beam 64 / budget 90ms, plus any
// numeric overrides from the TREE_A env var (same convention as the bench).
import { chooseMove } from "../src/search.js";
import { boardFromInput, applyCells } from "../src/board.js";
import { attackFor, DEFAULT_CONFIG } from "../src/eval.js";

// Deterministic PRNG (mulberry-style) for the bag sequence.
let a = 12345;
const rnd = () => {
  a = a + 0x6D2B79F5 | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
};
const pieces = [];
for (let b = 0; b < 30; b++) {
  const bag = ["t", "s", "z", "l", "j", "i", "o"];
  for (let i = 6; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  pieces.push(...bag);
}
const cfg = { ...DEFAULT_CONFIG, budgetMs: 90, depth: 6, beamWidth: 64 };
try {
  const ovr = JSON.parse(process.env.TREE_A || "{}");
  for (const k of Object.keys(cfg)) if (typeof ovr[k] === "number") cfg[k] = ovr[k];
} catch {}

let rows = boardFromInput([]);
let hold = null, b2b = 0, combo = 0, atk = 0;
const clears = { 0: 0, 1: 0, 2: 0, 3: 0, 4: 0 };
let spins = 0, pcs = 0;
const N = 140;
const t0 = performance.now();
for (let i = 0; i < N; i++) {
  const input = {
    board: Array.from({ length: 40 }, (_, y) =>
      Array.from({ length: 10 }, (_, x) => (rows[y] >> x & 1 ? "G" : null))),
    current: pieces[i], hold, queue: pieces.slice(i + 1, i + 14),
    b2b, combo, incoming: [],
    rules: { charging: true, chargeAt: 4, chargeBase: 3, pcAttack: 5, pcB2B: 1 },
  };
  const mv = chooseMove(input, cfg);
  // Apply hold bookkeeping approximately (queue pieces are plentiful).
  if (mv.usedHold) {
    if (hold) { const t = hold; hold = pieces[i]; pieces[i] = t; }
    else { hold = pieces[i]; pieces[i] = pieces[i + 1]; }
  }
  const applied = applyCells(rows, mv.cells);
  const res = attackFor({ b2b, combo, incomingTotal: 0, rules: input.rules },
    { lines: applied.lines, spin: mv.spin, pc: applied.pc });
  atk += res.sent;
  clears[applied.lines]++;
  if (mv.spin > 0 && applied.lines > 0) spins++;
  if (applied.pc) pcs++;
  b2b = res.b2b; combo = res.combo; rows = applied.rows;
}
console.log("pieces", N, "attack", atk, "APP", (atk / N).toFixed(3),
  "clears", JSON.stringify(clears), "tspins", spins, "pcs", pcs,
  "ms/move", ((performance.now() - t0) / N).toFixed(1));
for (let y = 11; y >= 0; y--) {
  console.log(rows[y].toString(2).padStart(10, "0").replace(/0/g, ".").replace(/1/g, "#"));
}
