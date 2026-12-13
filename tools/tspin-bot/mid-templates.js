// Mid-game templates (2026-12-13, user: 地形の形をもっと考えてほしい後途中テンプレとか): the mid-game T-spin shapes of the
// project (Butter's mids.json + hd-mids.json: the Japanese wiki list and the Hard Drop boards) that fire a TSD or a TST.
// Each one (and its mirror) becomes row masks: base (# / X: the stack that must already be there), open (. and the T cells:
// must be empty), and its pieces (4 cells each). On a board, a template fits at a height when its base is there, its open
// cells are open, and each of its pieces is either all there or all missing, with at least half of its pieces there. The
// search then gets a bonus for each missing piece put exactly where the template has it; the T-spin itself is found by the
// search (it is worth far more than the bonus).
import MIDS0 from "../butter/mids.json";
import HDMIDS from "../butter/hd-mids.json";
const W = 10;
const BAN = /ゴッドスピン|godspin|overfuture|オーバーフューチャー|11分の1|compromise cannon|5% cannon|claw machine|number one|upside down table|swanboat|PC|パフェ|perfect clear/i;
const PMIR = { L: "J", J: "L", S: "Z", Z: "S" };
export const MIDT = (() => {
  const out = [], seen = new Set();
  for (const [name, s] of MIDS0.concat(HDMIDS)) {
    if (BAN.test(name)) continue;
    const r0 = String(s).split("/"); if (r0.some((r) => r.length !== W)) continue;
    for (const mir of [false, true]) {
      const rr = mir ? r0.map((r) => r.split("").reverse().join("")) : r0, h = rr.length;
      const key = rr.join("/"); if (seen.has(key)) continue; seen.add(key);
      const ch = (x, y) => (y >= 0 && y < h && x >= 0 && x < W ? rr[h - 1 - y][x] : "#");   // y = 0 is the bottom row
      const base = new Array(h).fill(0), open = new Array(h).fill(0), groups = [], taken = new Set(); let bad = false, slot = 0;
      for (let y = 0; y < h && !bad; y++) for (let x = 0; x < W; x++) { const c = ch(x, y);
        if (c === "#" || c === "X") base[y] |= 1 << x;
        else if (c === "." || c === "T") { open[y] |= 1 << x; if (c === "T") slot++; }
        else if ("IJLOSZ".includes(c) && !taken.has(x + "," + y)) { const g = [], st = [[x, y]]; taken.add(x + "," + y);
          while (st.length) { const [a, b] = st.pop(); g.push([a, b]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (a + dx) + "," + (b + dy); if (!taken.has(k) && ch(a + dx, b + dy) === c) { taken.add(k); st.push([a + dx, b + dy]); } } }
          if (g.length !== 4) { bad = true; break; } groups.push({ t: (mir ? PMIR[c] || c : c).toLowerCase(), c: g }); } }
      if (bad || !slot || slot % 4 || groups.length < 2) continue;
      // the T cells' rows that are full once the T is in: 2+ lines for each T (TSD / TST only)
      let lines = 0; for (let y = 0; y < h; y++) { let full = true, hasT = false; for (let x = 0; x < W; x++) { const c = ch(x, y); if (c === ".") full = false; if (c === "T") hasT = true; } if (full && hasT) lines++; }
      if (lines / (slot / 4) < 2) continue;
      const gm = groups.map((g) => { const m = new Array(h).fill(0); for (const [x, y] of g.c) m[y] |= 1 << x; return { t: g.t, c: g.c, m }; });
      out.push({ name: name + (mir ? " (反転)" : ""), h, base, open, groups: gm, tst: lines / (slot / 4) >= 3 });
    }
  }
  return out;
})();

