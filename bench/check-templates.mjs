// check-templates.mjs — validate tools/butter/wiki-templates.json entries.
// Implements the checks from reports/2026-12-10-template-collection-claude.md §3
// plus the owner's 7-bag rule (check 8):
//   1. (only when the entry has source.fumen AND the `tetris-fumen` package is importable)
//      book + pre-existing cells + then reproduce the fumen stage board cell-for-cell,
//      including piece types. The stage is re-derived with bench/fumen-lib.mjs's
//      fumenStages, so the comparison is against the exact fumen pages in source.pages.
//      Skipped with a note when tetris-fumen is not installed.
//   2. No overlaps; `rows`/`empty` equal the recomputed bitmasks.
//      (Pre-existing stack cells = rows cells covered by neither book nor then.)
//   3. Placing book pieces in order, none of them floats.
//   4. Every book piece is reachable from spawn (quiz-core pathTo, SRS+).
//   5. Each `then` T-spin is a real spin on the completed board (quiz-core tspins)
//      and clears the declared number of lines. A non-T `then` piece must clear
//      exactly its declared lines and carry no spin label.
//   6. Every placement order consistent with `after` keeps checks 3+4 true
//      (exhaustive up to 6 pieces, sampled topological orders above that).
//   7. The mirrored form (built by program, never stored) passes the same checks.
//   8. Bag rule: the piece sequence (book + then, with the entry's `hold`) must be
//      drawable under the 7-bag system and the stated `bag` numbers must match a
//      feasible draw witness (bench/fumen-lib.mjs bagWitness). Skipped with a note
//      for entries that carry no `bag` fields (hand-authored mid-game forms).
//   9. Generated fumen round-trip (bench/template-fumen.mjs): every entry must
//      carry `fumen` and `mirrorFumen`, rebuilt from the checked book
//      coordinates (derivation parent pages first where a parent is in the
//      file). Decoding must reproduce every page's cumulative board
//      cell-for-cell, piece types included. Skipped with a note when
//      tetris-fumen is not installed.
//  10. Derived-template parent/startFrom (bench/template-fumen.mjs schema,
//      bench/add-derived-parents.mjs): an entry carrying `startFrom` must
//      have its typed cells exactly on its pre-existing (base) cells, no
//      gray/unknown cells, and its book must pass checks 1-8 on top of
//      startFrom (mirror included, via fumen-lib checkEntryWithMirror). An
//      entry carrying `parent` must also carry startFrom, the parent must
//      resolve to exactly one other entry by its generated fumen (name
//      matching), and the parent's completed board (kind "completed") or
//      afterFire board (kind "afterFire": completed + then, rows cleared)
//      must equal startFrom cell-for-cell, types included — mirrored too.
//      startFrom without parent is allowed (parent stage not in the file;
//      listed in the collection report).
// Usage: node bench/check-templates.mjs [path-to-wiki-templates.json]
// Exit code 0 = all adopted checks pass.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as lib from "./fumen-lib.mjs";
import { verifyGenerated, startFromBoard, parentBoardOf, baseCellsOf } from "./template-fumen.mjs";

const require = createRequire(import.meta.url);
const QUIZ = require(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "ai-coach", "quiz", "quiz-core.js"));
const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "butter", "wiki-templates.json");
const entries = JSON.parse(readFileSync(file, "utf8"));

let fumenMod = null;
try { fumenMod = await import("tetris-fumen"); } catch { /* check 1 skipped */ }

const key = (cells) => cells.map((c) => c.join(",")).sort().join("|");
function baseOf(e) {
  const covered = new Set();
  e.book.forEach((p) => p.c.forEach((c) => covered.add(c.join(","))));
  (e.then || []).forEach((t) => t.c.forEach((c) => covered.add(c.join(","))));
  const base = [];
  e.rows.forEach((bits, y) => { for (let x = 0; x < 10; x++) if ((bits >> x & 1) && !covered.has(x + "," + y)) base.push([x, y]); });
  return base;
}
function boardFrom(base, pieces) {
  const B = Array.from({ length: 24 }, () => Array(10).fill(null));
  for (const [x, y] of base) B[y][x] = "g";
  for (const p of pieces) for (const [x, y] of p.c) B[y][x] = p.t;
  return B;
}
const rests = (B, cells) => cells.some(([x, y]) => y === 0 || B[y - 1][x]);

