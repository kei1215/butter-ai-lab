// template-fumen.mjs — per-template generated fumens for wiki-templates.json.
//
// Owner/Claude Code instruction (2026-12-11): every template entry carries a
// `fumen` (and `mirrorFumen` for the mirrored form) rebuilt from the CHECKED
// book coordinates — never cut from the source site's fumen, which may pack
// several shapes into one fumen or be truncated. `source.fumen` stays as the
// provenance record, untouched.
//
// Conventions:
//   - 1 template = 1 fumen, one page per placed piece, in book order; the
//     `then` (firing) pieces are the final page(s).
//   - Each page's field is the cumulative board BEFORE that page's piece, and
//     the piece itself is the page operation, so field + operation is the
//     cumulative board up to and including that page. The field is written
//     explicitly on every page: many completed shapes contain full rows, and
//     relying on lock+line-clear inheritance would destroy the schematic
//     board (986 entries have full rows after the book).
//   - Pre-existing cells (rows cells covered by neither book nor then — the
//     gray base of base:"gray" entries, and the pre-existing stack of the few
//     hand-authored mid forms) are drawn gray from page 1, except entries
//     carrying a typed startFrom (see below), whose base is drawn typed.
//   - Fumen has no hold slot: the entry's `hold` is recorded as a page comment
//     "hold: L" on page 1 (the hold happens before the first placement).
//     Comments are explicitly cleared on the next page (fumen comments
//     otherwise persist across pages).
//   - A `then` page carries a comment "then: TSD" (the stored spin label,
//     upper-cased) or "then: clear N" for a non-spin firing piece.
//   - flags: lock + colorize on every page, so placed pieces keep their
//     colors instead of graying out (sequential graying is a source-diagram
//     convention, not wanted here).
//   - The mirrored form mirrors piece types (j<->l, s<->z) and cells
//     (x -> 9-x), base and hold included, then follows the same procedure.
//
// Derivations (owner addition, 2026-12-11): an entry whose `derivedFrom`
// states a derivation parent present in the same file gets the parent's page
// sequence first, then its own pieces, so viewing the fumen shows the
// derivation from the original. Applied recursively (chain from the root);
// a cycle (mutual/same-name derivations) stops the chain before repeating an
// entry. The first page of each derived segment is commented
// "derived from <parent name>".
//   Parent selection: `derivedFrom` also records similarity relations
//   （類似/同形/同型）, which are not parents. The parent is the first
//   derivedFrom entry with a derivation-type relation （派生/亜種/組み換え/
//   別形/派生・補完/逆バージョン/*ホールド版） whose name resolves to exactly
//   one OTHER entry in the file (matched against name/en/names[].name; a
//   same-name sibling shape counts). If derivation-type relations exist but
//   none resolve, the entry is generated standalone and reported as
//   parent-not-in-file. Entries with only similarity relations are standalone
//   (no parent claimed).
//
// verifyGenerated() is check 9 of bench/check-templates.mjs: decode the
// generated fumen and require every page's field, operation cells and piece
// type to reproduce the expected cumulative board cell-for-cell — parent
// prefix pages against the parent's book, the entry's own pages against its
// own book.
//
// Derived-template parent/startFrom (Claude Code request, 2026-12-11,
// reports/2026-12-11-derived-templates-claude.md): an entry whose derivation
// starting board is established by its source fumen carries
//   startFrom: {kind: "completed"|"afterFire", rows: [string, ...]}
// where rows is the typed starting board, top row first, piece-type letters
// (iotszjl) and "." for empty — never gray. "completed" = the parent shape
// as built (book placed, not yet fired); "afterFire" = after the parent's
// `then` piece fires and full rows clear. The startFrom cells are exactly
// the entry's pre-existing (base) cells, with types. When the parent
// template itself is in the file, the entry also carries
//   parent: {name, fumen}
// naming the single parent entry (identified uniquely by its generated
// fumen); check 10 of bench/check-templates.mjs verifies that the parent's
// completed/afterFire board equals startFrom cell-for-cell (mirror too) and
// that the derived book passes checks 1-8 on top of startFrom. Entries
// whose starting board the source fumen does not establish typed (residue
// already gray when the fumen starts) carry neither field; they are listed
// in the collection report, never guessed. When startFrom is present, the
// generated fumen draws the base typed instead of gray.
import { boardFromStrLines, clearFullRows, mirrorBoard, mirrorType } from "./fumen-lib.mjs";

const ROTATIONS = ["spawn", "right", "reverse", "left"];
const DERIVATION_RELATIONS = new Set(["派生", "亜種", "組み換え", "別形", "派生/補完", "逆バージョン", "Lホールド版", "Oホールド版"]);
const key = (cells) => cells.map((c) => c.join(",")).sort().join("|");

