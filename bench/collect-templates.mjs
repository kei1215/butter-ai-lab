// collect-templates.mjs — build tools/butter/wiki-templates.json from the raw material
// cached by the phase-1 fetchers (~/workspace/template-collect-work/cache, override with
// TPL_WORK). Also reads the reference data in templates-data/ (cross-checks only).
//
// Pipeline per candidate:
//   fumen (all pages decoded) -> stages (single-piece transitions only; anything else
//   is needsCheck, never guessed) -> spec-format entries -> checks 1-8 (fumen-lib) ->
//   adopted. Static boards (single-page fumens, shiwehi text boards) go through the
//   unique-partition path: a board is adopted only when its pieces partition in
//   exactly one way and a support/reachability-valid placement order exists.
// Candidates are deduped by fumen string / board rows globally (the same fumen is
// linked from many pages); every distinct (name, page) pair is kept and becomes a
// name on the adopted entry. Adopted entries are then deduped BY SHAPE: one entry
// per shape, all names kept in `names`. Same name on different shapes stays as
// separate entries (collision reported in the stats).
//
// Modes: SLICE=a-b processes a slice of the candidate list and writes
// $TPL_WORK/state/phase2-part-a-b.json (long background runs lose their writes in
// this environment, so slices are kept short enough to finish in the foreground).
// MERGE_ONLY=1 combines the part files, dedupes, cross-checks and writes the outputs:
// tools/butter/wiki-templates.json (adopted only) and $TPL_WORK/state/phase2-results.json.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { decoder, Mino } from 'tetris-fumen';
import * as lib from './fumen-lib.mjs';
import { createArchiver, archiveRecord, normalizeFumen } from './fumen-archive.mjs';

const WORK = process.env.TPL_WORK || (process.env.HOME + '/workspace/template-collect-work');
const REPO = new URL('..', import.meta.url).pathname;

// ---------- load cache ----------
const man = new Map();
for (const line of readFileSync(WORK + '/cache/manifest.jsonl', 'utf8').split('\n')) {
  if (!line.trim()) continue; const r = JSON.parse(line);
  if (r.status !== 'error' && r.file) man.set(r.url, r);
}
const bodyOf = (url) => { const r = man.get(url); if (!r) return null; try { return readFileSync(WORK + '/cache/' + r.file, 'utf8'); } catch { return null; } };

