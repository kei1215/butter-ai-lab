// add-derived-parents.mjs — parent/startFrom for derived templates
// (Claude Code request, 2026-12-11,
// reports/2026-12-11-derived-templates-claude.md).
//
// Target set: entries whose derivedFrom states relation 派生. In the current
// file that is 27 entries, of which 20 have a gray base (base:"gray") and 7
// have no pre-existing cells at all (nothing to continue from; no fields
// added). For each gray-base target:
//
//   startFrom — the board the derivation starts from, read from the entry's
//     own source fumen: every page up to the stage's first page is decoded
//     (field / field+operation / field+operation after line clears) and any
//     board whose cell positions are exactly the entry's base cells
//     contributes its piece types. Types are merged only when consistent.
//     startFrom is written ONLY when every base cell's type is established
//     this way — residue that is already gray when the source fumen starts
//     (earlier bags not shown) is never guessed, and the entry is reported
//     unresolved with the count of untyped cells.
//   parent — the single other entry in the file whose completed board
//     (base + book) or afterFire board (completed + then, rows cleared)
//     equals startFrom cell-for-cell, types included. Written as
//     {name, fumen} (the parent's generated fumen identifies it uniquely).
//     No match, or more than one, means no parent field: the parent stage
//     is not in the collected data (typically it exists only as earlier
//     pages of the same source fumen, never adopted as an entry).
//
// Schema and verification live in bench/template-fumen.mjs (startFromBoard)
// and check 10 of bench/check-templates.mjs. After running this, re-run
// bench/add-template-fumens.mjs so generated fumens draw typed bases.
// Idempotent: parent/startFrom on target entries are recomputed from
// scratch. Nothing is written if a resolved entry fails checks 1-8 on top
// of its startFrom.
//
// Usage: node bench/add-derived-parents.mjs [path-to-wiki-templates.json]
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./fumen-lib.mjs";
import { baseCellsOf, boardRows, completedBoardOf, afterFireBoardOf } from "./template-fumen.mjs";

const fumenMod = await import("tetris-fumen");
const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "butter", "wiki-templates.json");
const entries = JSON.parse(readFileSync(file, "utf8"));

const posSet = (b) => new Set([...b.keys()]);
const eqPos = (a, b) => a.size === b.size && [...a].every((k) => b.has(k));
const eqTyped = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);

// Parent boards from the file as read, before any modification.
const parentBoards = entries.map((e) => [
  ["completed", completedBoardOf(e, false)],
  ["afterFire", afterFireBoardOf(e)],
]);

const targets = entries.map((e, i) => [i, e]).filter(([, e]) => (e.derivedFrom || []).some((d) => d.relation === "派生"));
const grayTargets = targets.filter(([, e]) => e.base === "gray");
const noBaseTargets = targets.filter(([, e]) => e.base !== "gray");
console.log(`relation 派生: ${targets.length} entries (${grayTargets.length} gray-base, ${noBaseTargets.length} no base)`);
for (const [i, e] of noBaseTargets) console.log(`  no-base, skipped: [${i}] ${e.name}`);

let resolvedParent = 0, resolvedStartOnly = 0;
const unresolved = [];
for (const [idx, e] of grayTargets) {
  delete e.parent; delete e.startFrom;
  const base = new Set(baseCellsOf(e).map(([x, y]) => x + "," + y));
  // Typed starting board from the source fumen, pages up to the stage start.
  const merged = new Map([...base].map((k) => [k, "x"]));
  let conflict = false, candidates = 0, afterFireCandidate = false;
  const pages = fumenMod.decoder.decode(e.source.fumen.replace(/\?/g, ""));
  const upto = (e.source.pages ? e.source.pages[0] - 1 : pages.length - 1);
  for (let i = 0; i <= upto && i < pages.length; i++) {
    const pg = pages[i];
    let field;
    try { field = lib.boardFromStrLines(pg.field.str({ reduced: false }).split("\n")); } catch { continue; }
    const withOp = new Map(field);
    if (pg.operation) for (const p of fumenMod.Mino.from(pg.operation).positions()) withOp.set(p.x + "," + p.y, pg.operation.type.toLowerCase());
    const cleared = lib.clearFullRows(withOp);
    for (const [label, board] of [["field", field], ["field+op", withOp], ["afterClear", cleared.board]]) {
      if (!eqPos(posSet(board), base)) continue;
      candidates++;
      if (label === "afterClear" && cleared.lines > 0) afterFireCandidate = true;
      for (const [k, v] of board) {
        if (v === "x") continue;
        if (merged.get(k) !== "x" && merged.get(k) !== v) conflict = true;
        merged.set(k, v);
      }
    }
  }
  const grayLeft = [...merged.values()].filter((v) => v === "x").length;
  if (conflict || grayLeft > 0) {
    const reason = conflict
      ? "source fumen pages disagree on base cell types"
      : candidates === 0
        ? `base positions never appear as a whole board in the source fumen (gray subset of diagram/animation pages only); 0/${base.size} base cells typed`
        : `source fumen establishes types for ${base.size - grayLeft}/${base.size} base cells; ${grayLeft} residue cells are already gray when the fumen starts (earlier bags not shown)`;
    unresolved.push({ idx, name: e.name, reason });
    console.log(`  unresolved: [${idx}] ${e.name} — ${reason}`);
    continue;
  }
  // Parent: unique other entry whose completed/afterFire board == startFrom.
  const hits = [];
  parentBoards.forEach((boards, j) => {
    if (j === idx) return;
    for (const [kind, board] of boards) if (eqTyped(board, merged)) hits.push({ j, kind });
  });
  let kind = afterFireCandidate ? "afterFire" : "completed";
  if (hits.length === 1) {
    kind = hits[0].kind;
    const parent = entries[hits[0].j];
    e.parent = { name: parent.name, fumen: parent.fumen };
    resolvedParent++;
    console.log(`  resolved parent+startFrom: [${idx}] ${e.name} <- [${hits[0].j}] ${parent.name} (${kind})`);
  } else {
    resolvedStartOnly++;
    const reason = hits.length === 0
      ? "startFrom fully typed from source fumen, but no entry in the file has this completed/afterFire board (parent stage not adopted as an entry)"
      : `startFrom fully typed, but ${hits.length} entries match it as parent (ambiguous)`;
    unresolved.push({ idx, name: e.name, reason });
    console.log(`  startFrom only: [${idx}] ${e.name} (${kind}) — ${reason}`);
  }
  e.startFrom = { kind, rows: boardRows(merged) };
  // Checks 1-8 on top of startFrom (mirror included) before writing anything.
  const expected = new Map(merged);
  for (const p of e.book) for (const [x, y] of p.c) expected.set(x + "," + y, p.t);
  for (const p of e.then || []) for (const [x, y] of p.c) expected.set(x + "," + y, p.t);
  const fails = lib.checkEntryWithMirror(e, { startBoard: merged, expectedBoard: expected });
  if (fails.length) {
    console.error(`[${idx}] ${e.name}: checks 1-8 on top of startFrom fail: ${fails.join("; ")} — file NOT written`);
    process.exit(1);
  }
}
writeFileSync(file, JSON.stringify(entries, null, 1) + "\n");
console.log(`\nparent+startFrom: ${resolvedParent}; startFrom only (parent not in file): ${resolvedStartOnly}; unresolved gray-base: ${grayTargets.length - resolvedParent - resolvedStartOnly}; no-base skipped: ${noBaseTargets.length}`);
console.log("now re-run bench/add-template-fumens.mjs to redraw typed bases in generated fumens");
