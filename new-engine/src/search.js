// Time-boxed beam search over placements.
import { boardFromInput, applyCells, garbageHole, tankRows, columnHeights, FULL } from "./board.js";
import { placements } from "./movegen.js";
import { attackFor, evaluate, moveReward, tetrisPot, tSlotInfo, nearSlotInfo } from "./eval.js";
import { SHAPES, SPAWN_X } from "./pieces.js";

// Expand one node by one piece. Returns child nodes (unsorted).
function expand(node, piece, cfg, isRoot) {
  const pls = placements(node.rows, piece);
  const out = [];
  // Phase-5 setup state of the parent board (for the orderW ordering
  // bonus): formed-T-slot lines, tetris potential, and the well columns
  // that achieve the potential. Computed once per expansion, and only
  // when a phase-5 mechanism is on; children carry their own state so
  // deeper expansions read it off the node instead of recomputing.
  let pSlot = 0, pPot = 0, wellCols = null;
  if (cfg.orderW || cfg.extendW) {
    if (node.slotBest !== undefined) {
      pSlot = node.slotBest;
      pPot = node.tetPot;
    } else {
      const ph = columnHeights(node.rows);
      pSlot = tSlotInfo(node.rows, ph.heights).bestLines;
      pPot = tetrisPot(node.rows, ph.heights);
    }
    if (cfg.orderW && pPot > 0) {
      const ph = columnHeights(node.rows);
      wellCols = new Set();
      for (let c = 0; c < 10; c++) {
        const target = FULL ^ (1 << c);
        let k = 0;
        for (let y = ph.heights[c]; y < 40 && k < 4; y++) {
          if (node.rows[y] === target) k++;
          else break;
        }
        if (k === pPot) wellCols.add(c);
      }
    }
  }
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
    // counts as danger after a clearing move (it stays queued). After a
    // non-clearing move the garbage tanks immediately: with tankSim on, the
    // child gets the real post-tank board (hole at the existing garbage
    // hole when there is one) instead of a height fudge, so deeper plies
    // dig on the position that actually comes; rows pushed past the top
    // are priced with deathW each.
    let evalRows = applied.rows;
    let childRows = applied.rows;
    let dangerExtra = 0;
    let deathExtra = 0;
    if (isRoot && node.incoming > 0) {
      if (applied.lines > 0) {
        dangerExtra = Math.max(0, node.incoming - res.attack) * 0.5;
      } else if (cfg.tankSim) {
        const hole = garbageHole(applied.rows);
        const t = tankRows(applied.rows, node.incoming, hole >= 0 ? hole : 4);
        evalRows = childRows = t.rows;
        deathExtra = t.overflow;
      } else {
        dangerExtra = node.incoming;
      }
    }
    // I-availability for the child (gates the tetris-potential leaf term):
    // the pieces placed after this child are ctx.seq[depth-1], [depth], ...
    const depth = node.depth + 1;
    const seq = node.ctx ? node.ctx.seq : [];
    const iSoon = (seq[depth - 1] === "i" || seq[depth] === "i" || (node.ctx && node.ctx.holdI))
      ? 1 : (seq[depth + 1] === "i" ? 0.5 : 0);
    // T-availability, same shape (gates the T-spin potential leaf term).
    const tSoon = (seq[depth - 1] === "t" || seq[depth] === "t" || (node.ctx && node.ctx.holdT))
      ? 1 : (seq[depth + 1] === "t" ? 0.5 : 0);
    // Leaf cash-in lookahead: the best move reward the NEXT piece (or a held
    // I/T) could already score on this child's board, priced with the real
    // attack accounting and discounted by cashW. Added to the score only
    // (never to rewardSum — it is a horizon estimate, not a played move), so
    // a cashable tetris/T-spin sitting at the horizon pulls every ancestor
    // toward the line that enables it, instead of being pruned unseen.
    let cashBonus = 0, preHeights = null;
    if (cfg.cashW) {
      const nextP = seq[depth - 1];
      const wantI = nextP === "i" || (node.ctx && node.ctx.holdI);
      const wantT = nextP === "t" || (node.ctx && node.ctx.holdT);
      if (wantI || wantT) {
        preHeights = columnHeights(childRows);
        const cst = { b2b: res.b2b, combo: res.combo, incomingTotal: 0, rules: node.rules };
        let best = 0;
        if (wantI) {
          const k = tetrisPot(childRows, preHeights.heights);
          if (k > 0) {
            const mv = { lines: k, spin: 0, pc: false };
            best = Math.max(best, moveReward(cfg, cst, mv, attackFor(cst, mv)));
          }
        }
        if (wantT) {
          const ts = tSlotInfo(childRows, preHeights.heights);
          if (ts.bestLines > 0) {
            const mv = { lines: ts.bestLines, spin: 2, pc: false };
            best = Math.max(best, moveReward(cfg, cst, mv, attackFor(cst, mv)));
          }
        }
        cashBonus = cfg.cashW * best;
      }
    }
    // Follow-up setup credit: a B2B clear is worth more when the board it
    // leaves can cash AGAIN — the streak survives on follow-up setups, not
    // on the clear itself. Credit the post-clear board's own cash-in
    // potential (tetris rows an I would clear now, gated by I availability
    // in the following pieces; the lines a formed T-slot would complete,
    // gated by T availability), scaled by the chain level this clear
    // reaches, mirroring chainKeep's scale. Added to reward (not just the
    // node score): it is a property of this played transition, earned once
    // at the clear, and must accumulate into ancestors' rewardSum like the
    // clear's own chainKeep does.
    if ((cfg.followW || cfg.nearSlotW) && res.isB2BClear) {
      if (!preHeights) preHeights = columnHeights(childRows);
      const chainScale = 1 + 0.12 * res.b2b;
      if (cfg.followW) {
        const potF = tetrisPot(childRows, preHeights.heights);
        let spinF = 0;
        if (tSoon > 0) spinF = tSlotInfo(childRows, preHeights.heights).bestLines;
        const followPot = potF * (iSoon || 0) + spinF * (tSoon || 0);
        if (followPot > 0) reward += cfg.followW * followPot * chainScale;
      }
      if (cfg.nearSlotW && tSoon > 0) {
        // The cover must land before the T does: a non-T piece in hold,
        // or the very next piece to be placed is a non-T piece. (If the
        // next piece is the T itself, it has to be played or held before
        // any cover can land — the near-slot cannot be finished in time.)
        const nextP = seq[depth - 1];
        const cover = !!((node.ctx && node.ctx.holdPiece && node.ctx.holdPiece !== "t")
          || (nextP && nextP !== "t"));
        if (cover) {
          const nearLines = nearSlotInfo(childRows, preHeights.heights);
          if (nearLines > 0) reward += cfg.nearSlotW * nearLines * (tSoon || 0) * chainScale;
        }
      }
    }
    // Phase-5 child setup state + move-ordering bonus. The bonus enters
    // the node SCORE only (never rewardSum): it exists to keep setup
    // lines inside the beam until their cash-in becomes visible to the
    // real evaluation, not to pretend the setup itself scored.
    let slotBest = 0, tetPot = 0, orderBonus = 0;
    if (cfg.orderW || cfg.extendW) {
      if (!preHeights) preHeights = columnHeights(childRows);
      slotBest = tSlotInfo(childRows, preHeights.heights).bestLines;
      tetPot = tetrisPot(childRows, preHeights.heights);
      if (cfg.orderW) {
        orderBonus += cfg.orderW * (slotBest - pSlot);
        if (wellCols && applied.lines === 0) {
          let fill = 0;
          for (let ci = 0; ci < 4; ci++) if (wellCols.has(pl.cells[ci][0])) fill++;
          orderBonus -= cfg.orderW * 0.5 * fill;
        }
      }
    }
    out.push({
      rows: childRows,
      b2b: res.b2b,
      combo: res.combo,
      incoming: 0,
      rules: node.rules,
      depth,
      ctx: node.ctx,
      rewardSum: node.rewardSum + reward,
      score: node.rewardSum + reward + evaluate(evalRows, cfg, dangerExtra, iSoon, tSoon, preHeights,
        { b2b: res.b2b, chargeAt: node.rules.chargeAt ?? 4, chargeBase: node.rules.chargeBase ?? 3 })
        + cashBonus + orderBonus + (deathExtra ? cfg.deathW * deathExtra : 0),
      root: node.root || { piece, usedHold: node.usedHold, cells: pl.cells, spin: pl.spin },
      // Phase-5 search metadata: what this move did (drives the adaptive
      // beam and selective extension in chooseMove) and the child's
      // setup state (drives orderW at the next ply).
      lastB2B: !!res.isB2BClear,
      lastSpin: pl.spin,
      lastLines: applied.lines,
      fromB2B: !!node.lastB2B,
      slotBest: (cfg.orderW || cfg.extendW) ? slotBest : undefined,
      tetPot: (cfg.orderW || cfg.extendW) ? tetPot : undefined,
    });
  }
  return out;
}

