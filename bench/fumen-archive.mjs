// fumen-archive.mjs — v115-canonical normalization + the parsed-fumen archive.
//
// Owner rules (2026-12-10):
//  - Everything collected is saved as v115: the canonical stored fumen string is
//    the v115-normalized form (leading mode letter -> 'v', the rest untouched).
//    The original mode letter is kept only as metadata (`origMode`).
//  - For every fumen we decode, ALSO save the fully parsed page sequence to a
//    durable archive (fumen-archive.jsonl in the collection work dir). The
//    archive is the lossless source of truth: per page it stores the field as
//    raw cell numbers (tetris-fumen piece numbers: 0 empty, 1 I, 2 L, 3 O,
//    4 Z, 5 T, 6 J, 7 S, 8 gray; negatives preserved), the same field rendered
//    as rows of piece-color letters, the operation, and the page comment.
//    The `book` entries in wiki-templates.json must be regenerable from it
//    (see the verification in the collection report).
import { decoder, Mino } from 'tetris-fumen';
import { readFileSync, appendFileSync, existsSync } from 'node:fs';
import * as lib from './fumen-lib.mjs';

// A fumen string is "<mode><version>@<data>"; the version defines the encoding,
// the mode letter is only the source editor's display mode (v edit / m view /
// d field / D list). Data after '@' is identical for every mode letter.
const MARKER = /([vmd])(\d{3})@/i;

// Normalize any fumen (bare string or full URL) to its canonical v115 form:
// 'v' + version + '@' + data, data byte-for-byte untouched. Returns
// { fumen, origMode } or null when no fumen marker is present. Never split on
// '?': it is a legal in-data character that tetris-fumen strips itself.
export function normalizeFumen(str) {
  if (typeof str !== 'string') return null;
  const m = str.match(MARKER);
  if (!m) return null;
  return { fumen: 'v' + m[2] + '@' + str.slice(m.index + m[0].length), origMode: m[1] };
}

// Decode any-mode fumen (v115/D115/m115/...) into tetris-fumen Page objects.
// Throws exactly as tetris-fumen does for unsupported versions / bad data.
export function decodeAny(str) {
  const n = normalizeFumen(str);
  if (!n) throw new Error('no fumen marker found');
  return decoder.decode(n.fumen);
}

const NUM2CH = { 0: '_', 1: 'I', 2: 'L', 3: 'O', 4: 'Z', 5: 'T', 6: 'J', 7: 'S', 8: 'X' };
export const chOf = (v) => (v < 0 ? '-' : (NUM2CH[v] ?? '?'));

// One archive page record from a decoded tetris-fumen Page.
// numbers: 230 raw cell values, index = y*10 + x with y = 0 at the bottom
// (tetris-fumen PlayField order). rows: the same field rendered top-first
// (23 rows, y = 22..0) with piece-color letters — identical to Field.str()
// whenever str() does not throw (it throws on negative cells; rows use '-'
// for those, and `numbers` keeps the exact values either way).
export function pageRecord(pg) {
  const numbers = pg._field.toFieldNumberArray();
  const rows = [];
  for (let y = 22; y >= 0; y--) {
    let s = '';
    for (let x = 0; x < 10; x++) s += chOf(numbers[y * 10 + x]);
    rows.push(s);
  }
  const garbage = pg._field.toGarbageNumberArray();
  const op = pg.operation;
  return {
    rows,
    numbers,
    garbage,
    operation: op ? { type: op.type, rotation: op.rotation, x: op.x, y: op.y } : null,
    comment: pg.comment ?? null,
  };
}