// ---------- candidate extraction (cached to state/candidates.json) ----------
const CAND_CACHE = WORK + '/state/candidates.json';
let candidates = null;
if (process.env.BUILD_CANDIDATES === '1' || !existsSync(CAND_CACHE)) {
const FUMEN_RE = /[vmdD]1(?:15|05|10)@[A-Za-z0-9+/=]+(?:\?[A-Za-z0-9+/=]+)*/g;
const fumenCands = new Map(); // clean fumen -> {names: [{name, page}], fumen}
const boardCands = new Map(); // rows key -> {names: [{name, page}], rows}
function addFumen(name, page, fumen) {
  const clean = fumen.replace(/\?/g, '');
  if (clean.length > 3000) return; // not a template fumen (bulk data / regex noise)
  let c = fumenCands.get(clean);
  if (!c) { c = { kind: 'fumen', fumen: clean, names: [] }; fumenCands.set(clean, c); }
  if (c.names.length < 24 && !c.names.some((n) => n.name === name && n.page === page)) c.names.push({ name: name || page, page });
}
function addBoard(name, page, rows) {
  const k = rows.join('/');
  let c = boardCands.get(k);
  if (!c) { c = { kind: 'board', rows, names: [] }; boardCands.set(k, c); }
  if (c.names.length < 24 && !c.names.some((n) => n.name === name && n.page === page)) c.names.push({ name: name || page, page });
}
function titleOf(html, fallback) {
  const m = html.match(/<title>([^<]+)/);
  return (m ? m[1].replace(/\s+/g, ' ').trim() : fallback).slice(0, 80);
}
const SRC_RE = /harddrop|johnbeak|wicurio|tetrisbabel|tetristemplate|shiwehi|wayback|knewjade|tetrisch|fourlol/;
let pageCount = 0;
for (const [url, rec] of man) {
  if (++pageCount % 250 === 0) console.error('  extract pages:', pageCount, '/', man.size);
  if (!SRC_RE.test(rec.source || '')) continue;
  if (url.includes('page-data')) continue; // four.lol handled below
  if (/\.(js|css|png|jpe?g|gif|svg|ico|woff2?|webp|mp4)(\?|$)/i.test(url)) continue;
  const body = bodyOf(url); if (!body || body.length > 3_000_000) continue;
  const title = titleOf(body, url);
  let n = 0;
  for (const m of body.matchAll(FUMEN_RE)) { addFumen(title, url, m[0]); if (++n >= 300) break; }
}
// four.lol page-data (MDX Fumen components, per-heading)
for (const [url] of man) {
  if (!url.includes('four.lol/page-data/')) continue;
  const body = bodyOf(url); if (!body) continue;
  const pagePath = url.replace('https://four.lol/page-data/', '').replace(/\/page-data\.json$/, '').replace('page-data.json', '');
  const pageUrl = 'https://four.lol/' + pagePath;
  const re = /mdx\(\\"h([23])\\", \{\\n\s*\\"id\\": \\"([^\\]+)\\"\\n\s*\}, \\"((?:[^\\]|\\[^"])*)\\"|mdx\(Fumen, \{\\n\s*data: \\"([vmd]115@[A-Za-z0-9+/?]+)\\"/g;
  let m, sec = pagePath;
  const tt = body.match(/"title":"([^"]+)"/g);
  const title = tt && tt[1] ? tt[1].slice(9, -1) : pagePath;
  while ((m = re.exec(body))) {
    if (m[1]) { sec = (m[3] || m[2]).replace(/\\"/g, '').trim() || m[2]; continue; }
    addFumen(`${title} — ${sec}`, pageUrl, m[4]);
  }
}
// could-well-canon (provided in templates-data/, no fetch needed)
try {
  const cwc = JSON.parse(readFileSync(REPO + 'templates-data/could-well-canon.json', 'utf8'));
  (cwc.fumen || []).forEach((f) => addFumen(cwc.title || 'Could_WELL_Canon', cwc.page, f));
} catch { /* not present */ }
// shiwehi text boards (div.ttt / tetTableText), same conversion rules as text.cjs
const SHI_MAP = { i: 'I', o: 'O', j: 'J', l: 'L', s: 'S', z: 'Z', t: 'T', h: 'I', n: 'O', k: 'J', m: 'L', r: 'S', y: 'Z', u: 'T', c: '#', C: '#' };
const shiConv = (ch) => SHI_MAP[ch] || (/[HNKMRYU]/.test(ch) ? SHI_MAP[ch.toLowerCase()] : (/[IOJLSZT]/.test(ch) ? ch : '.'));
for (const [url] of man) {
  if (!url.includes('shiwehi.com')) continue;
  const body = bodyOf(url); if (!body) continue;
  const title = titleOf(body, url);
  let head = '';
  for (const m of body.matchAll(/<h([234])[^>]*>([\s\S]*?)<\/h\1>|<div class="?(?:ttt|tetTableText)\b[^>]*>([\s\S]*?)<\/div>/g)) {
    if (m[2] !== undefined) { head = m[2].replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim(); continue; }
    const lines = m[3].trim().split(/\s+/).filter(Boolean);
    if (!lines.length || lines.some((l) => l.length !== 10)) continue;
    const rows = lines.map((l) => [...l].map(shiConv).join(''));
    while (rows.length && /^\.+$/.test(rows[0])) rows.shift();
    if (rows.length < 2) continue;
    addBoard(head ? `${title} — ${head}` : title, url, rows);
  }
}
candidates = [...fumenCands.values(), ...boardCands.values()];
writeFileSync(CAND_CACHE, JSON.stringify(candidates));
console.log('candidates built and cached:', candidates.length, '(fumen:', fumenCands.size, ', boards:', boardCands.size, ')');
} else {
  candidates = JSON.parse(readFileSync(CAND_CACHE, 'utf8'));
  console.log('candidates loaded from cache:', candidates.length);
}

// ---------- static board partition (unique only) ----------
const SHAPES = {};
for (const t of lib.TYPES) SHAPES[t] = lib.rotationsOf(t);
function partitions(board, cap = 2, ctl = {}) {
  const cells = [...board.keys()];
  const results = [];
  const used = new Set();
  ctl.nodes = 0; ctl.exhausted = false;
  function bt(pieces) {
    if (++ctl.nodes > 60000) { ctl.exhausted = true; return; }
    if (results.length >= cap) return;
    if (used.size === cells.length) { results.push([...pieces]); return; }
    const k0 = cells.find((k) => !used.has(k));
    const [x0, y0] = k0.split(',').map(Number);
    const t = board.get(k0);
    for (const shape of SHAPES[t]) {
      for (const [sx, sy] of shape) {
        const placed = shape.map(([dx, dy]) => [x0 + dx - sx, y0 + dy - sy]);
        if (placed.every(([x, y]) => board.get(x + ',' + y) === t && !used.has(x + ',' + y))) {
          placed.forEach(([x, y]) => used.add(x + ',' + y));
          pieces.push({ t, c: placed });
          bt(pieces);
          pieces.pop();
          placed.forEach(([x, y]) => used.delete(x + ',' + y));
          if (results.length >= cap) return;
        }
      }
    }
  }
  bt([]);
  return results;
}
function findOrder(pieces, startBoard) {
  const n = pieces.length, used = new Array(n).fill(false), order = [];
  let budget = 1500; // give up on pathological boards rather than stall the run (each node runs pathTo checks)
  function dfs(board) {
    if (--budget < 0) return false;
    if (order.length === n) return true;
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      const p = pieces[i];
      if (!lib.restsOn(board, p.c)) continue;
      if (lib.reachable(board, p.t, p.c) === false) continue;
      used[i] = true; order.push(i);
      const nb = new Map(board); for (const [x, y] of p.c) nb.set(x + ',' + y, p.t);
      if (dfs(nb)) return true;
      used[i] = false; order.pop();
    }
    return false;
  }
  return dfs(new Map(startBoard)) ? order : null;
}
// Gray-base fix-up (owner rule): gray cells are a free-fill foundation, kept
// as pre-existing base — recorded in `rows` (cells covered by neither book nor
// then) and flagged with base: "gray" so the class stays visible in the data.
function applyBase(entry, base) {
  if (!base || !base.size) return entry;
  entry.base = 'gray';
  const rows = [...(entry.rows || [])];
  for (const [k] of base) {
    const y = Number(k.split(',')[1]);
    while (rows.length <= y) rows.push(0);
    rows[y] |= 1 << Number(k.split(',')[0]);
  }
  entry.rows = rows;
  // `empty` must stay the same length as `rows` (the checker recomputes it at
  // rows length); a base taller than the book would otherwise truncate it.
  const empty = [...(entry.empty || [])];
  while (empty.length < rows.length) empty.push(0);
  entry.empty = empty;
  return entry;
}
function entryFromBoard(board, meta) {
  // gray cells = free-fill base (owner rule); only the colored cells are book
  const { base, colored } = lib.splitBase(board);
  if (base.size) {
    const gaps = lib.grayGaps(board);
    if (gaps.length) return { error: `gray base has enclosed gaps (${gaps.length})` };
  }
  if (colored.size > 120) return { error: `board too large (${colored.size} cells) for partition analysis` };
  const ctl = {};
  const parts = partitions(colored, 2, ctl);
  if (ctl.exhausted) return { error: 'partition search space too large to prove uniqueness' };
  if (!parts.length) return { error: 'board does not partition into tetrominoes' };
  if (parts.length > 1) return { error: 'piece partition is ambiguous (more than one valid partition)' };
  const pieces = parts[0];
  if (pieces.length < 2) return { error: 'fewer than 2 pieces' };
  const order = findOrder(pieces, base);
  if (!order) return { error: 'no placement order passes support + reachability' };
  const stage = { startBoard: base, placements: order.map((i) => pieces[i]), clearPiece: null, startPage: 0, endPage: 0 };
  const out = lib.entryFromStage(stage, meta);
  if (out.entry) applyBase(out.entry, base);
  return out;
}

