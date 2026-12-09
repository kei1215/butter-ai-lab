// Butter: perfect clear finder (user 2026-11-29: PC取る系のテンプレも採用してほしい / パフェの火力が高いまたはPCループのテンプレの場合).
// Looks for a perfect clear with the pieces Butter can see (current, hold, next 13), using only placements the
// game can really reach (SP.placements, up to 8 keys after landing, like matchCells). Board rows bottom first.
// Returns the moves [{t, hold, cells:[[x,y]...]}] (cells bottom first, before any clear of that move) or null.
const W = 10, H = 40;
const full = (1 << W) - 1;

function clearRows(rows) { const out = rows.filter((m) => m !== full); while (out.length < H) out.push(0); return out; }
function topOf(rows) { for (let y = H - 1; y >= 0; y--) if (rows[y]) return y + 1; return 0; }
function cellCount(rows) { let n = 0; for (const m of rows) { let v = m; while (v) { n += v & 1; v >>= 1; } } return n; }
// every closed empty area under the PC line must take whole pieces (size a multiple of 4)
function regionsOk(rows, h) {
  const seen = new Uint8Array(W * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) {
    if (rows[y] >> x & 1 || seen[y * W + x]) continue;
    let n = 0; const st = [y * W + x]; seen[y * W + x] = 1;
    while (st.length) { const k = st.pop(), cx = k % W, cy = (k / W) | 0; n++;
      for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
        if (nx < 0 || nx >= W || ny < 0 || ny >= h) continue; const kk = ny * W + nx;
        if (seen[kk] || rows[ny] >> nx & 1) continue; seen[kk] = 1; st.push(kk); } }
    if (n % 4) return false;
  }
  return true;
}

export function solvePC(SP, shapes, boardRows, seq, hold, opts = {}) {
  const maxH = opts.maxH || 6, budget = opts.budget || 30000, maxPieces = opts.maxPieces || 11;
  let rows = boardRows.slice(0, H); while (rows.length < H) rows.push(0);
  const top = topOf(rows), cells = cellCount(rows);
  // the PC height: lowest even-or-odd h >= top with (10h - cells) a multiple of 4 and reachable with the pieces in sight
  const targets = [];
  for (let h = Math.max(1, top); h <= maxH; h++) if ((W * h - cells) % 4 === 0 && (W * h - cells) / 4 <= Math.min(maxPieces, seq.length + (hold ? 1 : 0))) targets.push(h);
  if (!targets.length) return null;
  let nodes = 0; const dead = new Set();
  const placeAll = (rws, type, h) => {
    const tf = new Array(H); for (let y = 0; y < H; y++) tf[y] = rws[H - 1 - y];   // the planner's rows: top row first
    const out = [];
    for (const p of SP.placements(tf, type, 4, 19, 8)) {
      const cs = shapes[type][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy)]);
      if (cs.some(([, y]) => y >= h)) continue;
      out.push(cs);
    }
    return out;
  };
  const dfs = (rws, h, i, hd, path) => {
    if (++nodes > budget) return null;
    if (h === 0) return path;
    const k = rws.slice(0, h).join(",") + "|" + h + "|" + i + "|" + hd;
    if (dead.has(k)) return null;
    // options: the next piece, or the hold piece (or, with an empty hold, the one after next)
    const opts2 = [];
    if (i < seq.length) opts2.push([seq[i], false, i + 1, hd]);
    if (hd && i < seq.length && hd !== seq[i]) opts2.push([hd, true, i + 1, seq[i]]);
    if (!hd && i + 1 < seq.length && seq[i + 1] !== seq[i]) opts2.push([seq[i + 1], true, i + 2, seq[i]]);
    for (const [t, usedHold, ni, nh] of opts2) {
      for (const cs of placeAll(rws, t, h)) {
        const nr = rws.slice(); for (const [x, y] of cs) nr[y] |= 1 << x;
        let lines = 0; for (let y = 0; y < h; y++) if (nr[y] === full) lines++;
        const cr = lines ? clearRows(nr) : nr, nh2 = h - lines;
        if (!regionsOk(cr, nh2)) continue;
        const r = dfs(cr, nh2, ni, nh, path.concat([{ t, hold: usedHold, cells: cs }]));
        if (r) return r;
        if (nodes > budget) return null;
      }
    }
    dead.add(k);
    return null;
  };
  for (const target of targets) { if (nodes > budget) break; if (!regionsOk(rows, target)) continue; dead.clear(); const r = dfs(rows, target, 0, hold || null, []); if (r) return r; }
  return null;
}