// ---------- per-bag segmentation (owner rule: save in per-bag units) ----------
// One saved unit = one 7-piece bag cycle. The fumen's placed-piece sequence is
// segmented per stage (the pipeline's stage split at line clears), and within a
// stage each placement's bag number comes from the SAME witness search the
// entry checker uses (fumen-lib assignBags: 7-bag + one hold slot, stated hold
// first when known) — so an entry built from a stage carries exactly the bag
// numbers this segmentation assigns. A unit is a maximal run of consecutive
// placements with the same bag number; it stores its bag index, its stage,
// and its starting board state (the field of its first page). A unit with
// fewer than 7 placements (stage/fumen remainder, or a bag split by an
// interleaved hold swap) is flagged `partial` rather than forced. When no
// bag witness exists for a stage (sequence not drawable under 7-bag + hold),
// placements are chunked by 7 and the units are flagged `witness: false`.
// Stages whose start board is pre-drawn get `predrawn: true` on their units:
// only the fumen's own placements are segmented there (the entry pipeline
// additionally partitions the drawn board, which the archive does not guess).
export function segmentPages(pages, holdType = null) {
  const recs = pages.map(pageRecord);
  const { stages } = lib.fumenStages(pages, Mino);
  const units = []; // {bag, stage, witness, predrawn, placements, firstPage}
  stages.forEach((st, si) => {
    const seq = [...st.placements, ...(st.clearPiece ? [st.clearPiece] : [])];
    if (!seq.length) return;
    const types = seq.map((p) => p.t);
    let bagsArr = lib.assignBags(types, holdType || null);
    let witness = true;
    if (!bagsArr) { bagsArr = types.map((_, i) => Math.floor(i / 7) + 1); witness = false; }
    let runStart = 0;
    for (let i = 1; i <= seq.length; i++) {
      if (i === seq.length || bagsArr[i] !== bagsArr[runStart]) {
        units.push({
          bag: bagsArr[runStart], stage: si, witness, predrawn: st.startBoard.size > 0,
          placements: i - runStart, firstPage: st.startPage + runStart,
        });
        runStart = i;
      }
    }
  });
  if (!units.length) {
    return [{ bag: 1, stage: 0, witness: false, predrawn: false, partial: true, placements: 0, startRows: recs.length ? recs[0].rows : [], pages: recs }];
  }
  // Assign pages to units: a unit owns pages from its first placement's page
  // up to the next unit's first page; the first unit also owns any leading
  // pages, the last unit owns the remaining tail pages.
  return units.map((u, ui) => {
    const from = ui === 0 ? 0 : u.firstPage;
    const to = ui + 1 < units.length ? units[ui + 1].firstPage : recs.length;
    return {
      bag: u.bag, stage: u.stage, witness: u.witness, predrawn: u.predrawn,
      partial: u.placements < 7, placements: u.placements,
      startRows: recs[from] ? recs[from].rows : [],
      pages: recs.slice(from, to),
    };
  });
}

// Full archive record for one decoded fumen.
// src: { site, page, name } — page = source page URL, name = template name.
// rawStr: the fumen as found (any mode, bare or URL). pages: decoded Pages.
// opts.hold: the template's stated hold piece (lowercase type) when known.
// opts.origMode: the mode letter of the string as ORIGINALLY found, when the
// caller passes an already-normalized string (stored records are canonical;
// their origMode field is the provenance and must win over the string's own).
export function archiveRecord(src, rawStr, pages, opts = {}) {
  const n = normalizeFumen(rawStr);
  if (!n) return null;
  return {
    source: { site: src.site || null, page: src.page || null, name: src.name || null },
    fumen: n.fumen,
    origMode: opts.origMode || n.origMode,
    pageCount: pages.length,
    bags: segmentPages(pages, opts.hold || null),
  };
}

// Flatten an archive record's bag units back into the page sequence.
export function recordPages(record) {
  return (record.bags || []).flatMap((b) => b.pages);
}

// Append-only archiver over a JSONL file. Dedupes on (canonical fumen, source
// page) so re-running a conversion never duplicates records.
export function createArchiver(path) {
  const seen = new Set();
  if (existsSync(path)) {
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line.trim()) continue;
      try { const r = JSON.parse(line); seen.add(r.fumen + '|' + (r.source && r.source.page)); } catch { /* skip bad line */ }
    }
  }
  return {
    path,
    get size() { return seen.size; },
    // Returns true when the record was appended.
    add(record) {
      if (!record) return false;
      const k = record.fumen + '|' + (record.source && record.source.page);
      if (seen.has(k)) return false;
      seen.add(k);
      appendFileSync(path, JSON.stringify(record) + '\n');
      return true;
    },
  };
}