// Choose a move for one begin() input. cfg is the merged config.
// Returns { piece, usedHold, cells, spin }.
export function chooseMove(input, cfg, layer) {
  const rows = boardFromInput(input.board);
  // Opening template layer: while a book is active it supplies the move;
  // the search plays everything else (and takes over on any abort).
  if (cfg.openers && layer) {
    try {
      const tm = layer.move(input, rows, cfg);
      if (tm) return tm;
    } catch { /* a template-layer fault must never cost the move */ }
  }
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
      depth: 0,
      // holdI / holdT: that piece is grabbable from hold at any time —
      // either it is the held piece, or (hold branch) the current piece
      // becomes the held one.
      ctx: {
        seq: br.seq,
        holdI: hold === "i" || (br.usedHold && current === "i"),
        holdT: hold === "t" || (br.usedHold && current === "t"),
        // The piece sitting in hold for the whole line (the search never
        // holds mid-line; only the root branches swap).
        holdPiece: br.usedHold ? current : hold,
      },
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
        // Check the clock every expansion: at ~0.1-0.4 ms per expansion,
        // the old every-64-expansions check overshot the budget by tens
        // of ms under parallel bench load (measured ~104 ms at budget 90).
        if (outOfBudget()) break;
      }
      if (!children.length) break;
      children.sort((a, b) => b.score - a.score);
      beam.level = children.slice(0, cfg.beamWidth);
      // (b) Adaptive beam: right after a B2B clear, the follow-up setup
      // moves are exactly the ones a fixed beam prunes (their payoff is
      // one more clear away). Keep up to adaptW extra children whose
      // parent just cleared with B2B, in score order; the maxNodes /
      // budget caps still bound the total work.
      if (cfg.adaptW) {
        let extra = 0;
        for (let i = cfg.beamWidth; i < children.length && extra < cfg.adaptW; i++) {
          if (children[i].fromB2B) { beam.level.push(children[i]); extra++; }
        }
      }
      beam.depth += 1;
      consider(beam.level);
      if (outOfBudget()) break;
    }
    // (c) Selective extension: lines whose last move was a spin or that
    // completed a setup (formed T-slot / tetris-ready well) get up to
    // extendDepth extra plies at narrow width, so the cash-in (and the
    // follow-up after it) enters the horizon before the line is judged.
    if (cfg.extendW && beam.level.length && !outOfBudget()) {
      const isSetupEnd = (n) => n.lastSpin > 0 || n.tetPot === 4 || (n.slotBest ?? 0) > 0;
      let frontier = beam.level.filter(isSetupEnd);
      for (let ext = 0; ext < (cfg.extendDepth || 2) && frontier.length && !outOfBudget(); ext++) {
        const piece = beam.br.seq[beam.depth + ext - 1];
        if (!piece) break;
        let children = [];
        for (const node of frontier) {
          children = children.concat(expand(node, piece, cfg, false));
          expansions += 1;
          if (outOfBudget()) break;
        }
        if (!children.length) break;
        children.sort((a, b) => b.score - a.score);
        children = children.slice(0, cfg.extendW);
        consider(children);
        frontier = children.filter(isSetupEnd);
      }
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