// The pieces of a template rarely sit on a real board exactly as drawn, so the fit below asks less (2026-12-13, measured on the
// bot's own solo boards: the strict piece rule above fit 2 of 140 boards, this one about 90): the base and the open cells must
// match, the rows under the lowest T row are not checked (they are only the stack it stands on), and at least minFrac of the
// template's piece cells must be there already. The cells still to fill become a target for the search (a bonus for each one
// filled, a cost for each open or T cell covered), whatever pieces end up filling them.
// rowsB: board rows bottom first (bit masks). Returns {name, oy, fill: [[x, y]], keep: [[x, y]], tst} or null.
export function fitShape(rowsB, opt = {}) {
  const maxTop = opt.maxTop || 16, minFrac = opt.minFrac == null ? 0.3 : opt.minFrac, prefer = opt.prefer || null, maxMiss = opt.maxMiss || 8;
  let top = 0; for (let y = 0; y < rowsB.length; y++) if (rowsB[y]) top = y + 1;
  // the highest filled cell of each column, to reject fits that would need a cell filled under an overhang
  const colTop = new Array(W).fill(-1); for (let y = 0; y < top; y++) for (let x = 0; x < W; x++) if (rowsB[y] >> x & 1) colTop[x] = y;
  let best = null, bestScore = -1;
  for (const T of SHAPES) {
    const y0 = Math.max(0, T.lowT - 1);
    for (let oy = -y0; oy + T.h <= maxTop && oy <= top; oy++) {
      let ok = true, have = 0, tot = 0;
      for (let y = y0; y < T.h && ok; y++) { const yy = oy + y, r = yy < 0 ? 1023 : (rowsB[yy] || 0);
        if ((r & T.base[y]) !== T.base[y] || (r & T.open[y])) { ok = false; break; }
        let p = r & T.pieces[y]; while (p) { have++; p &= p - 1; } tot += T.np[y];
        let miss = T.pieces[y] & ~r; while (miss && ok) { const x = 31 - Math.clz32(miss & -miss); if (colTop[x] > yy) ok = false; miss &= miss - 1; } }
      if (!ok || have >= tot || have < minFrac * tot || tot - have > maxMiss) continue;
      const sc = have / tot + (T.tst ? 0.1 : 0) - 0.004 * Math.max(0, oy) + (prefer && T.name === prefer ? 0.25 : 0);
      if (sc > bestScore) { bestScore = sc; best = { T, oy }; }
    }
  }
  if (!best) return null;
  const { T, oy } = best, fill = [], keep = [], keepT = [];
  for (let y = Math.max(0, T.lowT - 1); y < T.h; y++) { const yy = oy + y; if (yy < 0) continue; const r = rowsB[yy] || 0;
    for (let x = 0; x < W; x++) { if ((T.pieces[y] >> x & 1) && !(r >> x & 1)) fill.push([x, yy]); if (T.open[y] >> x & 1) keep.push([x, yy]); if (T.tm[y] >> x & 1) keepT.push([x, yy]); } }
  return { name: T.name, oy, fill, keep, keepT, tst: T.tst };
}
const SHAPES = (() => {
  const out = [], seen = new Set();
  for (const [name, s] of MIDS0.concat(HDMIDS)) {
    if (BAN.test(name)) continue;
    const r0 = String(s).split("/"); if (r0.some((r) => r.length !== W)) continue;
    for (const mir of [false, true]) {
      const rr = mir ? r0.map((r) => r.split("").reverse().join("")) : r0, h = rr.length, key = rr.join("/");
      if (seen.has(key)) continue; seen.add(key);
      const ch = (x, y) => rr[h - 1 - y][x];
      const base = new Array(h).fill(0), open = new Array(h).fill(0), pieces = new Array(h).fill(0), np = new Array(h).fill(0), tm = new Array(h).fill(0);
      let lowT = 99, slot = 0, lines = 0;
      for (let y = 0; y < h; y++) { let full = true, hasT = false;
        for (let x = 0; x < W; x++) { const c = ch(x, y);
          if (c === "#" || c === "X") base[y] |= 1 << x;
          else if (c === "." || c === "T") { open[y] |= 1 << x; if (c === "T") { slot++; hasT = true; tm[y] |= 1 << x; lowT = Math.min(lowT, y); } if (c === ".") full = false; }
          else { pieces[y] |= 1 << x; np[y]++; } }
        if (full && hasT) lines++; }
      if (!slot || slot % 4 || lines / (slot / 4) < 2) continue;
      out.push({ name: name + (mir ? " (反転)" : ""), h, base, open, pieces, np, tm, lowT, tst: lines / (slot / 4) >= 3 });
    }
  }
  return out;
})();
export const SHAPE_COUNT = SHAPES.length;