// ---------- conversion ----------
// Parsed-fumen archive (owner rule): every fumen we decode is also saved in
// fully parsed form to $TPL_WORK/fumen-archive.jsonl, with the canonical
// v115-normalized string (original mode letter kept as `origMode` metadata).
const archiver = createArchiver(WORK + '/fumen-archive.jsonl');
let archivedNew = 0;
const hostOf = (u) => { try { return new URL(u).hostname; } catch { return null; } };
const SLICE = process.env.SLICE || null;
const MERGE_ONLY = process.env.MERGE_ONLY === '1';
let candList = candidates;
if (SLICE) { const [a, b] = SLICE.split('-').map(Number); candList = candidates.slice(a, b); console.log('slice:', a, '-', b, '->', candList.length); }
if (MERGE_ONLY) candList = [];
const adopted = [], needsCheck = [];
const holdOf = (name) => { const m = (name || '').match(/[(（]([ijoszl])\s*(?:ホールド|-hold)/i); return m ? m[1].toLowerCase() : null; };
let fumenDecodeFail = 0, fumenUnsupported = 0;
let candIdx = 0;
const t0 = Date.now();
for (const cand of candList) {
  if (++candIdx % 25 === 0) console.error(`  ... ${candIdx}/${candList.length} (${Math.round((Date.now() - t0) / 1000)}s)`);
  const first = cand.names[0] || { name: cand.page || 'unknown', page: cand.page || '' };
  try {
    const meta = { name: first.name, source: null, hold: holdOf(first.name) };
    const emit = (entry) => {
      for (const nm of cand.names) {
        const e2 = nm === first ? entry : { ...entry, name: nm.name, source: { ...entry.source, page: nm.page } };
        if (nm !== first) e2.source = { ...entry.source, page: nm.page };
        adopted.push(e2);
      }
    };
    if (cand.kind === 'board') {
      const board = lib.boardFromRows(cand.rows);
      meta.source = { page: first.page, board: cand.rows.join('/') };
      const { entry, error } = entryFromBoard(board, meta);
      if (error) { needsCheck.push({ name: first.name, page: first.page, reason: 'static board: ' + error }); continue; }
      const fails = lib.checkEntryWithMirror(entry, { startBoard: new Map(), expectedBoard: board });
      if (fails.length) needsCheck.push({ name: first.name, page: first.page, reason: 'check failed: ' + fails[0] });
      else emit(entry);
      continue;
    }
    const canonN = normalizeFumen(cand.fumen);
    const canon = canonN ? canonN.fumen : cand.fumen;
    let pages;
    try { pages = decoder.decode(canon); }
    catch (e) {
      if (/Unsupported/.test(String(e))) { fumenUnsupported++; needsCheck.push({ name: first.name, page: first.page, reason: 'fumen version not supported by tetris-fumen (' + canon.slice(0, 5) + '...)', fumen: canon.slice(0, 60) }); }
      else { fumenDecodeFail++; needsCheck.push({ name: first.name, page: first.page, reason: 'fumen decode failed: ' + String(e).slice(0, 60), fumen: canon.slice(0, 60) }); }
      continue;
    }
    if (archiver.add(archiveRecord({ site: hostOf(first.page), page: first.page, name: first.name }, cand.fumen, pages, { hold: meta.hold, origMode: cand.origMode }))) archivedNew++;
    if (pages.length > 80) { needsCheck.push({ name: first.name, page: first.page, reason: `fumen too long (${pages.length} pages)`, fumen: canon.slice(0, 60) }); continue; }
    if (pages.length === 1) {
      const board = lib.boardFromStrLines(pages[0].field.str({ reduced: false }).split('\n'));
      meta.source = { page: first.page, fumen: canon, pages: [1, 1] };
      const { entry, error } = entryFromBoard(board, meta);
      if (error) { needsCheck.push({ name: first.name, page: first.page, reason: 'single-page fumen: ' + error, fumen: canon.slice(0, 60) }); continue; }
      const fails = lib.checkEntryWithMirror(entry, { startBoard: new Map(), expectedBoard: board });
      if (fails.length) needsCheck.push({ name: first.name, page: first.page, reason: 'check failed: ' + fails[0] });
      else emit(entry);
      continue;
    }
    const { stages, needsCheck: stageNc } = lib.fumenStages(pages, Mino);
    for (const nc of stageNc) needsCheck.push({ name: first.name, page: first.page, reason: 'fumen pages ' + nc.pages.join('-') + ': ' + nc.reason, fumen: canon.slice(0, 60) });
    if (!stages.length && !stageNc.length) needsCheck.push({ name: first.name, page: first.page, reason: 'fumen produced no stages', fumen: canon.slice(0, 60) });
    stages.forEach((st, si) => {
      let stage = st;
      if (st.startBoard.size) {
        // gray cells in the stage's starting board = free-fill base (owner
        // rule); gray that sequential graying resolved from earlier pages'
        // operations is already colored again in the resolved start board.
        const { base, colored } = lib.splitBase(st.startBoard);
        if (base.size) {
          const fb = new Map(st.startBoard);
          for (const p of st.placements) for (const [x, y] of p.c) fb.set(x + ',' + y, p.t);
          if (st.clearPiece) for (const [x, y] of st.clearPiece.c) fb.set(x + ',' + y, st.clearPiece.t);
          const gaps = lib.grayGaps(fb);
          if (gaps.length) { needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1}: gray base has enclosed gaps (${gaps.length})`, fumen: canon.slice(0, 60) }); return; }
        }
        if (colored.size > 120) { needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1}: pre-drawn board too large (${colored.size} cells)`, fumen: canon.slice(0, 60) }); return; }
        if (colored.size) {
          const ctl2 = {};
          const parts = partitions(colored, 2, ctl2);
          if (ctl2.exhausted) { needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1}: pre-drawn board partition search space too large`, fumen: canon.slice(0, 60) }); return; }
          if (parts.length !== 1) { needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1}: pre-drawn board partition ${parts.length === 0 ? 'impossible' : 'ambiguous'}`, fumen: canon.slice(0, 60) }); return; }
          const order = findOrder(parts[0], base);
          if (!order) { needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1}: pre-drawn board has no valid placement order`, fumen: canon.slice(0, 60) }); return; }
          stage = { ...st, startBoard: base, placements: [...order.map((i) => parts[0][i]), ...st.placements] };
        } else {
          stage = { ...st, startBoard: base };
        }
      }
      const m2 = { ...meta, source: { page: first.page, fumen: canon, pages: [stage.startPage + 1, stage.endPage + 1] } };
      const { entry, error } = lib.entryFromStage(stage, m2);
      if (error) { needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1}: ` + error, fumen: canon.slice(0, 60) }); return; }
      applyBase(entry, stage.startBoard);
      const fails = lib.checkEntryWithMirror(entry, { startBoard: entry._startBoard, expectedBoard: entry._expected });
      if (fails.length) needsCheck.push({ name: first.name, page: first.page, reason: `stage ${si + 1} check failed: ` + fails[0], fumen: canon.slice(0, 60) });
      else emit(entry);
    });
  } catch (e) {
    needsCheck.push({ name: first.name, page: first.page, reason: 'conversion error: ' + String((e && e.message) || e).slice(0, 80) });
  }
}
console.log('adopted (pre-dedupe):', adopted.length, 'needsCheck:', needsCheck.length, 'archive records total:', archiver.size, '(new this run:', archivedNew + ')');
const stripInternal = (e) => { const { _expected, _startBoard, ...rest } = e; return rest; };
if (SLICE) {
  const [a, b] = SLICE.split('-').map(Number);
  writeFileSync(`${WORK}/state/phase2-part-${a}-${b}.json`, JSON.stringify({ adopted: adopted.map(stripInternal), needsCheck, fumenDecodeFail, fumenUnsupported }, null, 1));
  console.log('part file written for slice', SLICE);
  process.exit(0);
}
if (MERGE_ONLY) {
  for (const f of readdirSync(WORK + '/state').filter((f) => /^phase2-part-\d+-\d+\.json$/.test(f)).sort()) {
    const part = JSON.parse(readFileSync(WORK + '/state/' + f, 'utf8'));
    adopted.push(...part.adopted); needsCheck.push(...part.needsCheck);
    fumenDecodeFail += part.fumenDecodeFail || 0; fumenUnsupported += part.fumenUnsupported || 0;
    console.log('loaded', f, ': adopted', part.adopted.length, 'needsCheck', part.needsCheck.length);
  }
}