function checkEntry(e, label) {
  const notes = [];
  let ok = true;
  const fail = (m) => { ok = false; notes.push("FAIL: " + m); };
  const then = e.then || [];
  const base = baseOf(e), book = e.book, H = e.rows.length;
  // gray-base entries (owner rule: gray = free-fill foundation): the base must
  // exist, and the gray region must have no gaps (no empty cell enclosed
  // within/under it) in the completed board.
  if (e.base === "gray") {
    if (!base.length) fail("base is 'gray' but the entry has no base cells");
    const occ = new Map();
    base.forEach(([x, y]) => occ.set(x + "," + y, "x"));
    book.forEach((p) => p.c.forEach(([x, y]) => occ.set(x + "," + y, p.t)));
    then.forEach((t) => t.c.forEach(([x, y]) => occ.set(x + "," + y, t.t)));
    const gaps = lib.grayGaps(occ);
    if (gaps.length) fail(`gray base has enclosed gaps at ${gaps.slice(0, 4).map((c) => c.join(",")).join(" ")} (${gaps.length})`);
  } else if (e.base !== undefined) {
    fail(`unknown base kind: ${e.base}`);
  }
  // check 2
  const seen = new Map();
  const put = (cells, tag) => { for (const [x, y] of cells) { const k = x + "," + y; if (seen.has(k)) fail(`overlap at ${k} (${seen.get(k)} vs ${tag})`); seen.set(k, tag); } };
  put(base, "base"); book.forEach((p, i) => put(p.c, "book" + i)); then.forEach((t, i) => put(t.c, "then" + i));
  const rows2 = Array(H).fill(0), empty2 = Array(H).fill(0);
  base.forEach(([x, y]) => rows2[y] |= 1 << x); book.forEach((p) => p.c.forEach(([x, y]) => rows2[y] |= 1 << x));
  then.forEach((t) => t.c.forEach(([x, y]) => empty2[y] |= 1 << x));
  if (JSON.stringify(rows2) !== JSON.stringify(e.rows)) fail("rows != recomputed bitmask");
  if (JSON.stringify(empty2.slice(0, H)) !== JSON.stringify(e.empty) && !(then.length <= 1 && JSON.stringify(recomputeEmpty(e)) === JSON.stringify(e.empty))) fail("empty != recomputed bitmask");
  book.forEach((p, i) => { if (p.c.length !== 4) fail(`book[${i}] is not 4 cells`); });
  // checks 3+4, listed order
  const placed = [];
  for (let i = 0; i < book.length; i++) {
    const B = boardFrom(base, placed);
    if (!rests(B, book[i].c)) fail(`book[${i}] (${book[i].t}) floats`);
    if (!QUIZ.pathTo(B, book[i].t, book[i].c)) fail(`book[${i}] (${book[i].t}) unreachable (pathTo null)`);
    placed.push(book[i]);
  }
  // check 6: every after-consistent order
  if (book.length > 1) {
    let bad = 0, total = 0;
    if (book.length <= 6) {
      const perms = [];
      const gen = (prefix, rest) => { if (!rest.length) return perms.push(prefix);
        for (let i = 0; i < rest.length; i++) { const idx = rest[i];
          if ((book[idx].after || []).every((a) => prefix.includes(a))) gen([...prefix, idx], rest.filter((r) => r !== idx)); } };
      gen([], book.map((_, i) => i));
      total = perms.length;
      for (const ord of perms) { const pl = []; let good = true;
        for (const i of ord) { const B = boardFrom(base, pl);
          if (!rests(B, book[i].c) || !QUIZ.pathTo(B, book[i].t, book[i].c)) { good = false; break; } pl.push(book[i]); }
        if (!good) bad++; }
    } else {
      const after = book.map((p) => p.after || []);
      const ords = lib.topoOrders(after, book.length, 80);
      total = ords.length;
      const startMap = new Map(base.map(([x, y]) => [x + "," + y, "x"]));
      for (const ord of ords) {
        const B = new Map(startMap); let good = true;
        for (const i of ord) {
          if (!lib.restsOn(B, book[i].c) || lib.reachable(B, book[i].t, book[i].c) === false) { good = false; break; }
          for (const [x, y] of book[i].c) B.set(x + "," + y, book[i].t);
        }
        if (!good) bad++;
      }
    }
    if (bad) fail(`check6: ${bad}/${total} after-consistent orders break support/reachability`);
  }
  // check 5 (spec: T-spin validity by the 3-corner rule — bench/fumen-lib.mjs classifySpin;
  // quiz-core's tspins list is kept as a diagnostic because it applies extra constraints)
  const Bfull = boardFrom(base, book);
  const mapBoard = new Map();
  base.forEach(([x, y]) => mapBoard.set(x + "," + y, "x"));
  book.forEach((p) => p.c.forEach(([x, y]) => mapBoard.set(x + "," + y, p.t)));
  then.forEach((t, i) => {
    const rowsOfPiece = [...new Set(t.c.map((c) => c[1]))];
    const cleared = rowsOfPiece.filter((y) =>
      Array.from({ length: 10 }, (_, x) => Bfull[y][x] || t.c.some(([xx, yy]) => xx === x && yy === y)).every(Boolean)).length;
    if (t.t === "t") {
      const cls = lib.classifySpin(mapBoard, { t: "t", c: t.c });
      if (!cls || cls.notSpin) { fail(`then[${i}] is not a T-spin by the 3-corner rule`); return; }
      if (t.spin && cls.spin !== t.spin) fail(`then[${i}] spin is ${cls.spin}, declared ${t.spin}`);
      if (t.lines !== undefined && cls.lines !== t.lines) fail(`then[${i}] clears ${cls.lines} lines, declared ${t.lines}`);
      notes.push(`then[${i}] pathTo on completed board: ${QUIZ.pathTo(Bfull, "t", t.c) ? "OK" : "null (fires before the roof closes)"}`);
    } else {
      if (t.spin) fail(`then[${i}] is a ${t.t} piece but declares spin ${t.spin}`);
      if (!cleared) fail(`then[${i}] (${t.t}) clears no lines on the completed board`);
      else if (t.lines !== undefined && cleared !== t.lines) fail(`then[${i}] clears ${cleared} lines, declared ${t.lines}`);
    }
  });
  // check 8: bag rule
  const seq = [...book.map((p) => p.t), ...then.map((p) => p.t)];
  const stated = [...book.map((p) => p.bag), ...then.map((p) => p.bag)];
  if (stated.every((b) => Number.isInteger(b))) {
    if (!lib.bagWitness(seq, e.hold || null, stated)) fail("check8: bag rule violated (sequence not drawable under 7-bag + hold with the stated bags)");
  } else if (stated.some((b) => Number.isInteger(b))) {
    fail("check8: bag fields present on only some pieces");
  } else {
    if (!lib.bagWitness(seq, e.hold || null, null)) notes.push("check8: no bag fields; sequence is bag-feasible but bags are unstated");
    else notes.push("check8 skipped (no bag fields on this entry)");
  }
  // check 1 (fumen cross-check, stage-exact via fumen-lib)
  if (e.source && e.source.fumen) {
    if (!fumenMod) notes.push("check1 skipped (tetris-fumen not installed)");
    else {
      try {
        const pages = fumenMod.decoder.decode(e.source.fumen.replace(/\?/g, ""));
        const mine = new Map();
        base.forEach(([x, y]) => mine.set(x + "," + y, "x"));
        book.forEach((p) => p.c.forEach(([x, y]) => mine.set(x + "," + y, p.t)));
        then.forEach((t) => t.c.forEach(([x, y]) => mine.set(x + "," + y, t.t)));
        const mismatchOf = (expected) => {
          for (const [k, v] of expected) { const mv = mine.get(k); if (mv === undefined) return "missing " + k; if (e.base === "gray" ? mv !== v : (mv !== "x" && mv !== v)) return `type at ${k}: fumen ${v} vs entry ${mv}`; }
          if (mine.size !== expected.size) return `cell count ${mine.size} vs fumen ${expected.size}`;
          return null;
        };
        if (pages.length === 1) {
          const expected = lib.boardFromStrLines(pages[0].field.str({ reduced: false }).split("\n"));
          const mm = mismatchOf(expected);
          if (mm) fail("check1: " + mm); else notes.push("check1: fumen board match");
        } else {
          const { stages, needsCheck: stageNc } = lib.fumenStages(pages, fumenMod.Mino);
          const want = e.source.pages || null;
          const stageBoard = (s) => {
            const b = new Map(s.startBoard);
            for (const p of s.placements) for (const [x, y] of p.c) b.set(x + "," + y, p.t);
            if (s.clearPiece) for (const [x, y] of s.clearPiece.c) b.set(x + "," + y, s.clearPiece.t);
            return b;
          };
          let st = want ? stages.find((s) => s.startPage + 1 === want[0] && s.endPage + 1 === want[1]) : null;
          if (!st && stages.length === 1) st = stages[0];
          if (st) {
            const mm = mismatchOf(stageBoard(st));
            if (mm) fail("check1: " + mm); else notes.push("check1: fumen stage match");
          } else {
            // no page range recorded (hand-authored entries): any single stage whose
            // board equals the entry's board validates it. If the fumen's pages are
            // not readable by tetris-fumen at all, check 1 cannot run — note, not fail
            // (the collector never adopts entries from such fumens; this only covers
            // hand-authored entries verified with other tools).
            const hit = stages.find((s) => !mismatchOf(stageBoard(s)));
            if (hit) notes.push("check1: fumen stage match (pages " + (hit.startPage + 1) + "-" + (hit.endPage + 1) + ")");
            else if (!stages.length && stageNc.length) notes.push("check1 skipped: " + stageNc[0].reason);
            else fail("check1: no fumen stage matches the entry board");
          }
        }
      } catch (err) { fail("check1: fumen decode/stage error: " + String(err).slice(0, 80)); }
    }
  }
  return { label, ok, notes };
}
// opener-lib semantics: `empty` marks only the FIRST then piece's cells.
function recomputeEmpty(e) {
  const out = Array(e.rows.length).fill(0);
  const t0 = (e.then || [])[0];
  if (t0) for (const [x, y] of t0.c) out[y] |= 1 << x;
  return out;
}
function mirrorEntry(e) {
  const PM = { l: "j", j: "l", s: "z", z: "s" };
  const mx = ([x, y]) => [9 - x, y];
  const m = JSON.parse(JSON.stringify(e));
  if (m.source) delete m.source.fumen; // check 1 compares against the authored orientation only
  m.book = e.book.map((p) => ({ ...p, t: PM[p.t] || p.t, c: p.c.map(mx) }));
  m.then = (e.then || []).map((t) => ({ ...t, t: PM[t.t] || t.t, c: t.c.map(mx), rot: t.rot === 1 ? 3 : t.rot === 3 ? 1 : t.rot }));
  if (m.hold) m.hold = PM[m.hold] || m.hold;
  const rev = (bits) => { let r = 0; for (let x = 0; x < 10; x++) if (bits >> x & 1) r |= 1 << (9 - x); return r; };
  m.rows = e.rows.map(rev); m.empty = e.empty.map(rev);
  return m;
}

