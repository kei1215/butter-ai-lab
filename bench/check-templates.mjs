// check-templates.mjs — validate tools/butter/wiki-templates.json entries.
// Implements the checks from reports/2026-12-10-template-collection-claude.md §3:
//   1. (only when the entry has source.fumen AND the `tetris-fumen` package is importable)
//      book + pre-existing cells + then reproduce the fumen page's field cell-for-cell,
//      including piece types. Skipped with a note when tetris-fumen is not installed.
//   2. No overlaps; `rows`/`empty` equal the recomputed bitmasks.
//      (Pre-existing stack cells = rows cells covered by neither book nor then.)
//   3. Placing book pieces in order, none of them floats.
//   4. Every book piece is reachable from spawn (quiz-core pathTo, SRS+).
//   5. Each `then` T-spin is a real spin on the completed board (quiz-core tspins)
//      and clears the declared number of lines (full rows among the T's rows).
//      Also reported as a diagnostic: whether the then-T still has a path on the
//      completed board (some setups fire before the last roof piece lands).
//   6. Every placement order consistent with `after` keeps checks 3+4 true.
//   7. The mirrored form (built by program, never stored) passes the same checks.
// Usage: node bench/check-templates.mjs [path-to-wiki-templates.json]
// Exit code 0 = all adopted checks pass.
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const QUIZ = require(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "ai-coach", "quiz", "quiz-core.js"));
const file = process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tools", "butter", "wiki-templates.json");
const entries = JSON.parse(readFileSync(file, "utf8"));

let fumenDecoder = null;
try { fumenDecoder = (await import("tetris-fumen")).decoder; } catch { /* check 1 skipped */ }

const key = (cells) => cells.map((c) => c.join(",")).sort().join("|");
function baseOf(e) {
  const covered = new Set();
  e.book.forEach((p) => p.c.forEach((c) => covered.add(c.join(","))));
  e.then.forEach((t) => t.c.forEach((c) => covered.add(c.join(","))));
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
  const base = baseOf(e), book = e.book, H = e.rows.length;
  // check 2
  const seen = new Map();
  const put = (cells, tag) => { for (const [x, y] of cells) { const k = x + "," + y; if (seen.has(k)) fail(`overlap at ${k} (${seen.get(k)} vs ${tag})`); seen.set(k, tag); } };
  put(base, "base"); book.forEach((p, i) => put(p.c, "book" + i)); e.then.forEach((t, i) => put(t.c, "then" + i));
  const rows2 = Array(H).fill(0), empty2 = Array(H).fill(0);
  base.forEach(([x, y]) => rows2[y] |= 1 << x); book.forEach((p) => p.c.forEach(([x, y]) => rows2[y] |= 1 << x));
  e.then.forEach((t) => t.c.forEach(([x, y]) => empty2[y] |= 1 << x));
  if (JSON.stringify(rows2) !== JSON.stringify(e.rows)) fail("rows != recomputed bitmask");
  if (JSON.stringify(empty2) !== JSON.stringify(e.empty)) fail("empty != recomputed bitmask");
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
  if (book.length > 1 && book.length <= 6) {
    const perms = [];
    const gen = (prefix, rest) => { if (!rest.length) return perms.push(prefix);
      for (let i = 0; i < rest.length; i++) { const idx = rest[i];
        if (book[idx].after.every((a) => prefix.includes(a))) gen([...prefix, idx], rest.filter((r) => r !== idx)); } };
    gen([], book.map((_, i) => i));
    let bad = 0;
    for (const ord of perms) { const pl = []; let good = true;
      for (const i of ord) { const B = boardFrom(base, pl);
        if (!rests(B, book[i].c) || !QUIZ.pathTo(B, book[i].t, book[i].c)) { good = false; break; } pl.push(book[i]); }
      if (!good) bad++; }
    if (bad) fail(`check6: ${bad}/${perms.length} after-consistent orders break support/reachability`);
  }
  // check 5 (+ pathTo diagnostic)
  const Bfull = boardFrom(base, book);
  const spins = QUIZ.tspins(Bfull);
  e.then.forEach((t, i) => {
    const hit = spins.find((s) => key(s.c) === key(t.c));
    if (!hit) { fail(`then[${i}] is not a T-spin on the completed board`); return; }
    const cleared = [...new Set(t.c.map((c) => c[1]))].filter((y) =>
      Array.from({ length: 10 }, (_, x) => Bfull[y][x] || t.c.some(([xx, yy]) => xx === x && yy === y)).every(Boolean)).length;
    if (cleared !== t.lines) fail(`then[${i}] clears ${cleared} lines, declared ${t.lines}`);
    notes.push(`then[${i}] pathTo on completed board: ${QUIZ.pathTo(Bfull, "t", t.c) ? "OK" : "null (fires before the roof closes)"}`);
  });
  // check 1 (fumen cross-check)
  if (e.source && e.source.fumen) {
    if (!fumenDecoder) notes.push("check1 skipped (tetris-fumen not installed)");
    else {
      const pages = fumenDecoder.decode(e.source.fumen);
      const page = pages[(e.source.pages ? e.source.pages[0] : 1) - 1];
      const rowsF = page.field.str({ reduced: true, separator: "\n", garbage: true }).split("\n")
        .filter((r) => r.includes("X") || /[IJLOSZT]/.test(r));
      const Hf = rowsF.length;
      const mine = Array.from({ length: Hf }, () => Array(10).fill("_"));
      base.forEach(([x, y]) => mine[Hf - 1 - y][x] = "X");
      book.forEach((p) => p.c.forEach(([x, y]) => mine[Hf - 1 - y][x] = p.t.toUpperCase()));
      e.then.forEach((t) => t.c.forEach(([x, y]) => mine[Hf - 1 - y][x] = "T"));
      if (mine.map((r) => r.join("")).join("\n") !== rowsF.join("\n")) fail("check1: does not match the fumen page cell-for-cell");
      else notes.push("check1: fumen match");
    }
  }
  return { label, ok, notes };
}
function mirrorEntry(e) {
  const PM = { l: "j", j: "l", s: "z", z: "s" };
  const mx = ([x, y]) => [9 - x, y];
  const m = JSON.parse(JSON.stringify(e));
  if (m.source) delete m.source.fumen; // check 1 compares against the authored orientation only
  m.book = e.book.map((p) => ({ ...p, t: PM[p.t] || p.t, c: p.c.map(mx) }));
  m.then = e.then.map((t) => ({ ...t, c: t.c.map(mx), rot: t.rot === 1 ? 3 : t.rot === 3 ? 1 : t.rot }));
  const rev = (bits) => { let r = 0; for (let x = 0; x < 10; x++) if (bits >> x & 1) r |= 1 << (9 - x); return r; };
  m.rows = e.rows.map(rev); m.empty = e.empty.map(rev);
  return m;
}

let allOk = true, passed = 0;
for (const e of entries) {
  const r1 = checkEntry(e, e.name), r2 = checkEntry(mirrorEntry(e), e.name + " [mirror]");
  const okE = r1.ok && r2.ok;
  if (okE) passed++; else allOk = false;
  console.log(`${okE ? "PASS" : "FAIL"}  ${e.name}`);
  for (const n of [...r1.notes, ...r2.notes.map((n) => "[mirror] " + n)]) console.log("    " + n);
}
console.log(`\n${passed}/${entries.length} entries pass (incl. mirror checks)`);
process.exit(allOk ? 0 : 1);