// ---------- shape dedupe (names merged, shapes distinct) ----------
const shapeKey = (e) => {
  const cells = [];
  const covered = new Set();
  for (const p of e.book) for (const [x, y] of p.c) { cells.push(x + ',' + y + ':' + p.t); covered.add(x + ',' + y); }
  for (const p of e.then || []) for (const [x, y] of p.c) { cells.push(x + ',' + y + ':' + p.t + '!'); covered.add(x + ',' + y); }
  // base cells (rows bits covered by neither book nor then) are part of the
  // shape identity for gray-base entries: same book on a different base is a
  // different template.
  (e.rows || []).forEach((bits, y) => { for (let x = 0; x < 10; x++) if ((bits >> x & 1) && !covered.has(x + ',' + y)) cells.push(x + ',' + y + ':x'); });
  return cells.sort().join(' ');
};
const byShape = new Map();
for (const e of adopted) {
  const k = shapeKey(e);
  if (!byShape.has(k)) byShape.set(k, []);
  byShape.get(k).push(e);
}
const finalEntries = [];
for (const group of byShape.values()) {
  const [first, ...rest] = group;
  const names = [];
  const seenName = new Set();
  for (const e of group) {
    const nm = { name: e.name, source: e.source };
    const nk = e.name + '|' + (e.source && e.source.page);
    if (!seenName.has(nk)) { seenName.add(nk); names.push(nm); }
  }
  const out = { name: first.name, names, stage: first.stage, source: first.source, mirror: true, book: first.book, then: first.then, rows: first.rows, empty: first.empty };
  if (first.en) out.en = first.en;
  if (first.hold) out.hold = first.hold;
  if (first.base) out.base = first.base;
  finalEntries.push(out);
}
const nameCount = new Map();
for (const e of finalEntries) nameCount.set(e.name, (nameCount.get(e.name) || 0) + 1);
const nameCollisions = [...nameCount.entries()].filter(([, n]) => n > 1).map(([name, n]) => ({ name, shapes: n }));