// 40L 10PC (user 2026-11-30: シード見ていいから40L10PCもできるようにしてほしい): the whole piece order is known (the seed), so
// the 4-row PCs are planned in a chain: for each PC every way it can end (how many pieces it used, what is left in hold) is
// found, and the chain goes on from one that lets the next PC be built too (backtracking), up to `count` PCs.
// Returns { pcs: [{ path: moves of the PC, i: pieces of seq used after it, hold }, ...] (as many as it could chain), complete }.
export function plan40PC(SP, shapes, seq, hold, opts = {}) {
  const count = opts.count || 10, budget = opts.budget || 400000, tail = opts.tail ?? 8;
  let nodes = 0;
  const pcache = new Map();
  const placeAll = (rws, type, h) => {
    const key = type + "|" + rws.slice(0, h).join(",") + "|" + h;
    let out = pcache.get(key); if (out) return out;
    const tf = new Array(H); for (let y = 0; y < H; y++) tf[y] = rws[H - 1 - y];
    out = [];
    for (const p of SP.placements(tf, type, 4, 19, tail)) {
      const cs = shapes[type][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy)]);
      if (cs.some(([, y]) => y >= h)) continue;
      out.push(cs);
    }
    // low cells first: filling the bottom first finds a PC with far fewer dead ends
    out.sort((a, b) => a.reduce((m, [, y]) => m + y, 0) - b.reduce((m, [, y]) => m + y, 0));
    if (pcache.size < 200000) pcache.set(key, out);
    return out;
  };
  // the end states (index, hold) of a 4-row PC from an empty board starting at seq[i0] with hold h0, found lazily (a
  // generator: the chain tries the next PC from the first way found and asks for another only when that one fails)
  function* endsOf(i0, h0, cap) {
    const seen = new Set(), memo = new Set(); let local = 0;
    function* dfs(rws, h, i, hd, path) {
      if (++nodes > budget || ++local > cap) return;
      if (h === 0) { const k = i + "|" + (hd || ""); if (!seen.has(k)) { seen.add(k); yield { i, hold: hd, path }; } return; }
      const k = rws.slice(0, h).join(",") + "|" + h + "|" + i + "|" + hd;
      if (memo.has(k)) return; memo.add(k);
      const opts2 = [];
      if (i < seq.length) opts2.push([seq[i], false, i + 1, hd]);
      if (hd && i < seq.length && hd !== seq[i]) opts2.push([hd, true, i + 1, seq[i]]);
      if (!hd && i + 1 < seq.length && seq[i + 1] !== seq[i]) opts2.push([seq[i + 1], true, i + 2, seq[i]]);
      for (const [t, usedHold, ni, nh] of opts2) {
        for (const cs of placeAll(rws, t, h)) {
          const nr = rws.slice(); for (const [x, y] of cs) nr[y] |= 1 << x;
          let lines = 0; for (let y = 0; y < h; y++) if (nr[y] === full) lines++;
          const cr = lines ? clearRows(nr) : nr, nh2 = h - lines;
          if (!regionsOk(cr, nh2)) continue;
          yield* dfs(cr, nh2, ni, nh, path.concat([{ t, hold: usedHold, cells: cs }]));
          if (nodes > budget || local > cap) return;
        }
      }
    }
    yield* dfs(new Array(H).fill(0), 4, i0, h0 || null, []);
  }
  const dead = new Set(); let best = [];
  const cap = opts.cap || 60000;
  const chain = (k, i, hd, acc) => {
    if (acc.length > best.length) best = acc;
    if (k === count) return acc;
    const key = k + "|" + i + "|" + hd; if (dead.has(key)) return null;
    for (const e of endsOf(i, hd, cap)) { const r = chain(k + 1, e.i, e.hold, acc.concat([e])); if (r) return r; if (nodes > budget) return null; }
    dead.add(key); return null;
  };
  const full10 = chain(0, 0, hold || null, []);
  return { pcs: full10 || best, complete: !!full10, nodes };
}

