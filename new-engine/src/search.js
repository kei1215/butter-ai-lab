// Time-boxed beam search over placements.
import { boardFromInput, applyCells } from "./board.js";
import { placements } from "./movegen.js";
import { attackFor, evaluate, moveReward } from "./eval.js";
import { SHAPES, SPAWN_X } from "./pieces.js";

// Expand one node by one piece. Returns child nodes (unsorted).
function expand(node, piece, cfg, isRoot) {
  const pls = placements(node.rows, piece);
  const out = [];
  for (let i = 0; i < pls.length; i++) {
    const pl = pls[i];
    const applied = applyCells(node.rows, pl.cells);
    const st = { b2b: node.b2b, combo: node.combo, incomingTotal: isRoot ? node.incoming : 0, rules: node.rules };
    const move = { lines: applied.lines, spin: pl.spin, pc: applied.pc };
    const res = attackFor(st, move);
    let reward = moveReward(cfg, st, move, res);
    // Hold moves carry a small execution risk the search cannot see: the
    // harness path-finds the swapped piece on the frame AFTER the hold,
    // and garbage tanking in between can invalidate the planned cells
    // (counted as a "miss"; observed ~1 per 3000 moves, always with
    // pending incoming). Discount hold moves while garbage is pending.
    if (isRoot && node.usedHold && node.incoming > 0) reward -= cfg.holdRisk || 0;
    // Root only: uncancelled incoming still threatens the stack — half of it
    // counts as danger after a clearing move (it stays queued), all of it
    // after a non-clearing move (it tanks). Deeper nodes have no pending.
    const dangerExtra = isRoot
      ? (applied.lines > 0 ? Math.max(0, node.incoming - res.attack) * 0.5 : node.incoming)
      : 0;
    out.push({
      rows: applied.rows,
      b2b: res.b2b,
      combo: res.combo,
      incoming: 0,
      rules: node.rules,
      rewardSum: node.rewardSum + reward,
      score: node.rewardSum + reward + evaluate(applied.rows, cfg, dangerExtra),
      root: node.root || { piece, usedHold: node.usedHold, cells: pl.cells, spin: pl.spin },
    });
  }
  return out;
}

// Choose a move for one begin() input. cfg is the merged config.
// Returns { piece, usedHold, cells, spin }.
export function chooseMove(input, cfg) {
  const rows = boardFromInput(input.board);
  const queue = (input.queue || []).map((q) => String(q).toLowerCase());
  const current = String(input.current || "t").toLowerCase();
  const hold = input.hold ? String(input.hold).toLowerCase() : null;
  const incoming = (input.incoming || []).reduce((a, b) => a + (b > 0 ? b : 0), 0);
  const rules = input.rules || { charging: true, chargeAt: 4, chargeBase: 3, pcAttack: 5, pcB2B: 1 };
  const deadline = performance.now() + cfg.budgetMs;
  let expansions = 0;
  let bestRoot = null;
  let bestScore = -Infinity;
  const consider = (level) => {
    if (level.length && level[0].root && level[0].score > bestScore) {
      bestScore = level[0].score;
      bestRoot = level[0].root;
    }
  };
  const outOfBudget = () => expansions > cfg.maxNodes || performance.now() > deadline;

  // Root branches: [firstPiece, pieceSequenceAfter, usedHold]
  const branches = [{ piece: current, seq: queue, usedHold: false }];
  if (hold) branches.push({ piece: hold, seq: queue, usedHold: true });
  else if (queue.length) branches.push({ piece: queue[0], seq: queue.slice(1), usedHold: true });

  // Phase A: expand the root level of every branch first, so the hold branch
  // is never starved by the clock.
  const beams = [];
  for (const br of branches) {
    const rootNode = {
      rows, b2b: Math.max(0, input.b2b || 0), combo: Math.max(0, input.combo || 0),
      incoming, rules, rewardSum: 0, score: -Infinity, root: null, usedHold: br.usedHold,
    };
    let level = expand(rootNode, br.piece, cfg, true);
    expansions += 1;
    level.sort((a, b) => b.score - a.score);
    level = level.slice(0, cfg.beamWidth);
    consider(level);
    beams.push({ br, level, depth: 1 });
  }

  // Phase B: deepen each beam in turn while budget remains.
  for (const beam of beams) {
    const maxDepth = Math.min(cfg.depth, 1 + beam.br.seq.length);
    while (beam.depth < maxDepth && beam.level.length) {
      const piece = beam.br.seq[beam.depth - 1];
      let children = [];
      for (const node of beam.level) {
        children = children.concat(expand(node, piece, cfg, false));
        expansions += 1;
        if ((expansions & 63) === 0 && outOfBudget()) break;
      }
      if (!children.length) break;
      children.sort((a, b) => b.score - a.score);
      beam.level = children.slice(0, cfg.beamWidth);
      beam.depth += 1;
      consider(beam.level);
      if (outOfBudget()) break;
    }
    if (outOfBudget()) break;
  }

  if (bestRoot) return bestRoot;
  // Fallback (board too high for the generator to start): drop the current
  // piece straight down in its spawn column. The game is almost certainly
  // lost at this point; this only keeps the package contract.
  const cells = SHAPES[current][0].map(([dx, dy]) => [SPAWN_X[current] + dx, dy + 2]);
  return { piece: current, usedHold: false, cells, spin: 0 };
}