// ---------- cross-checks ----------
const norm = (s) => s.toLowerCase().replace(/[\s　_・]/g, '').replace(/その(\d+)/g, '$1');
let openerDiffs = [];
try {
  const openerLib = JSON.parse(readFileSync(REPO + 'tools/butter/opener-lib.json', 'utf8'));
  const libByName = new Map(openerLib.map((o) => [norm(o.name), o]));
  for (const e of finalEntries) {
    const o = libByName.get(norm(e.name));
    if (!o) continue;
    const oldCells = new Map();
    for (const p of o.book) for (const [x, y] of p.c) oldCells.set(x + ',' + y, p.t);
    (o.empty || []).forEach((mask, y) => { for (let x = 0; x < 10; x++) if (mask >> x & 1) oldCells.set(x + ',' + y, 't'); });
    const newCells = new Map();
    for (const p of e.book) for (const [x, y] of p.c) newCells.set(x + ',' + y, p.t);
    for (const p of e.then || []) for (const [x, y] of p.c) newCells.set(x + ',' + y, p.t);
    if (!lib.boardsEqual(oldCells, newCells)) openerDiffs.push({ name: e.name, oldCells: oldCells.size, newCells: newCells.size });
  }
} catch { /* opener-lib missing */ }

// merge with entries already on this branch (hand-authored mid-game forms from the
// parallel work): keep them verbatim, append collected shapes that are not present.
let existing = [];
try { existing = JSON.parse(readFileSync(REPO + 'tools/butter/wiki-templates.json', 'utf8')); } catch { /* none yet */ }
const existingKeys = new Set(existing.map((e) => shapeKey(e)));
const merged = [...existing, ...finalEntries.filter((e) => !existingKeys.has(shapeKey(e)))];
writeFileSync(REPO + 'tools/butter/wiki-templates.json', JSON.stringify(merged, null, 1) + '\n');
console.log('merged file entries:', merged.length, '(pre-existing kept:', existing.length + ')');
const stats = {
  candidates: candidates.length,
  adoptedShapes: finalEntries.length,
  adoptedNames: finalEntries.reduce((a, e) => a + e.names.length, 0),
  needsCheckCount: needsCheck.length,
  needsCheckReasons: {},
  nameCollisions,
  openerDiffs,
  fumenUnsupported, fumenDecodeFail,
};
for (const nc of needsCheck) { const r = nc.reason.replace(/^(static board|single-page fumen|stage \d+|fumen pages [\d-]+):? */, '').split(':')[0]; stats.needsCheckReasons[r] = (stats.needsCheckReasons[r] || 0) + 1; }
writeFileSync(WORK + '/state/phase2-results.json', JSON.stringify({ stats, needsCheck }, null, 1));
console.log('final entries (shapes):', finalEntries.length, 'names:', stats.adoptedNames);
console.log('needsCheck reasons:', JSON.stringify(stats.needsCheckReasons));
console.log('opener-lib position diffs:', openerDiffs.length, 'name collisions:', nameCollisions.length);
