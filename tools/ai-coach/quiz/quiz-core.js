// 開幕テンプレ当てクイズ (user 2026-11-28: aotakuさん用 / AIが置いてテンプレまで打ち切る / 4択 / どうしても組めない場合のみシード変更)
// The "AI" places the template's own pieces (its book) in the order a 7-bag gives them (with hold), then fires its
// T-spins; pieces that are not needed go to hold or onto the board where they cover no slot. When a seed's order can
// not build it, the next seed is tried.
const QUIZ = (() => {
  const W = 10, H = 24;
  const SH = { i: [[0, 0], [1, 0], [2, 0], [3, 0]], o: [[0, 0], [1, 0], [0, 1], [1, 1]], t: [[0, 0], [1, 0], [2, 0], [1, 1]], s: [[0, 0], [1, 0], [1, 1], [2, 1]], z: [[1, 0], [2, 0], [0, 1], [1, 1]], j: [[0, 0], [1, 0], [2, 0], [0, 1]], l: [[0, 0], [1, 0], [2, 0], [2, 1]] };
  const ROT = {}; for (const k in SH) { const out = []; let c = SH[k]; for (let i = 0; i < 4; i++) { c = c.map(([x, y]) => [y, -x]); const mx = Math.min(...c.map((p) => p[0])), my = Math.min(...c.map((p) => p[1])); const n = c.map(([x, y]) => [x - mx, y - my]); const key = n.map((p) => p.join()).sort().join(";"); if (!out.some((o) => o.key === key)) out.push({ key, cells: n }); } ROT[k] = out.map((o) => o.cells); }
  const TS = [[[0, 0], [-1, 0], [1, 0], [0, 1]], [[0, 0], [0, 1], [0, -1], [1, 0]], [[0, 0], [-1, 0], [1, 0], [0, -1]], [[0, 0], [0, 1], [0, -1], [-1, 0]]];
  const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  function bagSeq(seed, n) { const r = rng(seed), out = []; while (out.length < n) { const b = ["z", "l", "o", "s", "i", "j", "t"]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } out.push(...b); } return out; }
  const empty = () => Array.from({ length: H }, () => Array(W).fill(null));
  const filled = (B, x, y) => x < 0 || x >= W || y < 0 || (y < H && B[y][x] !== null);
  const fits = (B, cells) => cells.every(([x, y]) => x >= 0 && x < W && y >= 0 && (y >= H || B[y][x] === null));
  // real moves (user 2026-11-28: 貫通してる / スピンする時や横入れはフレーム別に): TETR.IO shapes (y down in a box) and
  // SRS+ kicks; a piece spawns at the top and gets to its cells by left / right / soft drop / turns, then hard drop.
  // pathTo returns the frames (cells of the piece after each key) or null
  const TSH = {"t":[[[1,0],[0,1],[1,1],[2,1]],[[2,1],[1,0],[1,1],[1,2]],[[1,2],[2,1],[1,1],[0,1]],[[0,1],[1,2],[1,1],[1,0]]],"s":[[[1,0],[2,0],[0,1],[1,1]],[[2,1],[2,2],[1,0],[1,1]],[[1,2],[0,2],[2,1],[1,1]],[[0,1],[0,0],[1,2],[1,1]]],"z":[[[0,0],[1,0],[1,1],[2,1]],[[2,0],[2,1],[1,1],[1,2]],[[2,2],[1,2],[1,1],[0,1]],[[0,2],[0,1],[1,1],[1,0]]],"l":[[[2,0],[0,1],[1,1],[2,1]],[[2,2],[1,0],[1,1],[1,2]],[[0,2],[2,1],[1,1],[0,1]],[[0,0],[1,2],[1,1],[1,0]]],"j":[[[0,0],[0,1],[1,1],[2,1]],[[2,0],[1,0],[1,1],[1,2]],[[2,2],[2,1],[1,1],[0,1]],[[0,2],[1,2],[1,1],[1,0]]],"i":[[[0,1],[1,1],[2,1],[3,1]],[[2,0],[2,1],[2,2],[2,3]],[[3,2],[2,2],[1,2],[0,2]],[[1,3],[1,2],[1,1],[1,0]]],"o":[[[0,0],[1,0],[0,1],[1,1]],[[1,0],[1,1],[0,0],[0,1]],[[1,1],[0,1],[1,0],[0,0]],[[0,1],[0,0],[1,1],[1,0]]]}, KK = {"kicks":{"10":[[1,0],[1,1],[0,-2],[1,-2]],"12":[[1,0],[1,1],[0,-2],[1,-2]],"13":[[1,0],[1,-2],[1,-1],[0,-2],[0,-1]],"20":[[0,1],[-1,1],[1,1],[-1,0],[1,0]],"21":[[-1,0],[-1,-1],[0,2],[-1,2]],"23":[[1,0],[1,-1],[0,2],[1,2]],"30":[[-1,0],[-1,1],[0,-2],[-1,-2]],"31":[[-1,0],[-1,-2],[-1,-1],[0,-2],[0,-1]],"32":[[-1,0],[-1,1],[0,-2],[-1,-2]],"01":[[-1,0],[-1,-1],[0,2],[-1,2]],"03":[[1,0],[1,-1],[0,2],[1,2]],"02":[[0,-1],[1,-1],[-1,-1],[1,0],[-1,0]]},"i_kicks":{"10":[[-1,0],[2,0],[-1,2],[2,-1]],"12":[[-1,0],[2,0],[-1,-2],[2,1]],"13":[[1,0]],"20":[[0,1]],"21":[[-2,0],[1,0],[-2,-1],[1,2]],"23":[[2,0],[-1,0],[2,-1],[-1,2]],"30":[[1,0],[-2,0],[1,2],[-2,-1]],"31":[[-1,0]],"32":[[1,0],[-2,0],[1,-2],[-2,1]],"01":[[1,0],[-2,0],[-2,1],[1,-2]],"03":[[-1,0],[2,0],[2,1],[-1,-2]],"02":[[0,-1]]}};
  function pathTo(B, t, target) {
    const want = target.map((c) => c.join()).sort().join(";"), top = H - 1;
    const cellsOf = (x, y, r) => TSH[t][r].map(([a, b]) => [x + a, top - (y + b)]);   // y: rows from the top
    const ok = (x, y, r) => cellsOf(x, y, r).every(([a, b]) => a >= 0 && a < W && b >= 0 && (b >= H || B[b][a] === null));
    const sx = t === "o" ? 4 : 3, sy = 1, start = [sx, sy, 0]; if (!ok(...start)) return null;
    const key = (s) => s.join(), prev = new Map([[key(start), null]]), q = [start];
    const kicks = (from, to) => (t === "i" ? KK.i_kicks : KK.kicks)[String(from) + to] || [];
    for (let i = 0; i < q.length && i < 6000; i++) { const [x, y, r] = q[i];
      let gy = y; while (ok(x, gy + 1, r)) gy++;
      if (cellsOf(x, gy, r).map((c) => c.join()).sort().join(";") === want) {
        const frames = []; let k = key(q[i]); const chain = []; while (k) { chain.unshift(k.split(",").map(Number)); k = prev.get(k); }
        for (const [a, b, c] of chain) frames.push(cellsOf(a, b, c)); if (gy !== y) frames.push(cellsOf(x, gy, r)); return frames; }
      const nb = [[x - 1, y, r], [x + 1, y, r], [x, y + 1, r]];
      if (t !== "o") for (const d of [1, 3, 2]) { const nr = (r + d) % 4; if (ok(x, y, nr)) nb.push([x, y, nr]); else for (const [kx, ky] of kicks(r, nr)) if (ok(x + kx, y + ky, nr)) { nb.push([x + kx, y + ky, nr]); break; } }
      for (const n of nb) { if (!ok(...n)) continue; const kn = key(n); if (prev.has(kn)) continue; prev.set(kn, key(q[i])); q.push(n); } }
    return null;
  }
  // every resting position a piece can get to (moves, soft drop, turns with kicks): [cells]
  function allPlaces(B, t) {
    const top = H - 1, cellsOf = (x, y, r) => TSH[t][r].map(([a, b]) => [x + a, top - (y + b)]);
    const ok = (x, y, r) => cellsOf(x, y, r).every(([a, b]) => a >= 0 && a < W && b >= 0 && (b >= H || B[b][a] === null));
    const sx = t === "o" ? 4 : 3, start = [sx, 1, 0]; if (!ok(...start)) return [];
    const kicks = (from, to) => (t === "i" ? KK.i_kicks : KK.kicks)[String(from) + to] || [];
    const seen = new Set([start.join()]), q = [start], out = new Map();
    for (let i = 0; i < q.length && i < 8000; i++) { const [x, y, r] = q[i];
      if (!ok(x, y + 1, r)) { const c = cellsOf(x, y, r), k = c.map((v) => v.join()).sort().join(";"); if (!out.has(k)) out.set(k, c); }
      const nb = [[x - 1, y, r], [x + 1, y, r], [x, y + 1, r]];
      if (t !== "o") for (const d of [1, 3, 2]) { const nr = (r + d) % 4; if (ok(x, y, nr)) nb.push([x, y, nr]); else for (const [kx, ky] of kicks(r, nr)) if (ok(x + kx, y + ky, nr)) { nb.push([x + kx, y + ky, nr]); break; } }
      for (const n of nb) { if (!ok(...n)) continue; const kn = n.join(); if (seen.has(kn)) continue; seen.add(kn); q.push(n); } }
    return [...out.values()];
  }
  // can a piece get to these cells from the top (moves left / right / down, turned at the top)
  function reach(B, cells) {
    if (!fits(B, cells)) return false;
    const mx = Math.min(...cells.map((c) => c[0])), sh = cells.map(([x, y]) => [x - mx, y]), w = Math.max(...sh.map((c) => c[0])) + 1;
    const top = H - 2 - Math.max(...sh.map((c) => c[1])), seen = new Set(), q = [];
    for (let x = 0; x + w <= W; x++) { const c = sh.map(([a, b]) => [a + x, b + top]); if (fits(B, c)) { q.push([x, top]); seen.add(x + "," + top); } }
    const goal = mx + "," + 0;
    while (q.length) { const [x, dy] = q.pop(); if (x + "," + dy === goal) return true;
      for (const [nx, ny] of [[x - 1, dy], [x + 1, dy], [x, dy - 1]]) { const k = nx + "," + ny; if (seen.has(k)) continue; const c = sh.map(([a, b]) => [a + nx, b + ny]); if (!fits(B, c)) continue; seen.add(k); q.push([nx, ny]); } }
    return false;
  }
  const rests = (B, cells) => cells.some(([x, y]) => y === 0 || (B[y - 1][x] !== null && !cells.some(([a, b]) => a === x && b === y - 1)));
  const put = (B, cells, t) => { for (const [x, y] of cells) B[y][x] = t; };
  function clear(B) { const kept = B.filter((r) => r.some((v) => v === null)); const n = H - kept.length; while (kept.length < H) kept.push(Array(W).fill(null)); return { B: kept, lines: n }; }
  function tspins(B) {
    const out = [];
    for (let r = 0; r < 4; r++) for (let y = 0; y < H - 2; y++) for (let x = 0; x < W; x++) {
      const c = TS[r].map(([dx, dy]) => [x + dx, y + dy]); if (!fits(B, c) || !rests(B, c)) continue;
      // 3 corners, or stuck where it is (a T-spin through the TST kick, like a DT cannon's TSD)
      const stuck = [[0, 1], [-1, 0], [1, 0]].every(([dx, dy]) => !fits(B, c.map(([a, b]) => [a + dx, b + dy])));
      if (!stuck && [[x - 1, y - 1], [x + 1, y - 1], [x - 1, y + 1], [x + 1, y + 1]].filter(([a, b]) => filled(B, a, b)).length < 3) continue;
      if (c.every(([a, b]) => { for (let yy = b + 1; yy < H; yy++) if (filled(B, a, yy)) return false; return true; })) continue;
      const n = B.map((row) => row.slice()); put(n, c, "t"); const lines = n.filter((row) => row.every((v) => v !== null)).length; if (lines < 2) continue;
      out.push({ c, lines, y, r });
    }
    return out.sort((a, b) => b.lines - a.lines || b.y - a.y);
  }
  // what the T looks like when it lands (user 2026-11-30: Tspinfinとかどれを打ってるかしっかりわからない)
  const spinName = (ts) => (ts.lines === 3 ? "T-SPIN TRIPLE" : "T-SPIN DOUBLE") + (ts.lines === 2 ? ["（T上向き）", "（T縦）", "（T下向き）", "（T縦）"][ts.r] : ts.r === 0 || ts.r === 2 ? "（T横）" : "");
  const LN = { tspin1: 1, tspin2: 2, tspin3: 3 };
  // the T-spin to fire: one the T can get into, the size the template says (then), in the template's slot for its first one
  function pickSpin(B, tpl, s, slot) {
    const want = LN[(tpl.then || [])[s]] || 0;
    let best = null, bs = -1e9;
    for (const ts of tspins(B)) { if (!pathTo(B, "t", ts.c)) continue;
      const sc = (ts.lines === want ? 100 : 0) + (slot ? ts.c.filter(([x, y]) => slot.has(x + "," + y)).length * 30 : 0) + ts.lines * 5 + ts.y * 0.1;
      if (sc > bs) { bs = sc; best = ts; } }
    return best;
  }
  // a not-needed piece: somewhere it can drop that covers none of the protected cells (the template's cells still to
  // come, its slots and every cell above them); among those, the one that buries the fewest empty cells under its own
  // cells (user 2026-12-10: lowest-only sealed empties for good — ADT opener mirrored, the J and O put at rows 3-4 on
  // the left while waiting for L and Z covered 2 empty cells under them), lowest first on ties
  function filler(B, t, prot) {
    let best = null;
    for (const sh of ROT[t]) for (let x = 0; x < W; x++) { let c = sh.map(([a, b]) => [a + x, b + H - 3]); if (!fits(B, c)) continue;
      while (fits(B, c.map(([a, b]) => [a, b - 1]))) c = c.map(([a, b]) => [a, b - 1]);
      if (c.some(([a, b]) => b >= 20 || prot.has(a + "," + b)) || !pathTo(B, t, c)) continue;
      // the empties this placement would bury: under each of its cells, the empty cells down to the stack (a cell
      // resting on one of the piece's own cells is not counted here; the lower cell counts what is under it)
      const own = new Set(c.map(([a, b]) => a + "," + b)); let holes = 0;
      for (const [a, b] of c) { if (own.has(a + "," + (b - 1))) continue; for (let y = b - 1; y >= 0 && B[y][a] === null; y--) holes++; }
      const top = Math.max(...c.map((p) => p[1]));
      if (!best || holes < best.holes || (holes === best.holes && top < best.top)) best = { c, top, holes }; }
    return best && best.c;
  }
  // one seed: the steps [{t, cells, hold, lines, spin}] or null when this order can not build it
  // seq / hold0: a known order (Butter v3 at the start of a game: the pieces it can see); running out of known pieces
  // while the build still goes counts as buildable (partial)
  const WHY = { w: 0 };
  function plan(tpl, seed, known, hold0, B0) {
    WHY.built = false; let B = B0 ? B0.map((r) => r.slice()) : empty(); const seq = known ? known.slice() : bagSeq(seed, 60); let qi = 0, hold = hold0 || null; const steps = [];
    let left = tpl.book.map((p) => ({ t: p.t, c: p.c.map(([x, y]) => [x, y]) }));
    if (B0) { // already on the board: those pieces are done; a piece half there means the board went another way
      const inB = (p) => p.c.filter(([x, y]) => B[y][x] !== null).length; if (left.some((p) => inB(p) > 0 && inB(p) < 4)) return (WHY.w = 1, null); left = left.filter((p) => inB(p) === 0); }
    const slotCells = []; tpl.empty.forEach((m, y) => { for (let x = 0; x < W; x++) if (m >> x & 1) slotCells.push([x, y]); });
    const protOf = () => { const s = new Set(); for (const [x, y] of left.flatMap((p) => p.c).concat(slotCells)) for (let yy = y; yy < H; yy++) s.add(x + "," + yy); return s; };
    const can = (t) => left.findIndex((p) => p.t === t && fits(B, p.c) && rests(B, p.c) && pathTo(B, t, p.c));
    const place = (t, cells, usedHold, extra) => { const frames = pathTo(B, t, cells); put(B, cells, t); const r = clear(B); B = r.B; steps.push({ t, cells, frames, hold: usedHold, held: hold, next: seq.slice(qi, qi + 5), lines: r.lines, extra: !!extra, board: B.map((row) => row.slice()) }); return r.lines; };
    // build
    for (let guard = 0; left.length && guard < 40; guard++) {
      const cur = seq[qi++]; if (!cur) return known ? steps : null;
      let k = can(cur);
      if (k >= 0) { const p = left.splice(k, 1)[0]; if (place(cur, p.c, false)) return (WHY.w = 2, null); continue; }
      if (hold) { const kh = can(hold); if (kh >= 0) { const h = hold; hold = cur; const p = left.splice(kh, 1)[0]; if (place(h, p.c, true)) return (WHY.w = 3, null); continue; } }
      if (!hold) { hold = cur; steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) }); continue; }
      // neither: a piece the template does not need goes where it covers nothing of the template
      const needCur = left.some((p) => p.t === cur), needHold = left.some((p) => p.t === hold);
      let t = cur, usedHold = false; if (needCur && !needHold) { t = hold; hold = cur; usedHold = true; } else if (needCur && needHold) { if (globalThis.__QDBG) console.log("W4", cur, hold, left.map((p) => p.t + JSON.stringify(p.c)).join(" "), steps.length); return (WHY.w = 4, null); }
      const c = filler(B, t, protOf()); if (!c) return (WHY.w = 5, null); if (place(t, c, usedHold, true)) return (WHY.w = 6, null);
    }
    if (left.length) return (WHY.w = 7, null);
    WHY.built = true;
    // a scripted finish (tpl.fire: Godspin from Hard Drop's execution diagrams: Z skim, TSD, TSD, Z spin, TST): each piece goes
    // exactly there when it comes; the others go where they cover none of those cells
    if (tpl.fire) {
      // the cells of every step still to come, in today's rows (each step's own rows are counted after the clears before it)
      const ahead = (i) => { const out = []; for (let j = i; j < tpl.fire.length; j++) for (const [x, y0] of tpl.fire[j].c) { let y = y0;
          for (let k = j - 1; k >= i; k--) for (const r of (tpl.fire[k].clear || []).slice().sort((a, b) => a - b)) if (y >= r) y++;
          out.push([x, y]); } return out; };
      for (let fi = 0; fi < tpl.fire.length; fi++) { const f = tpl.fire[fi];
        let done = false;
        for (let guard = 0; guard < 16 && !done; guard++) {
          const cur = seq[qi++]; if (!cur) return steps;
          const ready = () => fits(B, f.c) && rests(B, f.c) && pathTo(B, f.t, f.c);
          if ((cur === f.t || hold === f.t) && ready()) { const h = cur !== f.t; if (h) hold = cur; const n = place(f.t, f.c, h); if (f.t === "t" && n >= 2) steps.at(-1).spin = n; done = true; break; }
          if (!hold && cur === f.t) { hold = cur; steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) }); continue; }
          const prot = new Set(); for (const [x, y] of ahead(fi)) for (let yy = y; yy < H; yy++) prot.add(x + "," + yy);
          for (const [x, y] of f.c) for (let dx = -1; dx <= 1; dx++) for (let yy = y; yy < H; yy++) prot.add((x + dx) + "," + yy);
          // keep a piece a later step needs in the hold rather than wasting it (fewer junk pieces stacked while waiting)
          const later = tpl.fire.slice(fi + 1).map((q) => q.t), need = (p) => p === f.t || later.includes(p);
          if (!hold && need(cur)) { hold = cur; steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) }); continue; }
          let t = cur, uh = false; if (hold && need(cur) && !need(hold)) { t = hold; hold = cur; uh = true; }
          // the rows this step clears get filled first (a short left side under Godspin's Z spin row)
          const rowsF = new Set(f.c.map(([, y]) => y)); let c = null, bs = -1e9;
          for (const cc of allPlaces(B, t)) { if (cc.some(([x, y]) => y >= 20 || prot.has(x + "," + y))) continue; const n = B.map((r) => r.slice()); put(n, cc, t); if (clear(n).lines) continue;
            // low, flat, no holes (user 2026-11-30: J で長方形 / ZJZ で箱 / 左端の Z の上に Z: 壁を作るのはもったいない)
            let holes = 0, bump = 0; const hgt = []; for (let x = 0; x < W; x++) { let h = 0; for (let y = H - 1; y >= 0; y--) if (n[y][x] !== null) { h = y + 1; break; } hgt.push(h); for (let y = 0; y < h; y++) if (n[y][x] === null) holes++; }
            for (let x = 0; x < W - 1; x++) bump += Math.abs(hgt[x] - hgt[x + 1]);
            const sc = cc.filter(([, y]) => rowsF.has(y)).length * 50 - holes * 40 - bump * 6 - Math.max(...cc.map((q) => q[1])) * 8 - cc.reduce((a, q) => a + q[1], 0) * 2; if (sc > bs) { bs = sc; c = cc; } }
          if (!c) c = filler(B, t, prot) || filler(B, t, new Set(f.c.map(([x, y]) => x + "," + y))); if (!c) return steps;
          place(t, c, uh, true);
        }
        if (!done) return steps;
      }
      return steps;
    }
    // fire: the template's T-spins (then), in order. When the next slot is closed (Godspin: a Z skim, a Z spin before the
    // TST; user 2026-11-30: Godspinも途中で終わってたり), a piece in hand goes where a line clear or a tuck opens a T-spin
    // a template with no T-spin (then = []) ends when its shape is built (user 2026-12-01: SUSオープナーはこれで終わり); a PC
    // finish, if any, is added after (addPC)
    if (!(tpl.then || []).length && !tpl.fire) return steps;
    const shots = tpl.then.length || 1;
    const slot = new Set(slotCells.map(([x, y]) => x + "," + y));
    for (let s = 0; s < shots; s++) {
      const want = LN[(tpl.then || [])[s]] || 0;
      let ts = pickSpin(B, tpl, s, s === 0 ? slot : null), fb = null;
      if (s > 0 && ts && want && ts.lines !== want) { fb = ts; ts = null; }   // the wrong size: open the right one first (fired only if none comes)
      for (let guard = 0; guard < 14; guard++) {
        if (!ts && fb && guard >= 8) { ts = pickSpin(B, tpl, s, null); fb = null; }
        const cur = seq[qi++]; if (!cur) return known && steps.length ? steps : s > 0 ? steps : (WHY.w = 8, null);
        if (ts && !(fits(B, ts.c) && pathTo(B, "t", ts.c))) { ts = pickSpin(B, tpl, s, s === 0 ? slot : null); if (ts && s > 0 && want && ts.lines !== want) { fb = fb || ts; ts = null; } }   // a piece placed since covered the way in
        if (ts && (cur === "t" || hold === "t")) { const h = cur !== "t"; if (h) hold = cur; place("t", ts.c, h); steps.at(-1).spin = ts.lines; steps.at(-1).spinName = spinName(ts); break; }
        if (!hold && cur !== "t" && ts) { hold = cur; steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) }); continue; }
        if (!hold && cur === "t") { hold = cur; steps.push({ t: cur, cells: null, hold: true, held: hold, next: seq.slice(qi, qi + 5), lines: 0, board: B.map((row) => row.slice()) }); continue; }
        let c = null;
        if (!ts && cur !== "t") { // open the next slot: the place after which a T-spin of the right size can be fired
          let bs = -1e9;
          for (const cc of allPlaces(B, cur)) { if (cc.some(([, y]) => y >= 20)) continue; const n = B.map((r) => r.slice()); put(n, cc, cur); const r = clear(n);
            const t2 = pickSpin(r.B, tpl, s, null); if (!t2 || (want && t2.lines !== want)) continue; const sc = (t2.lines === want ? 100 : 0) + r.lines * 10 - Math.max(...cc.map((p) => p[1]));
            if (sc > bs) { bs = sc; c = cc; } } }
        if (!c) { const prot = new Set(); if (ts) for (const [x, y] of ts.c) for (let yy = y; yy < H; yy++) prot.add(x + "," + yy); c = filler(B, cur, prot); }
        if (!c) return s > 0 ? steps : (WHY.w = 9, null);
        place(cur, c, false, true);
        if (!ts) { const t3 = pickSpin(B, tpl, s, null); if (t3 && (!want || t3.lines === want)) ts = t3; else if (t3) fb = t3; }
        if (guard === 13) return s > 0 ? steps : (WHY.w = 10, null);
      }
      if (!steps.at(-1).spin) return s > 0 ? steps : (WHY.w = 11, null);
    }
    // loop templates (user 2026-11-30: LSTとかのループテンプレは2回目まで打ってほしい / ループ系テンプレも全てね): the same shape
    // is built again on what is left (moved up or down to where its pieces fit) and fired a second time
    if ((/loop|ループ/i.test((tpl.name || "") + " " + (tpl.en || "")) || /LST/.test((tpl.name || "") + " " + (tpl.en || ""))) && !tpl.again) {
      for (let dy = -6; dy <= 6; dy++) {
        const book = tpl.book.map((p) => ({ t: p.t, c: p.c.map(([x, y]) => [x, y + dy]) }));
        if (book.some((p) => p.c.some(([, y]) => y < 0 || y >= 20))) continue;
        const inB = (p) => p.c.filter(([x, y]) => B[y][x] !== null).length; if (book.some((p) => inB(p) > 0 && inB(p) < 4) || book.every((p) => inB(p) === 4)) continue;
        const emp = []; (tpl.empty || []).forEach((m, y) => { if (y + dy >= 0) emp[y + dy] = m; });
        const t2 = { ...tpl, book, empty: Array.from(emp, (m) => m || 0), again: true };
        const more = plan(t2, seed, seq.slice(qi), hold, B);
        if (more && more.some((x) => x.spin)) { WHY.built = true; return steps.concat(more); }
      }
    }
    return steps;
  }
  // the first seed that builds it without any extra piece on the board (else the one with the fewest, from 400)
  // published variants of one setup (tpl.variants: Godspin's first bags x second / third bags, user 2026-11-30: パターン色々公開されてる
  // よねそれを参考に組めるか判断して組んでほしい) and, when one can not be built, its mirror (user: 組めない場合はミラーで組めないか確かめる)
  const MIR = { l: "j", j: "l", s: "z", z: "s" }, rv = (m) => { let r = 0; for (let x = 0; x < W; x++) if (m >> x & 1) r |= 1 << (W - 1 - x); return r; };
  const mirrorOf = (t) => ({ ...t, rows: (t.rows || []).map(rv), empty: (t.empty || []).map(rv), book: t.book.map((p) => ({ t: MIR[p.t] || p.t, c: p.c.map(([x, y]) => [W - 1 - x, y]) })), ...(t.fire ? { fire: t.fire.map((p) => ({ t: MIR[p.t] || p.t, c: p.c.map(([x, y]) => [W - 1 - x, y]) })) } : {}), mirrored: true });
  // a 7-bag order this setup can be built from (long setups like Godspin take 3 bags and are rarely built from a random
  // order): each piece of the bag is picked, at random, among those the builder can place now (or hold / swap with the hold)
  function genSeq(tpl, seed) {
    const r = rng(seed); let B = empty(); const left = tpl.book.map((p) => ({ t: p.t, c: p.c })), seq = []; let bag = [], hold = null;
    const can = (t) => left.findIndex((p) => p.t === t && fits(B, p.c) && rests(B, p.c) && pathTo(B, t, p.c));
    const putP = (t) => { const p = left.splice(can(t), 1)[0]; put(B, p.c, t); const c = clear(B); B = c.B; return c.lines; };
    for (let g = 0; left.length && g < 60; g++) {
      if (!bag.length) bag = ["z", "l", "o", "s", "i", "j", "t"];
      const ok = bag.filter((t) => can(t) >= 0), need = (t) => left.some((p) => p.t === t);
      let t, act;
      if (ok.length) { t = ok[Math.floor(r() * ok.length)]; act = "put"; }
      else if (hold && can(hold) >= 0) { t = bag[Math.floor(r() * bag.length)]; act = "swap"; }
      else if (!hold) { const nb = bag.filter(need); t = (nb.length ? nb : bag)[Math.floor(r() * (nb.length ? nb : bag).length)]; act = "hold"; }
      else return null;
      bag.splice(bag.indexOf(t), 1); seq.push(t);
      if (act === "put") { if (putP(t)) return null; } else if (act === "swap") { const h = hold; hold = t; if (putP(h)) return null; } else hold = t;
    }
    if (left.length) return null;
    const rest = bag.slice(); for (let i = rest.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
    return seq.concat(rest, bagSeq(seed + 7, 35));
  }
  // the first seed that builds it without any extra piece on the board (else the one with the fewest, from 400)
  // a perfect clear after the template (user 2026-11-30: PCO や DPC の場合 PC を取って欲しい / パフェ派生があれば取って欲しい):
  // a depth-first search over real placements with the pieces still to come (and the hold), up to 6 rows, within a time cap
  function pcFrom(B0, seq, hold0, ms) {
    const t0 = Date.now(); let N = 0, top = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (B0[y][x] !== null) { N++; top = Math.max(top, y + 1); }
    if (!N || top > 6) return null;
    const okRegions = (B, h) => { const seen = new Set();
      for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) { if (B[y][x] !== null || seen.has(x + "," + y)) continue;
        let n = 0; const st = [[x, y]]; seen.add(x + "," + y);
        while (st.length) { const [a, b] = st.pop(); n++; for (const [c, d] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]]) { if (c < 0 || c >= W || d < 0 || d >= h || B[d][c] !== null || seen.has(c + "," + d)) continue; seen.add(c + "," + d); st.push([c, d]); } }
        if (n % 4) return false; } return true; };
    for (let h = Math.max(2, top); h <= 6; h++) { if ((h * W - N) % 4) continue; const k = (h * W - N) / 4; if (k > 12) break;
      const out = [];
      const go = (B, h, qi, hold, d) => { if (Date.now() - t0 > ms) return false; if (h === 0) return true; if (d >= k) return false;
        const cur = seq[qi]; if (!cur) return false;
        const opts = [[cur, false, hold, qi + 1]]; if (hold && hold !== cur) opts.push([hold, true, cur, qi + 1]); else if (!hold && seq[qi + 1] && seq[qi + 1] !== cur) opts.push([seq[qi + 1], true, cur, qi + 2]);
        for (const [t, uh, nh, nq] of opts) for (const cc of allPlaces(B, t)) { if (cc.some(([, y]) => y >= h)) continue;
          const n = B.map((r) => r.slice()); put(n, cc, t); const r = clear(n); const h2 = h - r.lines; if (!okRegions(r.B, h2)) continue;
          out.push({ t, cc, uh, B }); if (go(r.B, h2, nq, nh, d + 1)) return true; out.pop(); }
        return false; };
      if (go(B0.map((r) => r.slice()), h, 0, hold0, 0)) return out;
      if (Date.now() - t0 > ms) return null; }
    return null; }
  const PCWANT = /PCO|DPC|パフェ|Perfect|\bPC\b/i;
  // add the perfect clear to a build: the pieces after its last step (and the hold it ends with)
  function addPC(b, v, ms) { const st = b.steps, seq = b.seq; if (!seq) return false; let hold = null;
    for (let i = 0; i < st.length; i++) { const s = st[i]; if (!s.cells) hold = s.t; else if (s.hold) hold = seq[i]; }
    const B = st.length ? st.at(-1).board : null; if (!B) return false;
    const r = pcFrom(B, seq.slice(st.length), hold, ms); if (!r) return false;
    let qi = st.length, h = hold;
    for (const m of r) {
      if (m.uh && !h) { st.push({ t: seq[qi], cells: null, hold: true, held: seq[qi], next: seq.slice(qi + 1, qi + 6), lines: 0, board: m.B.map((x) => x.slice()) }); h = seq[qi]; qi += 2; }
      else if (m.uh) { h = seq[qi]; qi++; } else qi++;
      const n = m.B.map((x) => x.slice()); const frames = pathTo(m.B, m.t, m.cc); put(n, m.cc, m.t); const c = clear(n);
      st.push({ t: m.t, cells: m.cc, frames, hold: m.uh, held: h, next: seq.slice(qi, qi + 5), lines: c.lines, extra: false, board: c.B.map((x) => x.slice()) }); }
    st.at(-1).pc = true; b.pc = true; return true; }
  // every T-spin of the template fired, each the size it names (Godspin: TSD TSD TST, not TSD TSD TSD)
  const fired = (st, v) => { const sp = st.filter((x) => x.spin).map((x) => x.spin), th = v.then || []; return sp.length >= th.length && th.every((n, i) => !LN[n] || sp[i] === LN[n]); };
  function build(tpl, seed0, opt) { let best = null; const vs = (tpl.variants || [{}]).map((v) => ({ ...tpl, ...v }));
    // PC only for a template that has a PC follow-up (tpl.pc, from its page), and only when PC is on (user 2026-11-30: パフェはテンプレに派生がある場合のみ / するかしないかは選べるように)
    const want = !!tpl.pc && !(opt && opt.pc === false), t0 = Date.now();
    // time limits: the quiz keeps 2.5 / 3 s; the search (テンプレ検索) may wait longer for slow templates (opt.maxMs)
    const LIM = (opt && opt.maxMs) || 2500, LIM2 = (opt && opt.maxMs) || 3000;
    // a build that fires everything; a PC template keeps looking (both sides) for one that also ends in a perfect clear, for a while
    const done = (b, v) => { if (!want || addPC(b, v, 250)) return true; return Date.now() - t0 > LIM; };
    let first = null;
    if (tpl.variants) { // long setups: a buildable order first
      for (let k = 0; k < 300; k++) { const v0 = vs[(seed0 + k) % vs.length];
        for (const v of [v0, mirrorOf(v0)]) { const seq = genSeq(v, seed0 + k); if (!seq) continue; const st = plan(v, 0, seq, null);
          if (st && fired(st, v)) { const b = { seed: seed0 + k, steps: st, seq, ex: st.filter((x) => x.extra).length, mirrored: !!v.mirrored }; if (done(b, v)) return b; first = first || b; break; } }
        if (first && Date.now() - t0 > LIM) return first; }
      if (first) return first; }
    for (let k = 0; k < 400; k++) { for (const v of vs) { let st = plan(v, seed0 + k), used = v; if (!st) { used = mirrorOf(v); st = plan(used, seed0 + k); } if (!st) continue;
        const ex = st.filter((x) => x.extra).length, ok = fired(st, used);
        if (!best || ex < best.ex || (ok && !best.ok)) best = { seed: seed0 + k, steps: st, seq: bagSeq(seed0 + k, 60), ex, ok, mirrored: !!used.mirrored };
        if (!ok && !ex && !want && !first) return best;
        if (ok) { const b = best; if (done(b, used)) return b; first = first || b; best = first; if (Date.now() - t0 > LIM) return first; } }
      if (want && first && used0(k)) return first; if (Date.now() - t0 > (best ? LIM : LIM2)) break; }   // phones: no endless search
    if (first) return first; return best; }
  const used0 = (k) => k > 120;   // a PC template stops trying other orders after this many
  // can this template be built from this known order (and hold)?
  // Butter v3: the next move on this board (rows bottom first, null = empty) with these pieces: {t, cells, hold} or null
  function nextMove(tpl, board, known, hold0) {
    const B = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (board[y] && board[y][x] ? "g" : null)));
    const st = plan(tpl, 0, known.map((t) => String(t).toLowerCase()), hold0 ? String(hold0).toLowerCase() : null, B); if (!st || !st.length) return null;
    if (!st[0].cells) return st[1] && st[1].cells ? { t: st[1].t, cells: st[1].cells, hold: true, spin: st[1].spin || 0 } : null;
    return { t: st[0].t, cells: st[0].cells, hold: !!st[0].hold, spin: st[0].spin || 0 };
  }
  // the whole line of moves from here (hold-only steps folded into the next placement): [{t, cells, hold, spin}]
  function movesFrom(tpl, board, known, hold0) {
    const B = Array.from({ length: H }, (_, y) => Array.from({ length: W }, (_, x) => (board[y] && board[y][x] ? "g" : null)));
    const st = plan(tpl, 0, known.map((t) => String(t).toLowerCase()), hold0 ? String(hold0).toLowerCase() : null, B); if (!st) return null;
    const out = []; for (let i = 0; i < st.length; i++) { if (!st[i].cells) { const n = st[i + 1]; if (!n || !n.cells) break; out.push({ t: n.t, cells: n.cells, hold: true, spin: n.spin || 0 }); i++; } else out.push({ t: st[i].t, cells: st[i].cells, hold: !!st[i].hold, spin: st[i].spin || 0 }); }
    return { moves: out, built: WHY.built };
  }
  // after a template's first T-spin: the next T-spin on the board as it is (pieces before the T go where they cover nothing)
  const fireMove = (board, known, hold0) => nextMove({ book: [], empty: [], then: ["x"] }, board, known, hold0);
  // strict: the whole template goes in with the known pieces; else it is only not stuck before they run out
  const canBuild = (tpl, known, hold0, strict) => !!plan(tpl, 0, known.map((t) => String(t).toLowerCase()), hold0 ? String(hold0).toLowerCase() : null) && (!strict || WHY.built);
  return { build, canBuild, nextMove, movesFrom, fireMove, bagSeq, W, H, WHY, TSH, KK, tspins, pathTo, allPlaces, genSeq, plan };
})();
if (typeof module !== "undefined") module.exports = QUIZ;