// Pre-existing cells: rows cells covered by neither book nor then.
export function baseCellsOf(e) {
  const covered = new Set();
  e.book.forEach((p) => p.c.forEach((c) => covered.add(c.join(","))));
  (e.then || []).forEach((t) => t.c.forEach((c) => covered.add(c.join(","))));
  const base = [];
  e.rows.forEach((bits, y) => {
    for (let x = 0; x < 10; x++) if ((bits >> x & 1) && !covered.has(x + "," + y)) base.push([x, y]);
  });
  return base;
}

// ---------- parent / startFrom boards ----------
// Typed starting board of an entry carrying startFrom, as a Map "x,y" -> type.
// Returns null when the entry has no startFrom; throws on a malformed one.
export function startFromBoard(e) {
  if (!e.startFrom) return null;
  const { kind, rows } = e.startFrom;
  if (kind !== "completed" && kind !== "afterFire") throw new Error(`startFrom.kind ${JSON.stringify(kind)} is not completed/afterFire`);
  if (!Array.isArray(rows) || !rows.length || rows.some((r) => typeof r !== "string" || r.length !== 10)) {
    throw new Error("startFrom.rows must be an array of 10-character strings, top row first");
  }
  const board = new Map();
  rows.forEach((row, i) => {
    const y = rows.length - 1 - i;
    for (let x = 0; x < 10; x++) {
      const ch = row[x];
      if (ch === ".") continue;
      if (!"iotszjl".includes(ch)) throw new Error(`startFrom cell ${x},${y} is ${JSON.stringify(ch)}, not a piece type (gray/unknown is not allowed)`);
      board.set(x + "," + y, ch);
    }
  });
  return board;
}
// Board -> startFrom rows (top row first, "." empty). Height = highest cell + 1.
export function boardRows(board) {
  let maxY = -1;
  for (const k of board.keys()) maxY = Math.max(maxY, Number(k.split(",")[1]));
  const rows = [];
  for (let y = maxY; y >= 0; y--) {
    let row = "";
    for (let x = 0; x < 10; x++) row += board.get(x + "," + y) || ".";
    rows.push(row);
  }
  return rows;
}
// An entry's completed board: pre-existing cells (typed startFrom when
// present, gray "x" otherwise) + book. With `then`, plus the firing pieces.
export function completedBoardOf(e, withThen = false) {
  const board = startFromBoard(e) || new Map(baseCellsOf(e).map(([x, y]) => [x + "," + y, "x"]));
  for (const p of e.book) for (const [x, y] of p.c) board.set(x + "," + y, p.t);
  if (withThen) for (const p of e.then || []) for (const [x, y] of p.c) board.set(x + "," + y, p.t);
  return board;
}
// Board after the entry fires its `then` piece(s) and full rows clear.
export function afterFireBoardOf(e) {
  return clearFullRows(completedBoardOf(e, true)).board;
}
export function parentBoardOf(parent, kind, mirror = false) {
  const board = kind === "afterFire" ? afterFireBoardOf(parent) : completedBoardOf(parent, false);
  return mirror ? mirrorBoard(board) : board;
}

// The entry reduced to what a fumen needs, in the requested orientation.
// base is [[x, y, type], ...]: typed from startFrom when present, gray "x"
// otherwise.
export function oriented(e, mirror = false) {
  const mx = ([x, y]) => (mirror ? [9 - x, y] : [x, y]);
  const mt = (t) => (mirror ? mirrorType(t) : t);
  const pieces = [
    ...e.book.map((p) => ({ t: mt(p.t), c: p.c.map(mx), kind: "book" })),
    ...(e.then || []).map((t) => ({
      t: mt(t.t), c: t.c.map(mx), kind: "then", spin: t.spin, lines: t.lines,
      rot: mirror && t.rot !== undefined ? (t.rot === 1 ? 3 : t.rot === 3 ? 1 : t.rot) : t.rot,
    })),
  ];
  const typed = startFromBoard(e);
  const base = typed
    ? [...typed].map(([k, t]) => { const [x, y] = k.split(",").map(Number); const [mx2, my] = mx([x, y]); return [mx2, my, mt(t)]; })
    : baseCellsOf(e).map(([x, y]) => { const [mx2, my] = mx([x, y]); return [mx2, my, "x"]; });
  return { base, pieces, hold: e.hold ? mt(e.hold) : null };
}