// check 10: derived-template parent/startFrom (see header). Returns fails[].
function check10(e, idx) {
  const fails = [];
  if (!e.startFrom && !e.parent) return fails;
  if (e.parent && !e.startFrom) fails.push("check10: parent present but startFrom missing");
  let start = null;
  try { start = startFromBoard(e); } catch (err) { fails.push("check10: " + String(err.message || err)); }
  if (start) {
    const basePos = new Set(baseCellsOf(e).map(([x, y]) => x + "," + y));
    if (start.size !== basePos.size || [...start.keys()].some((k) => !basePos.has(k))) {
      fails.push(`check10: startFrom cells (${start.size}) are not exactly the entry's base cells (${basePos.size})`);
    }
    // book passes checks 1-8 on top of startFrom (mirror included)
    const expected = new Map(start);
    for (const p of e.book) for (const [x, y] of p.c) expected.set(x + "," + y, p.t);
    for (const p of e.then || []) for (const [x, y] of p.c) expected.set(x + "," + y, p.t);
    for (const f of lib.checkEntryWithMirror(e, { startBoard: start, expectedBoard: expected })) {
      fails.push("check10 (book on startFrom): " + f);
    }
  }
  if (e.parent && start) {
    const hits = entries.map((p, j) => [p, j]).filter(([p, j]) => j !== idx && p.fumen === e.parent.fumen);
    if (hits.length !== 1) {
      fails.push(`check10: parent fumen resolves to ${hits.length} entries, expected exactly 1`);
    } else {
      const [parent] = hits[0];
      if (parent.name !== e.parent.name) fails.push(`check10: parent name ${JSON.stringify(e.parent.name)} != resolved entry name ${JSON.stringify(parent.name)}`);
      for (const mirror of [false, true]) {
        const want = mirror ? lib.mirrorBoard(start) : start;
        const got = parentBoardOf(parent, e.startFrom.kind, mirror);
        if (got.size !== want.size || [...want].some(([k, v]) => got.get(k) !== v)) {
          fails.push(`check10${mirror ? " [mirror]" : ""}: parent ${e.startFrom.kind} board != startFrom cell-for-cell`);
        }
      }
    }
  }
  return fails;
}