// ZEN route practice (user 2026-12-08: sfinder みたいな感じでルートを開始地点から出す / 高さは一番高いところから+1か+2):



// every different perfect clear from this board (as sets of placements) that fits in one of `heights` and can really be
// built from this queue with hold (user 2026-12-08: ありえない探求が起きてる - a route that the NEXT order can not give is
// not a route: the practice gives the same NEXT and HOLD every time). Which order (and when to hold) does not matter: two
// orders that end in the same placements are one route. Each piece goes where the game can really reach at that point.
// 2026-12-08 (user: 元の表示数よりだいぶ少ない - sfinder finds many more): the search used to follow the queue piece by
// piece and stopped at its node budget long before the end (30 of 1030 routes for TSZLJIOSTZO on an empty 4-line board),
// and its area check threw away every route with a piece placed across a cleared row. Now like sfinder:
// 1) every way to fill the area with the pieces in sight, order ignored, a piece may skip rows that are cleared before
//    it lands. Filled column by column with a memo on (column, the next columns, pieces left), so the same rest is
//    worked out once. 2) drop fills where two pieces each need the other first (a skipped row needs its pieces first).
// 3) for each fill, one check that this NEXT + hold gives an order that builds it, every piece at a place the game can
//    reach on the board at that time (SRS+, 180, line clears applied).
// seq = current piece first, then NEXT. Cells are in the rows of the start board (no clears applied).
// Returns { routes: [{ h, moves: [{t, hold, cells}] }], complete }.
// v5.51 (user: ZENの探求で8Lが使えない): from 6 rows up the fills are far too many to list before the order check (8 rows
// found nothing in 30 s; listing them one at a time did not help: almost none of them can be built in the queue's order).
// Tall PCs are found like a player builds them instead: the pieces in the queue's order (with hold), each at a place the game
// can reach, low places first, every area left a multiple of 4. This finds some routes of a tall PC, not all ("+" stays).
const TALL_H = 6;
export function routesPC(SP, shapes, boardRows, seq, hold, heights, opts = {}) {
  const cap = opts.cap || 200, tail = opts.tail ?? 8;
  // node budget, and a clock (opts.ms) so a huge search (a high PC with many pieces) stops; then the count shows "+"
  let budget = opts.budget || 20000000; const until = opts.ms ? Date.now() + opts.ms : Infinity;
  const tick = () => { if ((nodes & 1023) === 0 && Date.now() > until) budget = nodes - 1; };
  let rows0 = boardRows.slice(0, H); while (rows0.length < H) rows0.push(0);
  const top = topOf(rows0), cells = cellCount(rows0);
  let nodes = 0; const routes = [], pcache = new Map();
  // reachable places of `type` on a board with the clears applied (bottom first), as cell keys
  const placeKeys = (rws, type, h) => {
    const key = type + "|" + rws.slice(0, h).join(",") + "|" + h;
    let out = pcache.get(key); if (out) return out;
    const tf = new Array(H); for (let y = 0; y < H; y++) tf[y] = rws[H - 1 - y];
    out = new Set(); if (pcache.size < 200000) pcache.set(key, out);
    for (const p of SP.placements(tf, type, 4, 19, tail)) {
      const cs = shapes[type][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy)]);
      if (!cs.some(([, y]) => y >= h)) out.add(cs.map(([x, y]) => y * W + x).sort((a, b) => a - b).join(","));
    }
    return out;
  };
  const rnd = typeof opts.random === "function" ? opts.random : null;
  const mix = (a) => { if (!rnd) return a; a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // each piece's different shapes as [dx from its left column, row from its bottom row]; `ra` = the form row of the
  // lowest cell in its left column (the cell that covers the first empty cell, column by column, bottom up)
  const forms = {};
  for (const t of Object.keys(shapes)) {
    const seen = new Set(); forms[t] = [];
    for (const sh of shapes[t]) {
      const my = Math.max(...sh.map(([, y]) => y)), mx = Math.min(...sh.map(([x]) => x));
      const cs = sh.map(([x, y]) => [x - mx, my - y]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const k = cs.map((c) => c.join(".")).join(","); if (seen.has(k)) continue; seen.add(k);
      forms[t].push({ cells: cs, rows: Math.max(...cs.map((c) => c[1])) + 1, ra: cs[0][1] });
    }
  }
  const pool = (hold ? [hold] : []).concat(seq);
  for (const h of [...new Set(heights)].sort((a, b) => a - b)) {
    if (nodes > budget || routes.length >= cap) break;
    if (h < Math.max(1, top) || h > 20 || (W * h - cells) % 4 || !regionsOk(rows0, h)) continue;
    const n = (W * h - cells) / 4; if (n < 1 || n > pool.length) continue;
    const types = [...new Set(pool.slice(0, n + 1))], cnt = types.map((t) => pool.slice(0, n + 1).filter((u) => u === t).length);
    const fullC = (1 << h) - 1;
    // the board as columns (bit y = row y)
    const col = new Array(W + 4).fill(0); for (let x = 0; x < W; x++) for (let y = 0; y < h; y++) if (rows0[y] >> x & 1) col[x] |= 1 << y;
    for (let x = W; x < W + 4; x++) col[x] = fullC; // walls right of the board
    // 1) fills. A fill is a linked list { t, cells, next }; the same rest is shared
    const memo = new Map();
    let adj = new Array(h).fill(0);
    const rowLoop = (a) => { for (let y = 0; y < h; y++) { let reach = a[y], seen = 0; while (reach & ~seen) { if (reach >> y & 1) return true; const nw = reach & ~seen; seen |= nw; for (let z = 0; z < h; z++) if (nw >> z & 1) reach |= a[z]; } if (reach >> y & 1) return true; } return false; };
    const fill = (c) => {
      while (c < W && col[c] === fullC) c++;
      if (c >= W) return [null];
      const key = c + "|" + col[c] + "," + col[c + 1] + "," + col[c + 2] + "," + col[c + 3] + "|" + cnt.join("") + "|" + adj.join(",");
      const hit = memo.get(key); if (hit) return hit;
      if (++nodes > budget) return []; tick();
      let y0 = 0; while (col[c] >> y0 & 1) y0++;
      const out = [];
      for (let ti = 0; ti < types.length; ti++) {
        if (!cnt[ti]) continue; const t = types[ti];
        for (const fm of forms[t]) {
          // form rows -> rising board rows, fm.ra -> y0 (rows below it and above it are any free rising rows)
          const ys = new Array(fm.rows); ys[fm.ra] = y0;
          const free = (ri, y) => fm.cells.every(([dx, r]) => r !== ri || !(col[c + dx] >> y & 1));
          const down = (ri) => { if (ri < 0) return up(fm.ra + 1); for (let y = ys[ri + 1] - 1; y >= 0; y--) if (free(ri, y)) { ys[ri] = y; down(ri - 1); } };
          const up = (ri) => {
            if (ri >= fm.rows) {
              const cs = fm.cells.map(([dx, r]) => [c + dx, ys[r]]);
              let rm = 0; for (const [, y] of cs) rm |= 1 << y;
              const sm = rm ? (((1 << (31 - Math.clz32(rm))) - 1) & ~((1 << (31 - Math.clz32(rm & -rm)) + 1) - 1)) & ~rm : 0; // rows skipped between its lowest and highest
              // order loop check on rows: an edge a -> b when a piece in row a skips row b (so every piece in row b comes
              // first). A loop of rows is a loop of pieces: no order builds it, stop here (7 of 10 fills died so before)
              const save = adj;
              if (sm) { adj = adj.slice(); for (let y = 0; y < h; y++) if (rm >> y & 1) adj[y] |= sm; if (rowLoop(adj)) { adj = save; return; } }
              for (const [x, y] of cs) col[x] |= 1 << y; cnt[ti]--;
              const sub = fill(c);
              cnt[ti]++; for (const [x, y] of cs) col[x] &= ~(1 << y); adj = save;
              const k0 = cs.map(([x, y]) => y * W + x).sort((a, b) => a - b).join(",");
              for (const s of sub) out.push({ t, cells: cs, rm, sm, k0, next: s });
              return;
            }
            for (let y = ys[ri - 1] + 1; y < h; y++) if (free(ri, y)) { ys[ri] = y; up(ri + 1); }
          };
          if (!free(fm.ra, y0) || fm.cells.some(([dx]) => c + dx >= W)) continue;
          down(fm.ra - 1);
        }
      }
      if (memo.size < 3000000) memo.set(key, out);
      return out;
    };
    const tall = h >= TALL_H, all = tall ? [] : fill(0);
    // 2) + 3)
    const HI = { i: 1, o: 2, t: 3, l: 4, j: 5, s: 6, z: 7 };
    const check = (ps) => {
      const m = ps.length;
      // order loops: a piece that skips a row comes after every piece in that row
      let pre = null;
      if (ps.some((p) => p.sm)) {
        pre = ps.map((p) => { let v = 0; if (p.sm) for (let q = 0; q < m; q++) if (ps[q].rm & p.sm) v |= 1 << q; return v; });
        const cl = pre.slice(); let ch = true;
        while (ch) { ch = false; for (let j = 0; j < m; j++) { let v = cl[j]; for (let q = 0; q < m; q++) if (cl[j] >> q & 1) v |= cl[q]; if (v !== cl[j]) { if (v >> j & 1) return null; cl[j] = v; ch = true; } } }
      }
      const dead = new Set(), path = [];
      const go = (mask, i, hd, orig) => {
        if (mask === (1 << m) - 1) return true;
        const key = (mask * 64 + i) * 8 + (hd ? HI[hd] : 0); if (dead.has(key)) return false;
        if (++nodes > budget) return false; tick();
        const below = []; let f = 0; for (let y = 0; y < h; y++) { below.push(f); if (orig[y] === full) f++; }
        const cur = []; for (let y = 0; y < h; y++) if (orig[y] !== full) cur.push(orig[y]); const hc = cur.length; while (cur.length < H) cur.push(0);
        const opts2 = [];
        if (i < seq.length) opts2.push([seq[i], false, i + 1, hd]);
        if (hd && i < seq.length && hd !== seq[i]) opts2.push([hd, true, i + 1, seq[i]]);
        if (hd && i >= seq.length) opts2.push([hd, true, i, null]);
        if (!hd && i + 1 < seq.length && seq[i + 1] !== seq[i]) opts2.push([seq[i + 1], true, i + 2, seq[i]]);
        for (const [t, usedHold, ni, nh] of opts2) {
          let keys = null;
          for (let j = 0; j < m; j++) {
            if ((mask >> j & 1) || ps[j].t !== t || (pre && (pre[j] & mask) !== pre[j])) continue;
            const cc = ps[j].cells.map(([x, y]) => [x, y - below[y]]);
            // a straight drop reaches it (nothing above it, resting on something): no move search needed
            // or a drop and then a slide along the row it rests on (a tuck): still no move search needed
            const clearUp = (dx) => cc.every(([x, y]) => { for (let yy = y; yy < hc; yy++) if (cur[yy] >> (x + dx) & 1) return false; return true; });
            const freeAt = (dx) => cc.every(([x, y]) => x + dx >= 0 && x + dx < W && !(cur[y] >> (x + dx) & 1));
            // a piece only locks where it rests on something: a floating place is never reached
            if (!cc.some(([x, y]) => y === 0 || (cur[y - 1] >> x & 1))) continue;
            let direct = true;
            if (!clearUp(0)) { direct = false;
              for (const s of [-1, 1]) { for (let dx = s; freeAt(dx); dx += s) if (clearUp(dx)) { direct = true; break; } if (direct) break; } }
            if (!direct) {
              if (!keys) keys = placeKeys(cur, t, hc);
              if (!keys.has(cc.map(([x, y]) => y * W + x).sort((a, b) => a - b).join(","))) continue;
            }
            path.push({ t, hold: usedHold, cells: ps[j].cells });
            const no = orig.slice(); for (const [x, y] of ps[j].cells) no[y] |= 1 << x;
            if (go(mask | (1 << j), ni, nh, no)) return true;
            path.pop();
          }
        }
        dead.add(key); return false;
      };
      return go(0, 0, hold || null, rows0.slice(0, h)) ? path.slice() : null;
    };
    // quick first test: some piece of the fill must be a place the first piece (or the hold swap) can go now
    const start = (() => { const o = rows0.slice(0, h), cur = [], below = []; let f = 0;
      for (let y = 0; y < h; y++) { below.push(f); if (o[y] === full) f++; else cur.push(o[y]); } const hc = cur.length; while (cur.length < H) cur.push(0);
      const firsts = new Set(); if (seq[0]) firsts.add(seq[0]); if (hold) firsts.add(hold); else if (seq[1]) firsts.add(seq[1]);
      const ok = new Set(); if (f) return null; // a full row under the start (not normal): no quick test
      for (const t of firsts) for (const k of placeKeys(cur, t, hc)) ok.add(t + k);
      return ok; })();
    if (tall) {
      // not every route of a tall PC can be found, so it stops at 200, or after 8 s once it has some
      const seen = new Set(), memo = new Set(), t0 = Date.now(), tcap = Math.min(cap, 200), enough = () => nodes > budget || routes.length >= tcap || (routes.length > 0 && Date.now() - t0 > 8000);
      const place = (rws, t, hh) => { const out = [];
        const tf = new Array(H); for (let y = 0; y < H; y++) tf[y] = rws[H - 1 - y];
        for (const p of SP.placements(tf, t, 4, 19, tail)) { const cs = shapes[t][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy)]); if (!cs.some(([, y]) => y >= hh)) out.push(cs); }
        const lo = (cs) => cs.reduce((m, [, y]) => m + y, 0) + (rnd ? rnd() * 1.5 : 0);   // low first; a little random for variety
        return out.map((cs) => [lo(cs), cs]).sort((a, b) => a[0] - b[0]).map((x) => x[1]); };
      // rws: the board now (rows cleared); orig: the start rows with every piece so far (no clears), for the route's cells
      const dfs = (rws, hh, i, hd, orig, path) => {
        if (enough()) return;
        if (hh === 0) { const k = path.map((m) => m.cells.map(([x, y]) => y * W + x).sort((a, b) => a - b).join(",")).sort().join("|");
          if (!seen.has(k)) { seen.add(k); routes.push({ h, moves: path.slice() }); } return; }
        const key = rws.slice(0, hh).join(",") + "|" + hh + "|" + i + "|" + hd; if (memo.has(key)) return; memo.add(key);
        ++nodes; tick();
        const o2 = [];
        if (i < seq.length) o2.push([seq[i], false, i + 1, hd]);
        if (hd && i < seq.length && hd !== seq[i]) o2.push([hd, true, i + 1, seq[i]]);
        if (!hd && i + 1 < seq.length && seq[i + 1] !== seq[i]) o2.push([seq[i + 1], true, i + 2, seq[i]]);
        // rows of the board now -> start rows (the rows not yet full, in order)
        const up = []; for (let y = 0; y < h; y++) if (orig[y] !== full) up.push(y);
        for (const [t, usedHold, ni, nh] of o2) for (const cs of place(rws, t, hh)) {
          const nr = rws.slice(); for (const [x, y] of cs) nr[y] |= 1 << x;
          let lines = 0; for (let y = 0; y < hh; y++) if (nr[y] === full) lines++;
          const cr = lines ? clearRows(nr) : nr, h2 = hh - lines;
          if (!regionsOk(cr, h2)) continue;
          const oc = cs.map(([x, y]) => [x, up[y]]), no = orig.slice(); for (const [x, y] of oc) no[y] |= 1 << x;
          path.push({ t, hold: usedHold, cells: oc }); dfs(cr, h2, ni, nh, no, path); path.pop();
          if (enough()) return;
        }
      };
      dfs(rows0.slice(), h, 0, hold || null, rows0.slice(0, h), []);
      if (enough() && nodes <= budget) budget = nodes - 1; // stopped early: the count shows "+"
      continue;
    }
    for (const f0 of mix(all)) {
      if (start) { let any = false; for (let f = f0; f && !any; f = f.next) if (!f.sm && start.has(f.t + f.k0)) any = true; if (!any) continue; }
      const ps = []; for (let f = f0; f; f = f.next) ps.push(f);
      const r = check(ps); if (r) routes.push({ h, moves: r });
      if (routes.length >= cap || nodes > budget) break;
    }
  }
  return { routes, complete: nodes <= budget && routes.length < cap, nodes };
}