// ---------- derivation parents ----------
// Returns per-entry {parent: index|null, parentName: string|null,
// status: "none"|"similarity-only"|"parent"|"parent-not-in-file"}.
export function derivationParents(entries) {
  const byName = new Map();
  entries.forEach((e, i) => {
    const names = new Set([e.name, e.en, ...(e.names || []).map((n) => n.name)].filter(Boolean));
    for (const n of names) { if (!byName.has(n)) byName.set(n, []); byName.get(n).push(i); }
  });
  const resolve = (i, name) => {
    const hits = (byName.get(name) || []).filter((h) => h !== i);
    return hits.length === 1 ? hits[0] : null;
  };
  return entries.map((e, i) => {
    const rels = (e.derivedFrom || []).filter((d) => d && d.name);
    if (!rels.length) return { parent: null, parentName: null, status: "none" };
    const derivs = rels.filter((d) => DERIVATION_RELATIONS.has(d.relation));
    if (!derivs.length) return { parent: null, parentName: null, status: "similarity-only" };
    for (const d of derivs) {
      const p = resolve(i, d.name);
      if (p !== null) return { parent: p, parentName: d.name, status: "parent" };
    }
    return { parent: null, parentName: derivs[0].name, status: "parent-not-in-file" };
  });
}

const parentsCache = new WeakMap();
function parentsOf(entries) {
  if (!parentsCache.has(entries)) parentsCache.set(entries, derivationParents(entries));
  return parentsCache.get(entries);
}

// Chain of entry indices from the root ancestor down to `idx` (inclusive).
// Stops before repeating an entry (mutual/same-name derivation cycles);
// `cycle` reports whether truncation happened.
export function derivationChain(entries, idx) {
  const parents = parentsOf(entries);
  const chain = [idx];
  const seen = new Set([idx]);
  let cycle = false;
  while (parents[chain[0]].parent !== null) {
    const p = parents[chain[0]].parent;
    if (seen.has(p)) { cycle = true; break; }
    seen.add(p);
    chain.unshift(p);
  }
  return { chain, cycle };
}

// ---------- operations ----------
// normalized-shape -> [{rotation, minX, minY}] for operation derivation.
// Template positions come from tetris-fumen's own Mino at operation (0,0);
// a target placement with the same normalized shape takes
// operation x = targetMinX - templateMinX (likewise y).
let shapeMap = null;
function operationFor(piece, Mino) {
  if (!shapeMap) {
    shapeMap = new Map();
    for (const t of ["I", "O", "T", "S", "Z", "J", "L"]) {
      for (const rotation of ROTATIONS) {
        const cells = Mino.from({ type: t, rotation, x: 0, y: 0 }).positions().map((p) => [p.x, p.y]);
        const minX = Math.min(...cells.map((c) => c[0])), minY = Math.min(...cells.map((c) => c[1]));
        const norm = key(cells.map(([x, y]) => [x - minX, y - minY]));
        const k = t.toLowerCase() + "|" + norm;
        if (!shapeMap.has(k)) shapeMap.set(k, []);
        shapeMap.get(k).push({ rotation, minX, minY });
      }
    }
  }
  const minX = Math.min(...piece.c.map((c) => c[0])), minY = Math.min(...piece.c.map((c) => c[1]));
  const norm = key(piece.c.map(([x, y]) => [x - minX, y - minY]));
  const cands = shapeMap.get(piece.t + "|" + norm);
  if (!cands || !cands.length) return null;
  // prefer the rotation the entry itself declares (then pieces carry `rot`)
  const want = piece.rot !== undefined ? ROTATIONS[piece.rot] : null;
  const pick = cands.find((c) => c.rotation === want) || cands[0];
  return { type: piece.t.toUpperCase(), rotation: pick.rotation, x: minX - pick.minX, y: minY - pick.minY };
}

// Expected comment of one page within its segment (before clearing logic).
function segmentComment(o, piece, pieceIndex, derivedFromName) {
  const parts = [];
  if (pieceIndex === 0 && derivedFromName) parts.push("derived from " + derivedFromName);
  if (pieceIndex === 0 && o.hold) parts.push("hold: " + o.hold.toUpperCase());
  if (piece && piece.kind === "then") {
    parts.push(piece.spin ? "then: " + piece.spin.toUpperCase() : "then: clear " + piece.lines);
  }
  return parts.length ? parts.join(" / ") : null;
}

// Flattened page plan: [{entryIndex, oriented, piece|null, comment}] across
// the derivation chain. A segment with no pieces contributes one field-only
// page. Comments include explicit "" clears where a previous comment would
// otherwise persist.
function pagePlan(entries, idx, mirror) {
  const { chain } = derivationChain(entries, idx);
  const plan = [];
  chain.forEach((entryIndex, seg) => {
    const o = oriented(entries[entryIndex], mirror);
    const derivedFromName = seg > 0 ? entries[chain[seg - 1]].name : null;
    if (!o.pieces.length) {
      plan.push({ entryIndex, o, piece: null, comment: segmentComment(o, null, 0, derivedFromName) });
    } else {
      o.pieces.forEach((piece, i) => {
        plan.push({ entryIndex, o, piece, comment: segmentComment(o, piece, i, derivedFromName) });
      });
    }
  });
  let prev = null;
  for (const pg of plan) {
    if (pg.comment === null && prev) pg.comment = ""; // clear persisted comment
    if (pg.comment !== null) prev = pg.comment;
  }
  return plan;
}

