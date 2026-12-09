// Position probes: does the engine take a tetris when one is set up, and
// what does it build from an empty board? Prints boards so a human can see.
import { chooseMove } from "../src/search.js";
import { boardFromInput, applyCells } from "../src/board.js";
import { DEFAULT_CONFIG } from "../src/eval.js";

const cfg = { ...DEFAULT_CONFIG, budgetMs: 90, depth: 6, beamWidth: 64 };
try {
  const ovr = JSON.parse(process.env.TREE_A || "{}");
  for (const k of Object.keys(cfg)) if (typeof ovr[k] === "number") cfg[k] = ovr[k];
} catch {}

function toInput(rows, current, hold, queue, b2b = 0, combo = 0) {
  return {
    board: Array.from({ length: 40 }, (_, y) =>
      Array.from({ length: 10 }, (_, x) => (rows[y] >> x & 1 ? "G" : null))),
    current, hold, queue, b2b, combo, incoming: [],
    rules: { charging: true, chargeAt: 4, chargeBase: 3, pcAttack: 5, pcB2B: 1 },
  };
}
function show(rows, label) {
  console.log("--", label);
  for (let y = 9; y >= 0; y--) {
    console.log(rows[y].toString(2).padStart(10, "0").replace(/0/g, ".").replace(/1/g, "#"));
  }
}

// Probe 1: clean 9-wide stack 4 high, well at column 9 (rightmost), I in hand.
{
  const rows = boardFromInput([]);
  for (let y = 0; y < 4; y++) rows[y] = 0b0111111111; // cols 0..8 filled, col 9 open
  const mv = chooseMove(toInput(rows, "i", null, ["t", "s", "z", "l", "j", "o", "t"]), cfg);
  console.log("probe1 (tetris ready, I in hand): cells", JSON.stringify(mv.cells), "spin", mv.spin, "hold", mv.usedHold);
}

// Probe 2: from empty, play 14 fixed pieces and show the board.
{
  let rows = boardFromInput([]);
  let hold = null;
  const seq = ["l", "j", "t", "s", "z", "o", "i", "l", "j", "t", "s", "z", "o", "i"];
  let clears = 0;
  for (let i = 0; i < seq.length; i++) {
    const mv = chooseMove(toInput(rows, seq[i], hold, seq.slice(i + 1).concat(["t", "l", "j"])), cfg);
    let piece = seq[i];
    if (mv.usedHold) {
      if (hold) { const t = hold; hold = piece; piece = t; }
      else { hold = piece; piece = seq[i + 1]; }
    }
    const applied = applyCells(rows, mv.cells);
    clears += applied.lines;
    rows = applied.rows;
  }
  console.log("probe2: lines cleared in 14 pieces:", clears);
  show(rows, "probe2 board after 14 pieces");
}