let allOk = true, passed = 0, check9Passed = 0, check10Count = 0, check10Passed = 0;
entries.forEach((e, idx) => {
  const r1 = checkEntry(e, e.name), r2 = checkEntry(mirrorEntry(e), e.name + " [mirror]");
  // check 9: generated fumen / mirrorFumen round-trip (needs the whole entry
  // list: derivation parent pages are part of the generated fumen)
  const notes9 = [];
  let ok9 = true;
  if (!fumenMod) {
    notes9.push("check9 skipped (tetris-fumen not installed)");
  } else {
    for (const mirror of [false, true]) {
      const fails = verifyGenerated(entries, idx, mirror ? e.mirrorFumen : e.fumen, fumenMod, mirror);
      if (fails.length) { ok9 = false; notes9.push(...fails.map((f) => `check9${mirror ? " [mirror]" : ""}: ${f}`)); }
    }
    if (ok9) check9Passed++;
  }
  // check 10: parent/startFrom where present
  const fails10 = check10(e, idx);
  if (e.startFrom || e.parent) { check10Count++; if (!fails10.length) check10Passed++; }
  const okE = r1.ok && r2.ok && ok9 && !fails10.length;
  if (okE) passed++; else allOk = false;
  console.log(`${okE ? "PASS" : "FAIL"}  ${e.name}`);
  for (const n of [...r1.notes, ...r2.notes.map((n) => "[mirror] " + n), ...notes9, ...fails10]) console.log("    " + n);
});
console.log(`\n${passed}/${entries.length} entries pass (incl. mirror checks)`);
if (fumenMod) console.log(`check9 (generated fumen round-trip): ${check9Passed}/${entries.length} entries pass`);
console.log(`check10 (parent/startFrom): ${check10Passed}/${check10Count} entries carrying parent/startFrom pass`);
process.exit(allOk ? 0 : 1);