// Build the EncodePage list. Throws (with the piece identified) when a piece's
// cells match no SRS rotation — checked data should never do this, and the
// caller must list such entries instead of approximating.
export function buildPages(entries, idx, fumenMod, mirror = false) {
  const plan = pagePlan(entries, idx, mirror);
  let board = null, boardEntry = null;
  return plan.map((pg) => {
    if (pg.entryIndex !== boardEntry) {
      board = new Map(pg.o.base.map(([x, y, t]) => [x + "," + y, t]));
      boardEntry = pg.entryIndex;
    }
    const field = fumenMod.Field.create();
    for (const [k, v] of board) { const [x, y] = k.split(",").map(Number); field.set(x, y, v.toUpperCase()); }
    const page = { field, flags: { lock: true, colorize: true } };
    if (pg.comment !== null) page.comment = pg.comment;
    if (pg.piece) {
      const operation = operationFor(pg.piece, fumenMod.Mino);
      if (!operation) throw new Error(`entry ${entries[pg.entryIndex].name}: piece (${pg.piece.t}) cells ${key(pg.piece.c)} match no SRS rotation`);
      page.operation = operation;
      for (const [x, y] of pg.piece.c) board.set(x + "," + y, pg.piece.t);
    }
    return page;
  });
}

export function generateFumen(entries, idx, fumenMod, mirror = false) {
  return fumenMod.encoder.encode(buildPages(entries, idx, fumenMod, mirror));
}

// Check 9: round-trip. Decode `code` and require, for every page, that the
// field equals the cumulative board before the piece, the operation is
// exactly the piece (type + cells), field + operation equals the cumulative
// board including it, and the comment matches the convention. Parent-prefix
// pages are verified against the parent's book, own pages against this
// entry's book.
export function verifyGenerated(entries, idx, code, fumenMod, mirror = false) {
  const fails = [];
  if (typeof code !== "string" || !code) return ["generated fumen missing"];
  let pages;
  try { pages = fumenMod.decoder.decode(code.replace(/\?/g, "")); }
  catch (err) { return ["generated fumen does not decode: " + String(err).slice(0, 80)]; }
  const plan = pagePlan(entries, idx, mirror);
  if (pages.length !== plan.length) fails.push(`page count ${pages.length} != ${plan.length}`);
  let board = null, boardEntry = null;
  const eq = (a, b, what) => {
    if (a.size !== b.size) { fails.push(`${what}: ${a.size} cells != expected ${b.size}`); return; }
    for (const [k, v] of b) if (a.get(k) !== v) { fails.push(`${what}: cell ${k} is ${a.get(k)}, expected ${v}`); return; }
  };
  pages.forEach((pg, i) => {
    const want = plan[i];
    if (!want) return;
    if (want.entryIndex !== boardEntry) {
      board = new Map(want.o.base.map(([x, y, t]) => [x + "," + y, t]));
      boardEntry = want.entryIndex;
    }
    let field;
    try { field = boardFromStrLines(pg.field.str({ reduced: false }).split("\n")); }
    catch (err) { fails.push(`page ${i + 1}: field unreadable (${String(err).slice(0, 60)})`); return; }
    eq(field, board, `page ${i + 1} field`);
    if (want.piece) {
      if (!pg.operation) { fails.push(`page ${i + 1}: no operation`); }
      else {
        if (pg.operation.type.toLowerCase() !== want.piece.t) fails.push(`page ${i + 1}: operation type ${pg.operation.type} != ${want.piece.t}`);
        const cells = fumenMod.Mino.from(pg.operation).positions().map((p) => [p.x, p.y]);
        if (key(cells) !== key(want.piece.c)) fails.push(`page ${i + 1}: operation cells ${key(cells)} != piece cells ${key(want.piece.c)}`);
      }
      for (const [x, y] of want.piece.c) board.set(x + "," + y, want.piece.t);
    } else if (pg.operation) {
      fails.push(`page ${i + 1}: unexpected operation`);
    }
    const wantComment = want.comment === null ? "" : want.comment;
    if ((pg.comment || "") !== wantComment) fails.push(`page ${i + 1}: comment ${JSON.stringify(pg.comment)} != ${JSON.stringify(wantComment)}`);
  });
  return fails;
}
