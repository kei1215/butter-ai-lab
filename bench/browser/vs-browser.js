var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../tetrio-hub/tools/patch/ai-src/engine/ai-spin-planner.js
var require_ai_spin_planner = __commonJS({
  "../tetrio-hub/tools/patch/ai-src/engine/ai-spin-planner.js"(exports, module) {
    (function spinPlannerFactory(root) {
      "use strict";
      let W2 = 10, FULL = (1 << W2) - 1;
      const setWidth = (w) => {
        w = Math.max(2, Math.min(30, Math.round(Number(w)) || 10));
        if (w !== W2) {
          W2 = w;
          FULL = (1 << W2) - 1;
        }
        return W2;
      };
      let tables = null, rawTables = null;
      const tablesBy = {}, rawBy = {};
      let mode = { allow180: true, slam: false };
      function load(engine, kick = "SRS+") {
        if (tablesBy[kick]) {
          tables = tablesBy[kick];
          return tables;
        }
        if (!engine) return tables;
        const c = engine.cm?.constants, ks = c?.kicksets?.[kick] || c?.kicksets?.["SRS+"];
        if (!ks || !engine.fm?.GetPieceDefinition) return null;
        const shapes2 = {};
        for (const t of ["t", "s", "z", "l", "j", "i", "o"]) {
          shapes2[t] = [];
          for (let r = 0; r < 4; r++) {
            const d = engine.fm.GetPieceDefinition(t, r);
            shapes2[t].push(d.data.map(([x, y]) => [x - d.dx, y - d.dy]));
          }
        }
        rawBy[kick] = { shapes: shapes2, kicks: ks.kicks, ikicks: ks.i_kicks || ks.kicks, corner: c.cornerTable?.t || null };
        tables = tablesBy[kick] = withBits({ ...rawBy[kick] });
        return tables;
      }
      function bitsOf(cells) {
        let minx = 9, maxx = -9;
        const byRow = /* @__PURE__ */ new Map();
        for (const [cx, cy] of cells) {
          minx = Math.min(minx, cx);
          maxx = Math.max(maxx, cx);
          byRow.set(cy, (byRow.get(cy) || 0) | 1 << cx + 3);
        }
        const dy = [...byRow.keys()].sort((a, b) => b - a);
        return { minx, maxx, n: dy.length, dy: Int8Array.from(dy), m: Int32Array.from(dy.map((k) => byRow.get(k))) };
      }
      function withBits(t) {
        t.bits = {};
        for (const k of Object.keys(t.shapes)) t.bits[k] = t.shapes[k].map(bitsOf);
        return t;
      }
      function legal2(rows, b, x, y) {
        if (x + b.minx < 0 || x + b.maxx >= W2) return false;
        const sh = x - 3, H = rows.length;
        for (let k = 0; k < b.n; k++) {
          const py = y + b.dy[k];
          if (py >= H) return false;
          if (py < 0) continue;
          if (rows[py] & (sh >= 0 ? b.m[k] << sh : b.m[k] >> -sh)) return false;
        }
        return true;
      }
      function occupied(rows, x, y) {
        return x < 0 || x >= W2 || y >= rows.length || y >= 0 && (rows[y] >> x & 1) === 1;
      }
      function spinKind(rows, type, x, y, r, kick) {
        const cells = tables.bits[type][r];
        if (legal2(rows, cells, x, y + 1)) return 0;
        const immobile = !legal2(rows, cells, x - 1, y) && !legal2(rows, cells, x + 1, y) && !legal2(rows, cells, x, y - 1);
        if (type === "t" && tables.corner) {
          const tab = tables.corner[r];
          let n = 0, front = 0;
          for (const o of tab) if (occupied(rows, x + o[0], y + o[1])) {
            n++;
            if (r === o[2] || r === o[3]) front++;
          }
          if (n >= 3) return front === 2 || kick === 3 ? 2 : 1;
        }
        return immobile ? 1 : 0;
      }
      const XO = 3, YO = 4, NX = 36, NY = 48, stamp = new Uint32Array(4 * NY * NX * 3 * 2);
      let gen = 1;
      const sid = (x, y, r, spin, layer) => (((layer * 3 + spin) * 4 + r) * NY + (y + YO)) * NX + (x + XO);
      const qx = new Int8Array(8192), qy = new Int8Array(8192), qr = new Int8Array(8192), qt = new Int8Array(8192);
      function placements(rows, type, spawnX = 4, spawnY = 19, maxTail = 3) {
        if (spawnY === 19 && rows.length >= 23) spawnY = rows.length - 23;
        const T = tables, shapes2 = T.bits[type], out = /* @__PURE__ */ new Map();
        if (spawnX === 4 && W2 !== 10) {
          const b = shapes2[0];
          spawnX = Math.floor(W2 / 2) - 1;
          if (spawnX + b.minx < 0) spawnX = -b.minx;
          if (spawnX + b.maxx >= W2) spawnX = W2 - 1 - b.maxx;
        }
        if (++gen >= 4294967280) {
          stamp.fill(0);
          gen = 1;
        }
        const table = type === "i" ? T.ikicks : T.kicks;
        let rx = 0, ry = 0, rr = 0, rk = -1;
        const rotate = (x, y, r, dir) => {
          if (type === "o") return false;
          const nr = r + dir + 4 & 3, cells = shapes2[nr];
          if (legal2(rows, cells, x, y)) {
            rx = x;
            ry = y;
            rr = nr;
            rk = -1;
            return true;
          }
          const list = table[String(r) + String(nr)] || [];
          for (let k = 0; k < list.length; k++) {
            const nx = x + list[k][0], ny = y + list[k][1];
            if (legal2(rows, cells, nx, ny)) {
              rx = nx;
              ry = ny;
              rr = nr;
              rk = k;
              return true;
            }
          }
          return false;
        };
        const record2 = (x, y, r, spin) => {
          const id = (r * NY + y + YO) * NX + x + XO;
          const old = out.get(id);
          if (!old) {
            out.set(id, { x, y, r, spin, plain: !spin });
            return;
          }
          if (!spin) old.plain = true;
          else if (spin > old.spin) old.spin = spin;
        };
        if (!legal2(rows, shapes2[0], spawnX, spawnY)) return [];
        let head = 0, tail = 0;
        if (mode.slam) while (legal2(rows, shapes2[0], spawnX, spawnY + 1)) spawnY++;
        qx[tail] = spawnX;
        qy[tail] = spawnY;
        qr[tail] = 0;
        tail++;
        stamp[sid(spawnX, spawnY, 0, 0, 0)] = gen;
        const ground = [];
        while (head < tail) {
          const x = qx[head], y = qy[head], r = qr[head];
          head++;
          for (let a = 0; a < 5; a++) {
            let nx, ny, nr;
            if (a === 4 && !mode.allow180) continue;
            if (a < 2) {
              nx = x + (a ? -1 : 1);
              ny = y;
              nr = r;
              if (!legal2(rows, shapes2[r], nx, ny)) continue;
              if (mode.slam) while (legal2(rows, shapes2[r], nx, ny + 1)) ny++;
            } else {
              if (mode.slam && legal2(rows, shapes2[r], x, y + 1)) continue;
              if (!rotate(x, y, r, a === 2 ? 1 : a === 3 ? -1 : 2)) continue;
              nx = rx;
              ny = ry;
              nr = rr;
            }
            if (ny < -YO || ny >= NY - YO || nx < -XO || nx >= NX - XO) continue;
            const id = sid(nx, ny, nr, 0, 0);
            if (stamp[id] === gen) continue;
            stamp[id] = gen;
            qx[tail] = nx;
            qy[tail] = ny;
            qr[tail] = nr;
            tail++;
            if (tail >= 8e3) break;
          }
        }
        let gh = 0, gt = 0;
        const gx = [], gy = [], gr = [], gtail = [];
        let top = 0;
        while (top < rows.length && !rows[top]) top++;
        for (let i = 0; i < tail; i++) {
          const x = qx[i], r = qr[i], cells = shapes2[r];
          let y = qy[i];
          if (y + cells.dy[0] < top - 1) y = top - 1 - cells.dy[0];
          while (legal2(rows, cells, x, y + 1)) y++;
          record2(x, y, r, 0);
          const id = sid(x, y, r, 0, 1);
          if (stamp[id] === gen) continue;
          stamp[id] = gen;
          gx.push(x);
          gy.push(y);
          gr.push(r);
          gtail.push(0);
        }
        for (let i = 0; i < gx.length && i < 900; i++) {
          const x = gx[i], y = gy[i], r = gr[i], t = gtail[i];
          if (t >= maxTail) continue;
          for (let a = 0; a < 6; a++) {
            let nx, ny, nr, spin = 0;
            if (a === 4 && !mode.allow180) continue;
            if (a === 5) {
              if (!legal2(rows, shapes2[r], x, y + 1)) continue;
              nx = x;
              nr = r;
              ny = y;
              while (legal2(rows, shapes2[r], nx, ny + 1)) ny++;
            } else if (a < 2) {
              nx = x + (a ? -1 : 1);
              ny = y;
              nr = r;
              if (!legal2(rows, shapes2[r], nx, ny)) continue;
              if (mode.slam) while (legal2(rows, shapes2[r], nx, ny + 1)) ny++;
            } else {
              if (mode.slam && legal2(rows, shapes2[r], x, y + 1)) continue;
              if (!rotate(x, y, r, a === 2 ? 1 : a === 3 ? -1 : 2)) continue;
              nx = rx;
              ny = ry;
              nr = rr;
              if (!legal2(rows, shapes2[nr], nx, ny + 1)) spin = spinKind(rows, type, nx, ny, nr, rk);
            }
            if (ny < -YO || ny >= NY - YO || nx < -XO || nx >= NX - XO) continue;
            const g = !legal2(rows, shapes2[nr], nx, ny + 1);
            if (g) record2(nx, ny, nr, spin);
            const id = sid(nx, ny, nr, spin, 1);
            if (stamp[id] === gen) continue;
            stamp[id] = gen;
            gx.push(nx);
            gy.push(ny);
            gr.push(nr);
            gtail.push(t + 1);
          }
        }
        return [...out.values()];
      }
      function place(rows, type, p) {
        const next = rows.slice();
        for (const [cx, cy] of tables.shapes[type][p.r]) {
          const y = p.y + cy;
          if (y >= 0) next[y] |= 1 << p.x + cx;
        }
        let lines = 0;
        const kept = [];
        for (let y = 0; y < next.length; y++) {
          if (next[y] === FULL) lines++;
          else kept.push(next[y]);
        }
        while (kept.length < next.length) kept.unshift(0);
        return { rows: kept, lines };
      }
      const EDGE = 771;
      function sealedCount(rows) {
        let reach = 0, above = 0, n = 0;
        for (let y = 0; y < rows.length; y++) {
          const empty = ~rows[y] & FULL;
          let r = y === 0 ? empty : reach & empty;
          for (let k = 0; k < W2; k++) {
            const m = r | (r << 1 | r >> 1) & empty;
            if (m === r) break;
            r = m;
          }
          reach = r;
          for (let b = empty & above & ~r; b; b &= b - 1) n++;
          above |= rows[y];
        }
        return n;
      }
      function boardValue(rows, P) {
        const H = rows.length, heights = new Array(W2).fill(0);
        let reach = 0, above = 0, sealed = 0, tuck = 0, tuckReady = 0, trap = 0, edgeCave = 0, tuckSparse = 0;
        for (let y = 0; y < H; y++) {
          const row = rows[y], empty = ~row & FULL;
          let r = y === 0 ? empty : reach & empty;
          for (let k = 0; k < W2; k++) {
            const n = r | (r << 1 | r >> 1) & empty;
            if (n === r) break;
            r = n;
          }
          reach = r;
          const covered = empty & above;
          if (covered) {
            let fill = 0;
            for (let b = row; b; b &= b - 1) fill++;
            for (let b = covered; b; b &= b - 1) {
              const bit = b & -b;
              if (r & bit) {
                tuck++;
                if (fill >= 8) tuckReady++;
                if (bit & EDGE) edgeCave++;
                if (fill < 7) tuckSparse++;
              } else {
                sealed++;
                if (fill >= 7) trap++;
              }
            }
          }
          for (let x = 0; x < W2; x++) if (!heights[x] && row >> x & 1) heights[x] = H - y;
          above |= row;
        }
        let peak = 0, bump = 0, dead = 0, sum = 0;
        for (let x = 0; x < W2; x++) {
          peak = Math.max(peak, heights[x]);
          sum += heights[x];
          if (x) bump += Math.abs(heights[x] - heights[x - 1]);
          const l = x ? heights[x - 1] : 99, rr = x < W2 - 1 ? heights[x + 1] : 99, d = Math.min(l, rr) - heights[x];
          if (d >= 3) dead += d - 2;
        }
        let well = 0;
        if (P.well) {
          for (const x of [0, W2 - 1]) {
            const bit = 1 << x;
            let n = 0;
            for (let y = H - heights[x] - 1; y >= 0 && n < 4; y--) {
              if ((rows[y] | bit) === FULL && !(rows[y] & bit)) n++;
              else break;
            }
            well = Math.max(well, n);
          }
        }
        let bumpSq = 0;
        for (let x = 1; x < W2; x++) {
          const d = heights[x] - heights[x - 1];
          bumpSq += d * d;
        }
        let ren = 0;
        if (P.ren) {
          let reach2 = 0;
          for (let y = 0; y < H; y++) {
            const empty = ~rows[y] & FULL;
            let r = y === 0 ? empty : reach2 & empty;
            for (let k = 0; k < W2; k++) {
              const m = r | (r << 1 | r >> 1) & empty;
              if (m === r) break;
              r = m;
            }
            reach2 = r;
            let f = 0;
            for (let b = rows[y]; b; b &= b - 1) f++;
            if (f >= 8 && f < W2 && (empty & ~r) === 0) ren++;
          }
          ren = Math.min(6, ren);
        }
        let ownOver = 0;
        if (P.own) {
          let g = 0;
          for (let y = H - 1; y >= 0; y--) {
            let f = 0;
            for (let b = rows[y]; b; b &= b - 1) f++;
            if (f === W2 - 1) g++;
            else break;
          }
          ownOver = Math.max(0, sum / W2 - g - (P.ownCap || 4));
        }
        let dig = 0;
        if (P.dig) {
          for (let x = 0; x < W2; x++) {
            const bit = 1 << x;
            let n = 0;
            for (let y = H - heights[x] - 1; y >= 0 && n < 4; y--) {
              if ((rows[y] | bit) === FULL && !(rows[y] & bit)) n++;
              else break;
            }
            if (n > dig) dig = n;
          }
        }
        let gCover = 0;
        if (P.gHole && P.gRows > 0) {
          const seg = [];
          let y = H - 1;
          for (; y >= Math.max(0, H - P.gRows); y--) {
            const e = ~rows[y] & FULL;
            if (!rows[y] || e & e - 1) break;
            const c = 31 - Math.clz32(e);
            if (!seg.length || seg[seg.length - 1] !== c) seg.push(c);
          }
          if (seg.length) {
            const top = y, wk = [1, 0.6, 0.3];
            for (let k = 0; k < 3 && k < seg.length; k++) {
              const bit = 1 << seg[seg.length - 1 - k];
              let n = 0;
              for (let yy = top; yy >= 0; yy--) if (rows[yy] & bit) n++;
              gCover += wk[k] * Math.min(6, n);
            }
          }
        }
        let loose = 0;
        if (P.loose) {
          let run = 0, col = -1, acc = 0;
          for (let y = 0; y < H - (P.gRows || 0); y++) {
            const e = ~rows[y] & FULL;
            const one = rows[y] && e && !(e & e - 1);
            const x = one ? 31 - Math.clz32(e) : -1;
            if (one && H - heights[x] > y) {
              if (x === col) run++;
              else {
                if (run && run < 4) acc += run;
                run = 1;
                col = x;
              }
            } else {
              if (run && run < 4) acc += run;
              run = 0;
              col = -1;
            }
          }
          if (run && run < 4) acc += run;
          loose = Math.min(6, acc);
        }
        const tShape = P.tShape ? P.tShape * tShapeValue(rows, P.tShapeTable || root.LocalTShapeTable) : 0;
        return -(P.loose || 0) * loose - (P.gHole || 0) * gCover + tShape - P.sealed * sealed - P.trap * trap - P.tuck * tuck + P.tuckReady * tuckReady - P.bump * bump - P.bumpSq * bumpSq - P.height * sum / W2 - P.peak * Math.max(0, peak - P.safePeak) - P.top * Math.max(0, peak - P.topPeak) - P.dead * dead + P.well * well - (P.edgeCave || 0) * edgeCave + (P.dig || 0) * dig + (P.ren || 0) * ren - (P.tuckSparse || 0) * tuckSparse - (P.own || 0) * ownOver * ownOver;
      }
      function tShapeKeys(rows) {
        const H = rows.length, top = new Array(W2).fill(H), keys = [];
        for (let x = 0; x < W2; x++) for (let y = 0; y < H; y++) if (rows[y] >> x & 1) {
          top[x] = y;
          break;
        }
        const occ = (x, y) => y >= H ? 1 : y < 0 ? 0 : rows[y] >> x & 1;
        for (let x = 0; x <= W2 - 3; x++) {
          let c = x;
          for (let d = 1; d < 3; d++) if (top[x + d] > top[c]) c = x + d;
          const y0 = top[c] - 1;
          let bits = 0, k = 0;
          for (let r = 1; r >= -2; r--) for (let dx = 0; dx < 3; dx++) {
            if (occ(x + dx, y0 + r)) bits |= 1 << k;
            k++;
          }
          let key = bits;
          for (const [i, yy] of [[0, y0], [1, y0 - 1]]) {
            let n = 0;
            if (yy >= 0 && yy < H) {
              const m = rows[yy] & ~(7 << x) & FULL;
              for (let b = m; b; b &= b - 1) n++;
            }
            key |= (n >= 7 ? 2 : n >= 5 ? 1 : 0) << 12 + 2 * i;
          }
          keys.push(key | (x === 0 || x === W2 - 3 ? 1 : 0) << 16);
        }
        return keys;
      }
      function tShapeValue(rows, table) {
        if (!table) return 0;
        let m = -Infinity;
        const ks = tShapeKeys(rows), v = new Array(ks.length);
        for (let i = 0; i < ks.length; i++) {
          v[i] = table[ks[i]] || 0;
          if (v[i] > m) m = v[i];
        }
        let z = 0;
        for (const a of v) z += Math.exp(a - m);
        return m + Math.log(z) - Math.log(ks.length);
      }
      function withGarbage(rows, n, cols, gi) {
        const b = rows[rows.length - 1], hole = b && (~b & FULL & (~b & FULL) - 1) === 0 && ~b & FULL ? ~b & FULL : 1;
        const out = rows.slice(n);
        for (let i = 0; i < n; i++) {
          const c = cols?.[gi + i];
          out.push(FULL & ~(c != null ? 1 << c : hole));
        }
        return out;
      }
      function predictHoles(s) {
        let seed = s.seed % 2147483647;
        if (seed <= 0) seed = seed + 2147483646 || 1;
        const rnd = () => (seed = 16807 * seed % 2147483647, (seed - 1) / 2147483646), width = s.width || W2;
        let last = s.lastColumn ?? null, changed = !!s.changed;
        const out = [];
        const reroll = () => {
          const cb = s.center ? Math.round(W2 / 5) : 0;
          let n;
          if (s.nosame && last !== null) {
            n = cb + Math.floor(rnd() * (width - 1 - 2 * cb));
            if (n >= last) n++;
          } else n = cb + Math.floor(rnd() * (width - 2 * cb));
          return last = n;
        };
        if (s.timeout && !changed) {
          reroll();
          changed = true;
        }
        for (const it of s.items || []) for (let a = it.amt; a > 0 && out.length < 40; a--) {
          let c = last;
          if (it.column != null) c = it.column;
          else if (last === null || rnd() < (s.inner || 0)) {
            if (!changed) {
              c = reroll();
              changed = true;
            }
          }
          out.push(c == null ? 0 : c);
          changed = false;
          if (a === 1 && rnd() < (s.change || 0)) {
            reroll();
            changed = true;
          }
        }
        return out;
      }
      function tPotential(rows, P) {
        let best = 0;
        for (const p of placements(rows, "t", 4, 19, 2)) {
          if (!p.spin) continue;
          const r = place(rows, "t", p).lines;
          best = Math.max(best, p.spin === 2 ? r >= 3 ? P.tstReady : r >= 2 ? P.tsdReady : r ? P.tssReady : P.slotReady : P.miniReady * r);
        }
        return best;
      }
      function attackOf(type, spin, lines, b2bBefore, combo = 1) {
        if (!lines) return 0;
        let a;
        if (spin === 2 && type === "t") a = [0, 2, 4, 6][Math.min(3, lines)];
        else if (spin) a = [0, 0, 1, 2][Math.min(3, lines)];
        else a = [0, 0, 1, 2, 4][Math.min(4, lines)];
        if (b2bBefore > 0 && (spin || lines === 4)) a += 1;
        if (combo > 1) {
          a *= 1 + 0.25 * (combo - 1);
          if (combo > 2) a = Math.max(Math.log1p(1.25 * (combo - 1)), a);
        }
        return a;
      }
      const DEFAULTS = {
        width: 24,
        sealed: 9,
        tuck: 1.5,
        tuckReady: 1,
        bump: 0.8,
        bumpSq: 0.3,
        height: 2,
        peak: 4,
        safePeak: 8,
        top: 12,
        topPeak: 12,
        dead: 1.5,
        tsdReady: 16,
        tstReady: 30,
        tssReady: 3,
        slotReady: 1.5,
        miniReady: 1.2,
        tFull: [0, 16, 38, 52],
        tMini: [0, 1, 3, 4],
        mini: [0, 1, 8, 14],
        quad: 14,
        breakClear: -30,
        dangerPeak: 15,
        depthDecay: 0.97,
        zeroSpin: -1.5,
        wastedT: 7,
        tPotK: 3,
        perFirst: 3,
        breakPerB2B: 0,
        breakDangerPerB2B: 0,
        outlook: 5,
        outlookCap: 4,
        well: 2,
        tMiniWasted: true,
        comboCashAt: 3,
        comboCashMin: 8,
        comboScale: 0.25,
        cancelLoss: 1,
        atkOther: 1,
        combo: true,
        trap: 4,
        atk: 2,
        charging: false,
        chargeAt: 4,
        chargeBase: 3,
        cashout: Infinity,
        incoming: 0,
        cancelW: 0,
        tpl: 10,
        colWeight: [0.8, 0.86, 0.95, 1, 1, 1, 1, 0.95, 0.86, 0.8]
      };
      function* search(state, P, out = {}) {
        setWidth(state.board[0]?.length || state.width || 10);
        const H = state.board.length, rows = new Array(H);
        for (let y = 0; y < H; y++) {
          let m = 0;
          for (let x = 0; x < W2; x++) if (state.board[y][x] !== null) m |= 1 << x;
          rows[y] = m;
        }
        const queue = (state.queue || []).map((t) => String(t).toLowerCase()).filter((t) => tables.shapes[t]);
        const start = { combo: Math.max(0, Number(state.combo) || 0), incoming: Math.max(0, Number(P.incoming) || 0), rows, cur: String(state.falling).toLowerCase(), hold: state.hold ? String(state.hold).toLowerCase() : null, qi: 0, acc: 0, first: null, b2b: state.b2b || 0, spins: 0 };
        if (!tables.shapes[start.cur]) return null;
        let rootH = 0;
        for (let y = 0; y < H; y++) if (rows[y]) {
          rootH = H - y;
          break;
        }
        const bigWave = P.bigWave > 0 && start.incoming >= P.bigWave;
        const rootDanger = rootH + 0.5 * start.incoming + 0.5 * (P.threat || 0) >= P.dangerPeak;
        const tpl = /* @__PURE__ */ new Map();
        for (const t of P.templates || []) for (const st of t.steps) {
          const k = st.t + "|" + st.c.map((c) => c[0] + "," + c[1]).sort().join(";");
          tpl.set(k, Math.max(tpl.get(k) || 0, P.tpl * (1 + Math.min(1, (t.score || 0) / 10))));
        }
        const colW = P.colWeight || null;
        let beam = [start], best = null, leaves = [];
        const depth = Math.min(P.maxDepth || 7, 1 + queue.length);
        for (let d = 0; d < depth; d++) {
          const children = [], seen = /* @__PURE__ */ new Set();
          for (const node of beam) {
            const options = [[node.cur, node.hold, node.qi, false]];
            if (state.holdAllowed !== false) {
              if (node.hold && node.hold !== node.cur) options.push([node.hold, node.cur, node.qi, true]);
              else if (!node.hold && node.qi < queue.length) options.push([queue[node.qi], node.cur, node.qi + 1, true]);
            }
            let heightBefore = 0;
            for (let y = 0; y < H; y++) if (node.rows[y]) {
              heightBefore = H - y;
              break;
            }
            const danger = heightBefore + 0.5 * (node.incoming || 0) + 0.5 * (P.threat || 0) >= P.dangerPeak && (rootDanger || (node.gi || 0) > 0);
            for (const [type, hold, qi, held] of options) {
              for (const p of placements(node.rows, type, 4, 19, heightBefore >= 14 ? 6 : 3)) {
                const res = place(node.rows, type, p);
                let gain = 0, b2b = node.b2b, tplOff = node.tplOff, inc = node.incoming || 0, gi = node.gi || 0, brk = node.brk || null, pendS = node.pendS || 0, pendR = node.pendR || 0;
                if (tpl.size && !tplOff) {
                  const cells = tables.shapes[type][p.r];
                  const k2 = type + "|" + cells.map(([cx, cy]) => p.x + cx + "," + (p.y + cy)).sort().join(";");
                  const v = tpl.get(k2);
                  if (v) gain += v;
                }
                if (res.lines) {
                  const combo = (node.combo || 0) + 1;
                  if (pendS && combo >= P.comboCashAt) {
                    gain += pendS + pendR;
                    pendS = pendR = 0;
                  }
                  let atk = attackOf(type, p.spin, res.lines, node.b2b, P.combo ? combo : 1);
                  const breaking = !p.spin && res.lines < 4;
                  const surge = breaking && P.charging && node.b2b > P.chargeAt ? node.b2b - P.chargeAt + P.chargeBase : 0;
                  const cashOk = surge > 0 && (node.b2b >= P.cashout || danger || (node.incoming || 0) > 0 && P.cancelW >= 4);
                  if (cashOk) atk += surge;
                  gain += P.atk * atk * (type === "t" && p.spin === 2 ? 1 : P.atkOther);
                  if (inc > 0) {
                    const c = Math.min(inc, atk);
                    if (P.cancelW > 0) gain += P.cancelW * c;
                    else if (bigWave) gain += P.bigCancel * c;
                    else if (P.takeMax && heightBefore + inc + (P.threat || 0) > P.takeMax) gain += (P.cancelHi || 4) * c;
                    else gain -= P.atk * P.cancelLoss * c;
                    inc -= c;
                    gi += c;
                  }
                  if (p.spin) {
                    let g = (type === "t" ? p.spin === 2 ? P.tFull : P.tMini : P.mini)[Math.min(3, res.lines)];
                    if (colW && g > 0) {
                      const cells = tables.shapes[type][p.r];
                      const cx = Math.round(cells.reduce((a, [x]) => a + x, 0) / 4 + p.x);
                      g *= colW[Math.max(0, Math.min(W2 - 1, cx))];
                    }
                    if (P.comboScale && combo > 1 && g > 0) g *= 1 + P.comboScale * (combo - 1);
                    if (P.donateSeal && type === "t") {
                      const d2 = sealedCount(res.rows) - sealedCount(node.rows);
                      if (d2 > 0) g -= P.donateSeal * d2;
                    }
                    gain += g;
                    b2b++;
                  } else if (res.lines === 4) {
                    gain += (danger ? 6 : P.quad) * (P.comboScale && combo > 1 ? 1 + P.comboScale * (combo - 1) : 1);
                    b2b++;
                  } else {
                    const pen = danger || cashOk ? -2 : P.breakClear - P.breakPerB2B * Math.min(60, node.b2b);
                    gain += pen;
                    if (!danger && !cashOk && surge > 0 && node.b2b >= P.comboCashMin) {
                      pendS = P.atk * surge;
                      pendR = -pen;
                    }
                    if (P.digRebuild && pen < 0) brk = { at: node.attack || 0, r: -pen };
                    b2b = 0;
                  }
                  if (bigWave && (node.incoming || 0) > 0) gain += (P.bigCombo || 0) * Math.min(6, combo);
                  if (res.rows.every((v) => v === 0)) gain += 12;
                  tplOff = true;
                } else {
                  pendS = pendR = 0;
                  if (p.spin && !p.plain) gain += P.zeroSpin;
                }
                if (P.surviveNoClear && (node.incoming || 0) > 0 && heightBefore + (node.incoming || 0) + (P.threat || 0) > (P.takeMax || 14)) {
                  if (res.lines) gain += (P.surviveCombo || 0) * Math.min(6, (node.combo || 0) + 1) * (p.spin || res.lines === 4 ? 1 : 0.5);
                  else gain -= P.surviveNoClear;
                }
                let rowsOut = res.rows;
                if (!res.lines && inc > 0 && P.cancelW === 0) {
                  const k2 = Math.min(inc, H, P.garbageCap || inc);
                  rowsOut = withGarbage(res.rows, k2, P.garbageHoles, gi);
                  inc -= k2;
                  gi += k2;
                  let h = 0;
                  for (let y = 0; y < H; y++) if (rowsOut[y]) {
                    h = H - y;
                    break;
                  }
                  if (h >= (P.topOut || 20)) gain -= P.topOutPen ?? 1e3;
                }
                if (type === "t" && !(p.spin && res.lines && (p.spin === 2 || !P.tMiniWasted)) && !danger) gain -= P.wastedT;
                const nextCur = qi < queue.length ? queue[qi] : null;
                let hash = hold ? hold.charCodeAt(0) : 1;
                for (let y = 0; y < H; y++) hash = Math.imul(hash, 31) + rowsOut[y] | 0;
                const attackNow = (node.attack || 0) + (res.lines ? attackOf(type, p.spin, res.lines, node.b2b, P.combo ? (node.combo || 0) + 1 : 1) : 0);
                if (brk && attackNow - brk.at >= P.digRebuild) {
                  gain += brk.r;
                  brk = null;
                }
                const acc = node.acc + gain * Math.pow(P.depthDecay, d), key = hash + ":" + (nextCur || "");
                if (seen.has(key)) continue;
                seen.add(key);
                const child = { rows: rowsOut, cur: nextCur, hold, qi: qi + 1, acc, tplOff, incoming: inc, gi, pendS, pendR, combo: res.lines ? (node.combo || 0) + 1 : 0, attack: attackNow, brk, first: node.first || { x: p.x, y: p.y, r: p.r, hold: held, spin: p.spin, type }, b2b, spins: node.spins + (p.spin && res.lines ? 1 : 0) };
                if (P.trace) child.seq = [...node.seq || [], attackNow - (node.attack || 0)];
                child.value = acc + boardValue(rowsOut, P);
                children.push(child);
              }
              yield;
            }
          }
          if (!children.length) break;
          children.sort((a, b) => b.value - a.value);
          const k = Math.min(children.length, Math.ceil(P.width * P.tPotK));
          for (let i = 0; i < k; i++) {
            const c = children[i];
            let m = 1;
            if (P.reserve && P.threat) {
              let h = 0;
              for (let y = 0; y < H; y++) if (c.rows[y]) {
                h = H - y;
                break;
              }
              if (h + P.threat > (P.takeMax || 14)) m += P.reserve;
            }
            c.value += m * tPotential(c.rows, P);
            if (P.holdT && c.hold === "t") {
              for (const p of placements(c.rows, "t", 4, 19, 2)) if (p.spin === 2 && place(c.rows, "t", p).lines) {
                c.value += P.holdT;
                break;
              }
            } else if (P.holdI && c.hold === "i") {
              for (const p of placements(c.rows, "i", 4, 19, 2)) if (place(c.rows, "i", p).lines === 4) {
                c.value += P.holdI;
                break;
              }
            }
            if (i % 8 === 7) yield;
          }
          children.length = k;
          children.sort((a, b) => b.value - a.value);
          const next = [], firsts = /* @__PURE__ */ new Map();
          for (const c of children) {
            const f = c.first, id = f.x + "," + f.y + "," + f.r + "," + f.hold;
            const n = firsts.get(id) || 0;
            if (n >= P.perFirst) continue;
            firsts.set(id, n + 1);
            next.push(c);
            if (next.length >= P.width) break;
          }
          best = next[0] || best;
          leaves = next;
          if (best) out.best = { ...best.first, value: best.value, spins: best.spins, depth: d + 1 };
          beam = next.filter((c) => c.cur);
          if (!beam.length) break;
          yield;
        }
        if (P.outlook > 0 && leaves.length) {
          for (const c of leaves) {
            let n = 0;
            for (const t of ["s", "z", "l", "j", "i", "o"]) {
              for (const p of placements(c.rows, t, 4, 19, 2)) {
                if (p.spin && place(c.rows, t, p).lines) {
                  n++;
                  break;
                }
              }
            }
            c.value += P.outlook * Math.min(P.outlookCap, n);
            yield;
          }
          leaves.sort((a, b) => b.value - a.value);
          best = leaves[0];
        }
        return best ? { ...best.first, value: best.value, spins: best.spins, seq: best.seq } : null;
      }
      function create(engine, state, options = {}) {
        const P = { ...DEFAULTS, ...root.__spinPlannerParams || {}, ...options };
        const kick = String(P.kickset || "SRS+"), rules = { allow180: P.allow180 !== false, slam: !!P.slam };
        if (!load(engine, kick)) return null;
        const myTables = tables;
        const use = () => {
          tables = myTables;
          mode = rules;
        };
        use();
        const out = {}, it = search(state, P, out);
        let done = false, result = null, spent = 0;
        return {
          step(ms = 4) {
            if (done) return true;
            use();
            const t0 = performance.now(), end = t0 + ms;
            try {
              while (performance.now() < end) {
                const r = it.next();
                if (r.done) {
                  done = true;
                  result = r.value;
                  break;
                }
              }
            } catch (error) {
              done = true;
              result = null;
            }
            spent += performance.now() - t0;
            return done;
          },
          result: () => done ? result : out.best || null,
          get done() {
            return done;
          },
          get spent() {
            return spent;
          },
          stop() {
            if (!done) {
              done = true;
              result = out.best || null;
            }
            return result;
          }
        };
      }
      function plan(engine, state, options = {}) {
        const p = create(engine, state, options);
        if (!p) return null;
        while (!p.step(50)) ;
        return p.result();
      }
      function predictAttack(engine, state, options = {}, n = 3) {
        const r = plan(engine, state, { ...options, trace: true, width: options.predWidth || 6, maxDepth: options.predDepth || 4, incoming: 0, threat: 0, templates: [], outlook: 0 });
        if (!r || !r.seq) return null;
        let soon = 0;
        for (let i = 0; i < Math.min(n, r.seq.length); i++) soon += r.seq[i];
        const total = r.seq.reduce((a, b) => a + b, 0), eat = Math.max(0, Number(state.incoming) || 0);
        return { seq: r.seq, soon: Math.max(0, soon - eat), total: Math.max(0, total - eat) };
      }
      function setTables(t) {
        rawTables = { shapes: t.shapes, kicks: t.kicks, ikicks: t.ikicks, corner: t.corner };
        tables = withBits({ ...t });
      }
      function matchCells(engine, state, type, cells, options = {}) {
        if (!load(engine, String(options.kickset || "SRS+"))) return null;
        const prev = mode;
        mode = { allow180: options.allow180 !== false, slam: !!options.slam };
        try {
          setWidth(state.board[0]?.length || 10);
          const H = state.board.length, rows = new Array(H);
          for (let y = 0; y < H; y++) {
            let m = 0;
            for (let x = 0; x < W2; x++) if (state.board[y][x] !== null && state.board[y][x] !== void 0) m |= 1 << x;
            rows[y] = m;
          }
          const key = (c) => c.map(([x, y]) => x + "," + y).sort().join(";"), want = key(cells), sh = tables.shapes[type];
          for (const p of placements(rows, type)) if (key(sh[p.r].map(([cx, cy]) => [p.x + cx, p.y + cy])) === want) return { x: p.x, y: p.y, r: p.r, spin: p.spin, type };
          for (const p of placements(rows, type, 4, 19, 8)) if (key(sh[p.r].map(([cx, cy]) => [p.x + cx, p.y + cy])) === want) return { x: p.x, y: p.y, r: p.r, spin: p.spin, type };
          return null;
        } finally {
          mode = prev;
        }
      }
      let workers = null, workerBroken = false, fileBroken = false, jobSeq = 0;
      const jobs = /* @__PURE__ */ new Map();
      const WORKER_GLUE = "const SP=self.LocalSpinPlanner;const jobs=new Map();let running=false,kick=null;const ch=new MessageChannel();ch.port1.onmessage=run;const later=()=>ch.port2.postMessage(0);self.onmessage=e=>{const m=e.data;if(m.cancel){jobs.delete(m.cancel);return}if(m.kick!==kick){SP.setTables(m.tables);kick=m.kick}jobs.set(m.id,{id:m.id,p:SP.create(null,m.state,m.P),last:null});if(!running){running=true;later()}};function run(){const it=jobs.values().next();if(it.done){running=false;return}const j=it.value;jobs.delete(j.id);let fin=false;try{fin=j.p.step(8)}catch(err){fin=true}const b=j.p.result();if(fin){self.postMessage({id:j.id,done:true,result:b})}else{jobs.set(j.id,j);if(b&&b!==j.last){j.last=b;self.postMessage({id:j.id,best:b})}}later()}";
      root.__spinWorkerGlue = WORKER_GLUE;
      function getWorker() {
        if (workerBroken) return null;
        if (!workers) {
          if (typeof Worker === "undefined" || typeof Blob === "undefined" || typeof URL === "undefined" || !URL.createObjectURL) {
            workerBroken = true;
            return null;
          }
          const glue = ";(" + String(spinPlannerFactory) + ")(self);" + WORKER_GLUE;
          const fileUrl = !fileBroken && typeof document !== "undefined" && document.querySelector?.('script[src*="/engine/ai-spin-planner.js"]') ? "/engine/ai-plan-worker.js" : null;
          try {
            const url = fileUrl || URL.createObjectURL(new Blob([glue], { type: "text/javascript" }));
            const n = Math.max(1, Math.min(4, (typeof navigator !== "undefined" && navigator.hardwareConcurrency || 2) - 1));
            workers = [];
            for (let i = 0; i < n; i++) {
              const w = new Worker(url);
              w.load = 0;
              w.onmessage = (e) => {
                const m = e.data, j = jobs.get(m.id);
                if (!j) return;
                if (m.done) {
                  jobs.delete(m.id);
                  w.load = Math.max(0, w.load - 1);
                  j.finish(m.result);
                } else j.best = m.best;
              };
              w.onerror = () => {
                if (fileUrl && !fileBroken) {
                  fileBroken = true;
                } else workerBroken = true;
                try {
                  for (const x of workers || []) x.terminate();
                } catch {
                }
                workers = null;
                for (const j of jobs.values()) j.fail();
                jobs.clear();
              };
              workers.push(w);
            }
          } catch (error) {
            workers = null;
            if (fileUrl && !fileBroken) {
              fileBroken = true;
              return getWorker();
            }
            workerBroken = true;
            return null;
          }
        }
        return workers.reduce((a, b) => b.load < a.load ? b : a);
      }
      function createAsync(engine, state, options = {}) {
        const P = { ...DEFAULTS, ...root.__spinPlannerParams || {}, ...options };
        const kick = String(P.kickset || "SRS+");
        if (!load(engine, kick)) return null;
        const raw = rawBy[kick] || rawTables, w = raw && getWorker();
        const syncOpts = options.syncWidth ? { ...options, width: Math.min(options.width || 24, options.syncWidth) } : options;
        if (!w) return create(engine, state, syncOpts);
        const id = ++jobSeq, t0 = performance.now();
        let done = false, result = null, fallback = null, spent = 0, stoppedEarly = false;
        const job = { best: null, finish(r) {
          if (done) return;
          done = true;
          result = r;
          spent = performance.now() - t0;
        }, fail() {
          if (!done) fallback = create(engine, state, syncOpts);
        } };
        jobs.set(id, job);
        const send = {};
        for (const [k, v] of Object.entries(P)) if (typeof v !== "function") send[k] = v;
        if (send.tShape && !send.tShapeTable && root.LocalTShapeTable) send.tShapeTable = root.LocalTShapeTable;
        w.load++;
        try {
          w.postMessage({ id, kick: kick + (raw === rawTables ? ":set" : ""), tables: raw, state: { board: state.board, falling: state.falling, hold: state.hold, queue: state.queue, holdAllowed: state.holdAllowed, b2b: state.b2b, combo: state.combo }, P: send });
        } catch (error) {
          jobs.delete(id);
          w.load = Math.max(0, w.load - 1);
          return create(engine, state, syncOpts);
        }
        return {
          get async() {
            return !fallback;
          },
          step(ms = 4) {
            if (fallback) return fallback.step(ms);
            return done;
          },
          result: () => fallback ? fallback.result() : done ? result : job.best,
          get done() {
            return fallback ? fallback.done : done;
          },
          get spent() {
            return fallback ? fallback.spent : spent;
          },
          get stopped() {
            return stoppedEarly;
          },
          stop() {
            if (fallback) return fallback.stop();
            if (!done) {
              done = true;
              stoppedEarly = true;
              result = job.best;
              if (jobs.delete(id)) w.load = Math.max(0, w.load - 1);
              try {
                w.postMessage({ cancel: id });
              } catch {
              }
            }
            return result;
          }
        };
      }
      const api = { setWidth, attackOf, setTables, create, createAsync, plan, placements, place, boardValue, load, matchCells, tShapeKeys, tShapeValue, predictHoles, predictAttack, DEFAULTS, __shapes: () => tables.shapes, __raw: () => rawTables, __mode: () => mode, useRules: (r) => {
        mode = { allow180: r.allow180 !== false, slam: !!r.slam };
      } };
      if (typeof module !== "undefined") module.exports = api;
      else root.LocalSpinPlanner = api;
    })(typeof window === "undefined" ? globalThis : window);
  }
});

// ../tetrio-hub/tools/patch/ai-src/engine/ai-tree-planner.js
var require_ai_tree_planner = __commonJS({
  "../tetrio-hub/tools/patch/ai-src/engine/ai-tree-planner.js"(exports, module) {
    (function treePlannerFactory(root) {
      "use strict";
      const SP2 = (typeof __require === "function" ? require_ai_spin_planner() : null) || root.LocalSpinPlanner;
      const COMBO_G = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5];
      let W2 = 10, FULL = (1 << W2) - 1;
      const PIECES = ["t", "s", "z", "l", "j", "i", "o"];
      const DEFAULTS = {
        // CC1 Standard (default) board weights
        backToBack: 52,
        b2bStep: 14,
        b2bCap: 6,
        bump: -24,
        bumpSq: -7,
        rowTrans: -5,
        height: -39,
        topHalf: -150,
        topQuarter: -511,
        cavity: -173,
        cavitySq: -3,
        overhang: -34,
        overhangSq: -1,
        covered: -17,
        coveredSq: -1,
        tslot: [8, 148, 192, 407],
        wellDepth: 57,
        maxWell: 17,
        wellColumn: [20, 23, 20, 50, 59, 21, 59, 10, -10, 24],
        // rewards
        // rewards: CC1's clear values (style 'cc1') or attack x atkW (style 'atk'), plus the user's changes
        style: "cc1",
        clear: [0, -143, -100, -58, 390],
        tspin: [0, 121, 410, 602],
        b2bClear: 104,
        comboW: 150,
        allSpin: 60,
        spinKeep: 0,
        b2bBreak: 0,
        breakSafe: 15,
        breakRen: 4,
        atkW: 105,
        clear1: -90,
        clear2: -60,
        clear3: -30,
        wastedT: -152,
        tMiniSolo: -130,
        renQuad: 160,
        digW: 45,
        pcAttack: 5,
        pcB2B: 1,
        charging: true,
        chargeAt: 4,
        chargeBase: 3,
        simGarbage: true,
        garbageCap: 8,
        // take, then send (user: 火力があっても受けて死なないなら受けてからまとめ打ち): attack that would only cancel
        // garbage the board can take (stack + waiting garbage <= tankSafe rows) costs tankW per line, so the search
        // lets it in and sends the attack after (digging it with spins / REN pays digW).
        tank: true,
        tankW: 120,
        tankSafe: 14,
        // moves the player never makes (user: プレーヤーがしない動きは取り入れない、掘りクアッドが見えてない等): kinds from
        // kindOf() listed in ban are never chosen (player data sets it, see learn-core.mjs)
        ban: null,
        banW: 5e3,
        // a player's own Butter (user: 開幕テンプレが全く違う・動きが効率的すぎる、僕の動きに合ってない):
        //  openers: board shapes the player builds first (bottom row first). When the search starts from an opening
        //  (no garbage, no more cells than a shape), cells in the shape's rows but outside the best-fitting shape cost
        //  openW (no reward for matching: a reward that stops when the shape is done made the search avoid finishing).
        //  pickBeta: the move is drawn from the top lines with weight exp(pickBeta x (value - best)) like the
        //  player's own spread; misdrop: that share of moves lands one column off (the player's misdrop rate).
        openers: null,
        openW: 45,
        followKind: null,
        followBias: null,
        followW: 300,
        protect: null,
        protectW: 600,
        openBudget: 250,
        openDepth: 4,
        openMs: 25,
        pickBeta: 0,
        misdrop: 0,
        // search
        ms: 45,
        maxNodes: 1e7,
        maxIters: 1e9,
        maxTail: 3,
        merge: true,
        speculate: true,
        seed: 1,
        // keep the tree between moves (2026-11-23, user: CC1 がなぜ勝つか予測して組み直して): the next search starts from the
        // subtree of the move that was played, like CC1, so its work is not thrown away (Node vs CC1: 400 iterations a move
        // 14-9, 1000 iterations 20-4). Only when the new board, hold, B2B, combo, waiting garbage and pieces match that line.
        reuse: true,
        reuseKey: "tree"
      };
      function popc(n) {
        let c = 0;
        while (n) {
          n &= n - 1;
          c++;
        }
        return c;
      }
      function heightsOf(rows) {
        const H = rows.length, h = new Int8Array(W2);
        let seen = 0;
        for (let y = 0; y < H && seen !== FULL; y++) {
          let nb = rows[y] & ~seen;
          if (!nb) continue;
          seen |= nb;
          while (nb) {
            const b = nb & -nb;
            h[31 - Math.clz32(b)] = H - y;
            nb ^= b;
          }
        }
        return h;
      }
      function filled(rows, x, y) {
        return x < 0 || x >= W2 || y >= rows.length || y >= 0 && (rows[y] >> x & 1) === 1;
      }
      const TS = { S: [[0, 0], [-1, 0], [1, 0], [0, -1]], E: [[0, 0], [0, 1], [0, -1], [1, 0]], W: [[0, 0], [0, 1], [0, -1], [-1, 0]] };
      const SHAPES = [
        { n: 3, req: (o, x, h) => h[1] <= h[2] - 1, sy: (h) => h[2] + 1, ok: { dx: 1, y: (h) => h[2], rot: "S" }, rows: ["#??", "_??", "#??"] },
        { n: 3, req: (o, x, h) => h[1] <= h[0] - 1, sy: (h) => h[0] + 1, ok: { dx: 1, y: (h) => h[0], rot: "S" }, rows: ["??#", "??_", "??#"] }
      ];
      const TST = [
        { n: 3, req: (o, x, h) => h[0] <= h[1] && o(x - 1, h[1]) === o(x - 1, h[1] + 1), sy: (h) => h[1] + 1, ok: { dx: 2, y: (h) => h[1] - 2, rot: "W" }, rows: ["??#", "??_", "??_", "?__", "??_"] },
        { n: 3, req: (o, x, h) => h[2] <= h[1] && o(x + 3, h[1]) === o(x + 3, h[1] + 1), sy: (h) => h[1] + 1, ok: { dx: 0, y: (h) => h[1] - 2, rot: "E" }, rows: ["#??", "_??", "_??", "__?", "_??"] }
      ];
      const FIN = [
        { n: 4, req: (o, x, h) => h[0] <= h[1] + 1, sy: (h) => h[1] + 2, ok: { dx: 3, y: (h) => h[1] - 1, rot: "W" }, rows: ["??##?", "??__?", "??__#", "??__?", "??#_#"] },
        { n: 4, req: (o, x, h) => h[3] <= h[2] + 1 && o(x - 1, h[2]) && o(x - 1, h[2] - 2), sy: (h) => h[2] + 2, ok: { dx: 0, y: (h) => h[2] - 1, rot: "E" }, rows: ["##??", "__??", "__??", "__??", "_#??"] }
      ];
      const DET_HS = [null, null, null, [0, 0, 0], [0, 0, 0, 0]];
      function compileRows(rows) {
        const out = [];
        rows.forEach((row, k) => {
          for (let i = 0; i < row.length; i++) {
            const c = row[i];
            if (c === "#") out.push(i, k, 1);
            else if (c === "_") out.push(i, k, 0);
          }
        });
        return Int8Array.from(out);
      }
      function detect(o, h, shape) {
        const hs = DET_HS[shape.n];
        for (let x = 0; x + shape.n <= W2; x++) {
          for (let i = 0; i < shape.n; i++) hs[i] = h[x + i];
          if (!shape.req(o, x, hs)) continue;
          let y = shape.sy(hs), ok = true;
          const ck = shape.ck || (shape.ck = compileRows(shape.rows));
          for (let j = 0; j < ck.length; j += 3) {
            if (!!o(x + ck[j], y - ck[j + 1]) !== (ck[j + 2] === 1)) {
              ok = false;
              break;
            }
          }
          if (ok) return { x: x + shape.ok.dx, y: shape.ok.y(hs), rot: shape.ok.rot };
        }
        return null;
      }
      const fits = (o, p) => TS[p.rot].every(([dx, dy]) => !o(p.x + dx, p.y + dy));
      function caveSlot(o, p) {
        p = { ...p };
        while (fits(o, { ...p, y: p.y - 1 })) p.y--;
        const x = p.x, y = p.y;
        if (p.rot === "E") {
          if (!o(x - 1, y) && o(x - 1, y - 1) && o(x + 1, y - 1) && o(x - 1, y + 1)) return { x, y, rot: "S" };
          if (!o(x + 1, y - 1) && !o(x + 2, y - 1) && !o(x + 1, y - 2) && o(x - 1, y) && o(x + 2, y) && o(x, y - 2) && o(x + 2, y - 2)) return { x: x + 1, y: y - 1, rot: "S" };
        } else if (p.rot === "W") {
          if (!o(x + 1, y) && o(x + 1, y + 1) && o(x + 1, y - 1) && o(x - 1, y - 1)) return { x, y, rot: "S" };
          if (!o(x - 1, y - 1) && !o(x - 2, y - 1) && !o(x - 1, y - 2) && o(x + 1, y) && o(x - 2, y) && o(x - 2, y - 2) && o(x, y - 2)) return { x: x - 1, y: y - 1, rot: "S" };
        }
        return null;
      }
      function findTslot(rows, h) {
        const H = rows.length, o = (x, yb) => x < 0 || x >= W2 || yb < 0 || yb < H && (rows[H - 1 - yb] >> x & 1) === 1;
        let p = detect(o, h, SHAPES[0]) || detect(o, h, SHAPES[1]);
        if (!p) {
          const t = detect(o, h, TST[0]) || detect(o, h, TST[1]);
          if (t) {
            p = caveSlot(o, t);
            if (!p) {
              const c = o(t.x - 1, t.y - 1) + o(t.x + 1, t.y - 1) + o(t.x - 1, t.y + 1) + o(t.x + 1, t.y + 1);
              if (c >= 3 && !fits(o, { ...t, y: t.y - 1 })) p = t;
            }
          }
        }
        if (!p) p = detect(o, h, FIN[0]) || detect(o, h, FIN[1]);
        if (!p || !fits(o, p)) return null;
        const n = rows.slice();
        for (const [dx, dy] of TS[p.rot]) {
          const yb = p.y + dy;
          if (yb >= 0 && yb < H) n[H - 1 - yb] |= 1 << p.x + dx;
        }
        const kept = n.filter((r) => r !== FULL), lines = H - kept.length;
        while (kept.length < H) kept.unshift(0);
        return { lines: Math.min(3, lines), rows: kept };
      }
      function boardValue(rows, node, P, F) {
        let v = 0;
        const H = rows.length;
        if (node.b2b > 0) {
          v += P.backToBack + P.b2bStep * Math.min(node.b2b, P.b2bCap);
          if (P.charging && P.surgeKeep && node.b2b > P.chargeAt) {
            const s = Math.min(node.b2b, P.chargeMax || 1e9) - P.chargeAt + P.chargeBase;
            let top = 0;
            if (P.b2bBreak) {
              const hh = heightsOf(rows);
              for (let x = 0; x < W2; x++) if (hh[x] > top) top = hh[x];
            }
            if (!(P.oppRoom != null && s >= P.oppRoom) && !(P.b2bBreak && top + (node.pend || 0) >= P.breakSafe)) v += P.surgeKeep * P.atkW * s;
          }
          if (F) {
            F.backToBack = 1;
            F.b2bStep = Math.min(node.b2b, P.b2bCap);
          }
        }
        let h = heightsOf(rows);
        let hp = 0;
        for (let x = 0; x < W2; x++) if (h[x] > hp) hp = h[x];
        const eff = hp + (node.pend || 0);
        const ex = node.b2b > 0 && P.b2bRoom ? P.b2bRoom : 0;
        v += P.topQuarter * Math.max(0, eff - 15 - ex) + P.topHalf * Math.max(0, eff - 10 - ex);
        if (F) {
          F.topQuarter = Math.max(0, eff - 15);
          F.topHalf = Math.max(0, eff - 10);
        }
        const dg = P.dangerH ? Math.max(h[3], h[4], h[5], h[6]) + (node.pend || 0) >= P.dangerH : false;
        if ((P.gWellOpen || P.gWellCov) && node.g > 0 && node.g < H) {
          const t = rows[H - node.g], hc = ~t & FULL;
          if (hc && !(hc & hc - 1)) {
            let d = 0;
            for (let yb = node.g - 1; yb >= 0 && d < 4; yb--) {
              if (rows[H - 1 - yb] !== t) break;
              d++;
            }
            let cv = 0;
            for (let y = 0; y < H - node.g; y++) if (rows[y] & hc) cv++;
            if (cv) v += (P.gWellCov || 0) * cv;
            else v += (P.gWellOpen || 0) * d;
            if (F) {
              F.gWellOpen = cv ? 0 : d;
              F.gWellCov = cv;
            }
          }
        }
        let ts = (node.tAhead ? 1 : 0) + (node.hold === "t" ? 1 : 0);
        if (ts < 1) ts = 1;
        for (let i = 0; i < ts; i++) {
          const s = findTslot(rows, h);
          if (!s) break;
          v += P.tslot[s.lines] * (dg ? 1 - (P.dangerT || 0) : 1);
          if (F) F["tslot" + s.lines] = (F["tslot" + s.lines] || 0) + 1;
          if (s.lines < 2) break;
          rows = s.rows;
          h = heightsOf(rows);
        }
        hp = 0;
        for (let x = 0; x < W2; x++) if (h[x] > hp) hp = h[x];
        v += P.height * hp;
        if (F) F.height = hp;
        if (dg) v += (P.dangerHeight || 0) * hp;
        let well = 0;
        for (let x = 1; x < W2; x++) if (h[x] <= h[well]) well = x;
        let depth = 0;
        for (let yb = h[well]; yb < 20; yb++) {
          const r = rows[H - 1 - yb];
          if ((r | 1 << well) !== FULL) break;
          depth++;
        }
        depth = Math.min(depth, P.maxWell);
        v += P.wellDepth * depth;
        if (depth) v += (W2 === 10 ? P.wellColumn[well] : P.wellColumn[Math.round(well * 9 / Math.max(1, W2 - 1))]) || 0;
        if (F) {
          F.wellDepth = depth;
          if (depth) F["wc" + well] = 1;
        }
        if (P.quadClean) {
          let bad = 0;
          for (let yb = h[well]; yb < hp; yb++) {
            const r = rows[H - 1 - yb];
            for (let x = 0; x < W2; x++) {
              if (x === well || r >> x & 1) continue;
              if (yb < h[x]) {
                bad++;
                break;
              }
            }
          }
          v += P.quadClean * bad;
          if (F) F.quadClean = bad;
        }
        if (P.rowTrans) {
          let t = 0;
          for (let y = 0; y < H; y++) {
            const r = rows[y];
            if (!r) continue;
            const d = (r | 1 << W2) ^ (1 | r << 1);
            t += popc(d);
          }
          v += P.rowTrans * t;
          if (F) F.rowTrans = t;
        }
        {
          let b = -1, bs = -1, prev = well === 0 ? 1 : 0;
          for (let i = 1; i < W2; i++) {
            if (i === well) continue;
            const d = Math.abs(h[prev] - h[i]);
            b += d;
            bs += d * d;
            prev = i;
          }
          v += P.bump * Math.abs(b) + P.bumpSq * Math.abs(bs);
          if (F) {
            F.bump = Math.abs(b);
            F.bumpSq = Math.abs(bs);
          }
        }
        let cav = 0, ov = 0, cov = 0, covSq = 0;
        for (let yb = 0; yb < hp; yb++) {
          const r = rows[H - 1 - yb];
          for (let x = 0; x < W2; x++) {
            if (r >> x & 1 || yb >= h[x]) continue;
            if (x > 1 && h[x - 1] <= yb - 1 && h[x - 2] <= yb) {
              ov++;
              continue;
            }
            if (x < 8 && h[x + 1] <= yb - 1 && h[x + 2] <= yb) {
              ov++;
              continue;
            }
            cav++;
          }
        }
        for (let x = 0; x < W2; x++) for (let yb = h[x] - 3; yb >= 0; yb--) {
          if (!(rows[H - 1 - yb] >> x & 1)) {
            const c = Math.min(6, h[x] - yb - 1);
            cov += c;
            covSq += c * c;
          }
        }
        v += P.cavity * cav + P.cavitySq * cav * cav + P.overhang * ov + P.overhangSq * ov * ov + P.covered * cov + P.coveredSq * covSq;
        if (F) Object.assign(F, { cavity: cav, cavitySq: cav * cav, overhang: ov, overhangSq: ov * ov, covered: cov, coveredSq: covSq });
        if (P.deadHole) {
          let dead = 0;
          const g0 = node.g | 0;
          for (let yb = g0; yb < hp - 1; yb++) {
            const r = rows[H - 1 - yb], up = rows[H - 2 - yb];
            for (let x = 0; x < W2; x++) {
              if (r >> x & 1 || !(up >> x & 1)) continue;
              if ((x === 0 || r >> x - 1 & 1) && (x === W2 - 1 || r >> x + 1 & 1)) dead++;
            }
          }
          v += P.deadHole * dead;
        }
        return v;
      }
      function moveFeatures(rows, type, p, ctx, P0) {
        const P = { ...DEFAULTS, ...P0 || {} }, g = ctx.g | 0, r = lock(rows, type, p, g), F = {};
        const b2bBefore = Math.max(0, ctx.b2b | 0);
        let b2b = b2bBefore, combo = Math.max(0, ctx.combo | 0);
        if (r.lines) {
          combo++;
          const special = p.spin || r.lines === 4, fullT = type === "t" && p.spin === 2;
          if (fullT) F["tspin" + Math.min(3, r.lines)] = 1;
          else if (type === "t" && p.spin === 1) {
            if (combo < 2) F.tMiniSolo = 1;
          } else {
            F["clear" + Math.min(4, r.lines)] = 1;
            if (p.spin) F.allSpin = 1;
          }
          if (special && b2bBefore > 0) F.b2bClear = 1;
          if (p.spin && type !== "t" && b2bBefore > 0) F.spinKeep = 1;
          F.comboW = COMBO_G[Math.min(11, combo - 1)];
          if (!special && b2b > 0) b2b = 0;
          if (special) b2b++;
          if (r.lines === 4 && combo >= 2 && g > 0) F.renQuad = 1;
          if (r.dug) F.digW = r.dug;
        } else combo = 0;
        if (type === "t" && !(type === "t" && p.spin === 2 && r.lines) && !(r.lines && combo >= 2)) F.wastedT = 1;
        boardValue(r.rows, { b2b, hold: ctx.hold || null, tAhead: !!ctx.tAhead, pend: 0 }, P, F);
        return { F, lines: r.lines, rows: r.rows };
      }
      function kindOf(type, spin, lines, dug, combo, g) {
        if (!lines) return null;
        if (type === "t" && spin === 2) return "tspin" + Math.min(3, lines);
        if (type === "t" && spin === 1) return "tmini";
        if (spin) return "allSpin";
        if (lines === 4) return dug > 0 ? combo >= 2 && g > 0 ? "renQuad" : "digQuad" : "quad";
        return null;
      }
      const KINDS = ["tspin1", "tspin2", "tspin3", "tmini", "allSpin", "quad", "digQuad", "renQuad"];
      const FIT_KEYS = [
        "backToBack",
        "b2bStep",
        "bump",
        "bumpSq",
        "rowTrans",
        "height",
        "topHalf",
        "topQuarter",
        "cavity",
        "cavitySq",
        "overhang",
        "overhangSq",
        "covered",
        "coveredSq",
        "tslot0",
        "tslot1",
        "tslot2",
        "tslot3",
        "wellDepth",
        "wc0",
        "wc1",
        "wc2",
        "wc3",
        "wc4",
        "wc5",
        "wc6",
        "wc7",
        "wc8",
        "wc9",
        "clear1",
        "clear2",
        "clear3",
        "clear4",
        "tspin1",
        "tspin2",
        "tspin3",
        "b2bClear",
        "comboW",
        "allSpin",
        "spinKeep",
        "wastedT",
        "tMiniSolo",
        "renQuad",
        "digW"
      ];
      function weightsOf(P0) {
        const P = { ...DEFAULTS, ...P0 || {} }, w = {};
        for (const k of FIT_KEYS) {
          let m;
          if (m = /^tslot(\d)$/.exec(k)) w[k] = P.tslot[+m[1]];
          else if (m = /^wc(\d)$/.exec(k)) w[k] = P.wellColumn[+m[1]];
          else if (m = /^clear(\d)$/.exec(k)) w[k] = P.clear[+m[1]];
          else if (m = /^tspin(\d)$/.exec(k)) w[k] = P.tspin[+m[1]];
          else w[k] = P[k];
        }
        return w;
      }
      function optionsOf(w) {
        const o = { tslot: [], wellColumn: [], clear: [0], tspin: [0] };
        for (const k of FIT_KEYS) {
          let m;
          const v = w[k];
          if (m = /^tslot(\d)$/.exec(k)) o.tslot[+m[1]] = v;
          else if (m = /^wc(\d)$/.exec(k)) o.wellColumn[+m[1]] = v;
          else if (m = /^clear(\d)$/.exec(k)) o.clear[+m[1]] = v;
          else if (m = /^tspin(\d)$/.exec(k)) o.tspin[+m[1]] = v;
          else o[k] = v;
        }
        return o;
      }
      function popc(n) {
        n = n - (n >> 1 & 1431655765);
        n = (n & 858993459) + (n >> 2 & 858993459);
        return (n + (n >> 4) & 252645135) * 16843009 >> 24;
      }
      function lock(rows, type, p, g) {
        const n = rows.slice(), H = n.length;
        for (const [cx, cy] of SP2.__shapes()[type][p.r]) {
          const y = p.y + cy;
          if (y >= 0) n[y] |= 1 << p.x + cx;
        }
        let full = false;
        for (let y = 0; y < H; y++) if (n[y] === FULL) {
          full = true;
          break;
        }
        if (!full) return { rows: n, lines: 0, dug: 0 };
        let lines = 0, dug = 0;
        const kept = [];
        for (let y = 0; y < H; y++) {
          if (n[y] === FULL) {
            lines++;
            if (y >= H - g) dug++;
          } else kept.push(n[y]);
        }
        const out = new Array(H - kept.length).fill(0).concat(kept);
        return { rows: out, lines, dug };
      }
      function addGarbage(rows, n, hole) {
        const out = rows.slice(n);
        const r = FULL & ~(1 << hole);
        for (let i = 0; i < n; i++) out.push(r);
        return out;
      }
      function nextPossible(seq) {
        const can = /* @__PURE__ */ new Set();
        for (let off = 0; off < 7; off++) {
          let ok = true;
          for (let s2 = -off; s2 < seq.length && ok; s2 += 7) {
            const seen = /* @__PURE__ */ new Set();
            for (let i = Math.max(0, s2); i < Math.min(seq.length, s2 + 7); i++) {
              if (seen.has(seq[i])) ok = false;
              seen.add(seq[i]);
            }
          }
          if (!ok) continue;
          const s = seq.length - (seq.length + off) % 7;
          const used = new Set(seq.slice(Math.max(0, s)));
          for (const t of PIECES) if (!used.has(t)) can.add(t);
        }
        return can.size ? [...can] : PIECES.slice();
      }
      function rng(seed) {
        let s = seed >>> 0 || 1;
        return () => {
          s ^= s << 13;
          s >>>= 0;
          s ^= s >>> 17;
          s ^= s << 5;
          s >>>= 0;
          return s / 4294967296;
        };
      }
      let ORI = null;
      function oris() {
        if (ORI) return ORI;
        ORI = [];
        const S = SP2.__shapes(), seen = /* @__PURE__ */ new Set();
        for (const type of PIECES) for (const cells of S[type]) {
          const c = cells.map(([cx, cy]) => [cx, -cy]).sort((a, b) => a[1] - b[1] || a[0] - b[0]), o = c.map(([x, k]) => [x - c[0][0], k - c[0][1]]), key = type + o.join(";");
          if (!seen.has(key)) {
            seen.add(key);
            ORI.push({ type, c: o });
          }
        }
        return ORI;
      }
      function tilings(rem, free, avail, cap, budget) {
        const n = rem.reduce((a, m) => a + popc(m), 0);
        if (!n) return 1;
        const O = oris(), cnt = {}, stack = [], L = rem.length;
        let found = 0, left = budget;
        const order = () => {
          const n2 = stack.length, after = stack.map(() => []);
          for (let a = 0; a < n2; a++) for (let b = 0; b < n2; b++) if (a !== b && stack[a].some(([x, k]) => stack[b].some(([X, K]) => X === x && K > k))) after[a].push(b);
          const st = new Int8Array(n2);
          const loop = (v) => {
            st[v] = 1;
            for (const w of after[v]) {
              if (st[w] === 1 || st[w] === 0 && loop(w)) return true;
            }
            st[v] = 2;
            return false;
          };
          for (let v = 0; v < n2; v++) if (!st[v] && loop(v)) return false;
          return true;
        };
        const rec = () => {
          if (found >= cap || left-- <= 0) return;
          let k = 0;
          while (k < L && !rem[k]) k++;
          if (k >= L) {
            if (order()) found++;
            return;
          }
          const x = 31 - Math.clz32(rem[k] & -rem[k]);
          for (const o of O) {
            if ((cnt[o.type] | 0) >= (avail[o.type] | 0)) continue;
            for (const [ax, ak] of o.c) {
              const cs = o.c.map(([dx, dk]) => [x + dx - ax, k + dk - ak]);
              let ok = true;
              for (const [X, K] of cs) {
                if (X < 0 || X >= W2 || K < 0 || K >= L || !((rem[K] | free[K]) >> X & 1) || (K < k || K === k && X < x) && rem[K] >> X & 1) {
                  ok = false;
                  break;
                }
              }
              if (!ok) continue;
              const was = cs.map(([X, K]) => rem[K] >> X & 1);
              for (const [X, K] of cs) {
                rem[K] &= ~(1 << X);
                free[K] &= ~(1 << X);
              }
              cnt[o.type] = (cnt[o.type] | 0) + 1;
              stack.push(cs);
              rec();
              stack.pop();
              cnt[o.type]--;
              cs.forEach(([X, K], i) => {
                if (was[i]) rem[K] |= 1 << X;
                else free[K] |= 1 << X;
              });
              if (found >= cap) return;
            }
          }
        };
        rec();
        return found;
      }
      let SLOTW = -1, SLOT = null;
      function slotShapes() {
        if (SLOTW === W2 && SLOT) return SLOT;
        const S = SP2.__shapes();
        SLOT = {};
        SLOTW = W2;
        for (const t of ["s", "z", "l", "j", "i"]) {
          SLOT[t] = [];
          for (let r = 0; r < 4; r++) {
            const m = /* @__PURE__ */ new Map();
            let minx = 9, maxx = -9, miny = 9, maxy = -9;
            for (const [cx, cy] of S[t][r]) {
              m.set(cy, (m.get(cy) || 0) | 1 << cx + 3);
              minx = Math.min(minx, cx);
              maxx = Math.max(maxx, cx);
              miny = Math.min(miny, cy);
              maxy = Math.max(maxy, cy);
            }
            const rs = [...m];
            SLOT[t].push({ rows: rs.map(([dy, b]) => [dy, b]), dy: Int8Array.from(rs.map((e) => e[0])), bm: Int32Array.from(rs.map((e) => e[1])), cx: Int8Array.from(S[t][r].map((e) => e[0])), cy: Int8Array.from(S[t][r].map((e) => e[1])), cells: S[t][r].map(([x, y]) => [x, y]), minx, maxx, miny, maxy });
          }
        }
        return SLOT;
      }
      const SLOT_SEEN = new Int32Array(64 * 128);
      let SLOT_STAMP = 0;
      function spinSlotBonus(rows, node, seq, P) {
        const H = rows.length, have = /* @__PURE__ */ new Set(), SL = slotShapes();
        if (node.hold) have.add(node.hold);
        for (let i = node.qi; i < Math.min(seq.length, node.qi + (P.spinLook || 3)); i++) have.add(seq[i]);
        let top = 0;
        while (top < H && !rows[top]) top++;
        const y0 = Math.max(0, top - 3), y1 = Math.min(H, top + 5), covs = [];
        let near = false;
        for (let y = Math.max(1, y0); y < y1; y++) {
          const e = ~rows[y] & FULL;
          let c = e & rows[y - 1];
          while (c) {
            const b = c & -c;
            covs.push(31 - Math.clz32(b), y);
            c ^= b;
          }
          if (e && popc(e) <= 4) near = true;
        }
        if (!covs.length || !near) return 0;
        const fits2 = (sh, x, y) => {
          if (x + sh.minx < 0 || x + sh.maxx >= W2 || y + sh.maxy >= H) return false;
          const dy = sh.dy, bm = sh.bm;
          for (let i = 0; i < dy.length; i++) {
            const yy = y + dy[i];
            if (yy < 0) continue;
            const b = bm[i], m = x >= 3 ? b << x - 3 : b >> 3 - x;
            if (rows[yy] & m) return false;
          }
          return true;
        };
        let best = 0, top1 = 0;
        for (let i = 1; i <= 3; i++) {
          const v = P.spinSlot[i] || 0;
          if (v > top1) top1 = v;
        }
        for (const type of have) {
          const shs = SL[type];
          if (!shs) continue;
          for (let r = 0; r < 4; r++) {
            const sh = shs[r], cxs = sh.cx, cys = sh.cy, dy = sh.dy, bm = sh.bm;
            if (++SLOT_STAMP > 2e9) {
              SLOT_SEEN.fill(0);
              SLOT_STAMP = 1;
            }
            const stamp = SLOT_STAMP;
            for (let k = 0; k < covs.length; k += 2) for (let j = 0; j < cxs.length; j++) {
              const x = covs[k] - cxs[j], y = covs[k + 1] - cys[j], key = (x + 16) * 128 + (y + 16);
              if (key >= 0 && key < SLOT_SEEN.length) {
                if (SLOT_SEEN[key] === stamp) continue;
                SLOT_SEEN[key] = stamp;
              }
              if (!fits2(sh, x, y) || fits2(sh, x, y + 1) || fits2(sh, x, y - 1) || fits2(sh, x - 1, y) || fits2(sh, x + 1, y)) continue;
              let lines = 0;
              for (let i = 0; i < dy.length; i++) {
                const yy = y + dy[i];
                if (yy < 0) continue;
                const b = bm[i], m = x >= 3 ? b << x - 3 : b >> 3 - x;
                if ((rows[yy] | m) === FULL) lines++;
              }
              if (!lines) continue;
              const v = P.spinSlot[Math.min(3, lines)] || 0;
              if (v > best) {
                best = v;
                if (best >= top1) return best;
              }
            }
          }
        }
        return best;
      }
      let TPLS = [];
      function setTemplates(list) {
        const out = [];
        for (const [name, s] of list || []) {
          const r0 = String(s).split("/");
          if (r0.some((r) => r.length !== 10)) continue;
          for (const rr of [r0, r0.map((r) => r.split("").reverse().join(""))]) {
            const h = rr.length, ch = (x, y) => y >= 0 && y < h && x >= 0 && x < 10 ? rr[h - 1 - y][x] : "#";
            const need = [], tc = [], free = /* @__PURE__ */ new Set();
            for (let y = 0; y < h; y++) for (let x = 0; x < 10; x++) {
              const c = ch(x, y);
              if (c === "T") tc.push([x, y]);
              else if (c !== ".") need.push([x, y]);
            }
            if (!tc.length) continue;
            for (const [x, y] of need.concat(tc)) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (ch(x + dx, y + dy) === ".") free.add(x + dx + "," + (y + dy));
            let lines = 0;
            for (const y of new Set(tc.map((c) => c[1]))) {
              let full = true;
              for (let x = 0; x < 10; x++) if (ch(x, y) === ".") full = false;
              if (full) lines++;
            }
            if (lines / Math.max(1, Math.round(tc.length / 4)) < 2) continue;
            out.push({ name, h, need, block: tc.concat([...free].map((k) => k.split(",").map(Number))), lines });
          }
        }
        TPLS = out;
        return out.length;
      }
      function tplTargets(rows, seq, P) {
        if (!TPLS.length || W2 !== 10) return null;
        const H = rows.length, at = (x, y) => y < 0 ? true : y >= H ? false : !!(rows[H - 1 - y] >> x & 1);
        let top = 0;
        for (let y = 0; y < H; y++) if (rows[H - 1 - y]) top = y + 1;
        const room = 4 * Math.min(seq.length, P.tplPieces || 6), found = [], only = P.tplOnly ? new Set(P.tplOnly) : null;
        for (const t of TPLS) {
          if (only && !only.has(t.name)) continue;
          for (let oy = -t.h + 1; oy <= top; oy++) {
            let ok = true;
            for (const [x, y] of t.block) if (at(x, oy + y)) {
              ok = false;
              break;
            }
            if (!ok) continue;
            let have = 0, n = 0;
            for (const [x, y] of t.need) {
              if (oy + y < 0) continue;
              n++;
              if (at(x, oy + y)) have++;
            }
            if (!n || n - have > room || have < n * (P.tplMin ?? 0.5)) continue;
            found.push({ t, oy, have, n, score: t.lines * have / n * (P.tplKeep === t.name ? P.tplKeepW || 3 : 1) });
          }
        }
        found.sort((a, b) => b.score - a.score);
        return found.slice(0, P.tplTop || 4);
      }
      function matchTemplates(rows, frac = 1) {
        if (!TPLS.length) return [];
        const H = rows.length, at = (x, y) => y < 0 ? true : y >= H ? false : !!(rows[H - 1 - y] >> x & 1), best = /* @__PURE__ */ new Map();
        let top = 0;
        for (let y = 0; y < H; y++) if (rows[H - 1 - y]) top = y + 1;
        for (const t of TPLS) {
          for (let oy = -t.h + 1; oy <= top; oy++) {
            let ok = true;
            for (const [x, y] of t.block) if (at(x, oy + y)) {
              ok = false;
              break;
            }
            if (!ok) continue;
            let n = 0, have = 0;
            for (const [x, y] of t.need) {
              if (oy + y < 0) continue;
              n++;
              if (at(x, oy + y)) have++;
            }
            if (n < 8 || have < n * frac) continue;
            const f = have / n;
            if (f > (best.get(t.name) || 0)) best.set(t.name, f);
          }
        }
        const out = [...best].map(([name, f]) => ({ name, frac: f })).sort((a, b) => b.frac - a.frac);
        return frac >= 1 ? out.map((o) => o.name) : out;
      }
      const TROT = [[[0, 0], [-1, 0], [1, 0], [0, -1]], [[0, 0], [0, 1], [0, -1], [-1, 0]], [[0, 0], [0, 1], [0, -1], [1, 0]]];
      function holeSlots(rows, P) {
        const H = rows.length, raw = SP2.__raw && SP2.__raw();
        if (!raw || W2 !== 10) return null;
        const at = (x, y) => x < 0 || x >= 10 || y < 0 ? true : y >= H ? false : !!(rows[H - 1 - y] >> x & 1);
        let top = 0;
        for (let y = 0; y < H; y++) if (rows[H - 1 - y]) top = y + 1;
        if (top < 3) return null;
        const colTop = [];
        for (let x = 0; x < 10; x++) {
          let t = 0;
          for (let y = top - 1; y >= 0; y--) if (at(x, y)) {
            t = y + 1;
            break;
          }
          colTop.push(t);
        }
        const out = [], seen = /* @__PURE__ */ new Set();
        for (let ri = 0; ri < 3; ri++) for (let cy = 0; cy < top; cy++) for (let cx = 0; cx < 10; cx++) {
          const c = TROT[ri].map(([dx, dy]) => [cx + dx, cy + dy]);
          if (c.some(([x, y]) => x < 0 || x > 9 || y < 0 || at(x, y))) continue;
          if (!c.some(([x, y]) => colTop[x] > y + 1)) continue;
          if ([[-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([dx, dy]) => at(cx + dx, cy + dy)).length < 3) continue;
          const ys = [...new Set(c.map((q) => q[1]))];
          if (ys.length < 2) continue;
          const tk = new Set(c.map(([x, y]) => x + "," + y)), need = [];
          let open = 0, ok = true;
          for (const y of ys) for (let x = 0; x < 10; x++) {
            if (tk.has(x + "," + y)) continue;
            need.push([x, y]);
            if (!at(x, y)) {
              open++;
              if (colTop[x] > y + 1) {
                ok = false;
              }
            }
          }
          if (!ok || open > (P.holeOpen || 4)) continue;
          const key = c.map((q) => q.join()).sort().join(";");
          if (seen.has(key)) continue;
          seen.add(key);
          const full = rows.slice();
          for (const [x, y] of need) full[H - 1 - y] |= 1 << x;
          let reach = false;
          for (const q of SP2.placements(full, "t", 4, 19, P.maxTail || 3)) {
            const cs = raw.shapes.t[q.r].map(([a, b]) => q.x + a + "," + (H - 1 - (q.y + b))).sort().join(";");
            if (cs === c.map(([x, y]) => x + "," + y).sort().join(";")) {
              reach = true;
              break;
            }
          }
          if (!reach) continue;
          let have = 0;
          for (const [x, y] of need) if (at(x, y)) have++;
          out.push({ t: { name: "\u7A74\u30B9\u30D4\u30F3 T" + (ys.length === 3 ? "ST" : "SD"), h: 0, lines: ys.length * (P.holeK || 3), block: c, need }, oy: 0, have, n: need.length, score: ys.length * have / need.length });
        }
        out.sort((a, b) => b.score - a.score);
        return out.slice(0, P.holeTop || 2);
      }
      function tplBonus(rows, T, P) {
        const H = rows.length, at = (x, y) => y < 0 ? true : y >= H ? false : !!(rows[H - 1 - y] >> x & 1);
        let best = 0;
        for (const g of T) {
          let ok = true;
          for (const [x, y] of g.t.block) if (at(x, g.oy + y)) {
            ok = false;
            break;
          }
          if (!ok) continue;
          let have = 0;
          for (const [x, y] of g.t.need) if (g.oy + y >= 0 && at(x, g.oy + y)) have++;
          let v = P.tplW * (have - g.have) * g.t.lines / 2;
          if (have >= g.n) v += P.tplDone * g.t.lines;
          if (v > best) best = v;
        }
        return best;
      }
      const KIND_IX = { tspin1: 0, tspin2: 1, tspin3: 2, tmini: 3, allSpin: 4, quad: 5, digQuad: 6, renQuad: 7 };
      const WP = [
        ["backToBack", 0],
        ["b2bStep", 1],
        ["b2bCap", 2],
        ["charging", 3],
        ["surgeKeep", 4],
        ["chargeAt", 5],
        ["chargeMax", 6],
        ["chargeBase", 7],
        ["b2bBreak", 8],
        ["oppRoom", 9],
        ["breakSafe", 10],
        ["atkW", 11],
        ["b2bRoom", 12],
        ["topQuarter", 13],
        ["topHalf", 14],
        ["height", 19],
        ["maxWell", 20],
        ["wellDepth", 21],
        ["quadClean", 32],
        ["rowTrans", 33],
        ["bump", 34],
        ["bumpSq", 35],
        ["cavity", 36],
        ["cavitySq", 37],
        ["overhang", 38],
        ["overhangSq", 39],
        ["covered", 40],
        ["coveredSq", 41],
        ["deadHole", 42],
        ["protectW", 43],
        ["pcAttack", 44],
        ["pcB2B", 45],
        ["tssNoDig", 47],
        ["tMiniAny", 52],
        ["tMini2", 53],
        ["tMiniSolo", 54],
        ["spinLink", 55],
        ["allSpin", 61],
        ["b2bClear", 62],
        ["spinKeep", 63],
        ["comboW", 64],
        ["clear1", 65],
        ["clear2", 66],
        ["clear3", 67],
        ["renQuad", 68],
        ["digOnlySpecial", 69],
        ["digW", 70],
        ["digSpecial", 71],
        ["followW", 73],
        ["banW", 91],
        ["breakRen", 101],
        ["tank", 102],
        ["tankMin", 103],
        ["cancelSpin", 104],
        ["tankSafe", 105],
        ["tankNeed", 106],
        ["tankW", 107],
        ["renSwitch", 108],
        ["simGarbage", 109],
        ["garbageCap", 110],
        ["wastedT", 111],
        ["renT", 112],
        ["renTPlain", 113],
        ["renHoldT", 114],
        ["tStack", 115],
        ["wastedI", 116],
        ["coverGarb", 117],
        ["merge", 118],
        ["spinLook", 124],
        ["openW", 125],
        ["tplW", 126],
        ["tplDone", 127],
        ["maxTail", 128],
        ["speculate", 129],
        ["maxNodes", 130],
        ["maxIters", 131],
        ["seed", 132],
        ["dangerH", 135],
        ["dangerT", 136],
        ["dangerHeight", 137],
        ["gWellOpen", 138],
        ["gWellCov", 139]
      ];
      const WSLOT = /* @__PURE__ */ new Map();
      let WTAB = null;
      const numOf = (v) => v == null ? NaN : typeof v === "boolean" ? v ? 1 : 0 : typeof v === "number" ? v : typeof v === "object" ? 1 : Number(v);
      function wasmOk() {
        const m = root.__butterWasm;
        return !!(m && m.tree_begin);
      }
      function wasmTables(m) {
        const raw = SP2.__raw && SP2.__raw();
        if (!raw) return false;
        const mode = SP2.__mode ? SP2.__mode() : { allow180: true, slam: false };
        const key = raw;
        if (WTAB && WTAB.key === key && WTAB.a === mode.allow180 && WTAB.s === mode.slam) return true;
        const io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
        let k = 0;
        for (const t of PIECES) for (let r = 0; r < 4; r++) for (const [x, y] of raw.shapes[t][r]) {
          io[k++] = x;
          io[k++] = y;
        }
        m.set_cells();
        for (const [set, tab] of [[0, raw.kicks], [1, raw.ikicks || raw.kicks]]) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
          const l = tab && tab[String(a) + String(b)] || [];
          const io2 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
          l.forEach(([x, y], i) => {
            io2[2 * i] = x;
            io2[2 * i + 1] = y;
          });
          m.set_kicks(set, a, b, l.length);
        }
        {
          const io3 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
          let j = 0;
          const c = raw.corner;
          for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) for (let v = 0; v < 4; v++) io3[j++] = c && c[r] && c[r][i] ? c[r][i][v] : 0;
          m.set_corner(c ? 1 : 0);
        }
        m.set_rules(10, mode.allow180 ? 1 : 0, mode.slam ? 1 : 0);
        WTAB = { key, a: mode.allow180, s: mode.slam };
        return true;
      }
      function wasmBegin(m, P, rows0, rootNode, seq, opens, openOn, TPLT, sig) {
        if (!wasmTables(m)) return -1;
        const pf = new Float64Array(m.memory.buffer, m.params_ptr(), 160);
        pf.fill(NaN);
        for (const [k2, i] of WP) pf[i] = numOf(P[k2]);
        for (let i = 0; i < 4; i++) {
          pf[15 + i] = numOf(P.tslot && P.tslot[i]);
          pf[48 + i] = numOf(P.tspin && P.tspin[i]);
          pf[119 + i] = numOf(P.spinSlot && P.spinSlot[i]);
        }
        for (let i = 0; i < 10; i++) pf[22 + i] = numOf(P.wellColumn && P.wellColumn[i]);
        for (let i = 0; i < 5; i++) pf[56 + i] = numOf(P.clear && P.clear[i]);
        pf[46] = P.style === "cc1" ? 1 : 0;
        pf[72] = P.followKind && KIND_IX[P.followKind] != null ? KIND_IX[P.followKind] : -1;
        pf[82] = P.followBias ? 1 : 0;
        pf[100] = P.ban && P.ban.length || P.kindBias ? 1 : 0;
        for (const k2 in KIND_IX) {
          const i = KIND_IX[k2];
          pf[74 + i] = numOf(P.followBias && P.followBias[k2]);
          pf[83 + i] = P.ban && P.ban.includes(k2) ? 1 : 0;
          pf[92 + i] = numOf(P.kindBias && P.kindBias[k2]);
        }
        pf[123] = P.spinSlot ? 1 : 0;
        pf[133] = P.protect ? 1 : 0;
        pf[150] = rootNode.pend;
        pf[151] = openOn ? 1 : 0;
        const io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
        let k = 0;
        for (let y = 0; y < 40; y++) io[k++] = rows0[y];
        io[40] = rootNode.hold ? PIECES.indexOf(rootNode.hold) : -1;
        io[41] = rootNode.b2b;
        io[42] = rootNode.combo;
        io[43] = rootNode.g;
        io[44] = seq.length;
        k = 45;
        for (const t of seq) io[k++] = PIECES.indexOf(t);
        const holes = P.garbageHoles || [];
        io[k++] = holes.length;
        for (const h of holes) io[k++] = h;
        const pr = P.protect || [];
        io[k++] = pr.length;
        for (const v of pr) io[k++] = v;
        const ops = openOn ? opens : [];
        io[k++] = ops.length;
        for (const o of ops) {
          const L = o.rows.length;
          io[k++] = L;
          for (let i = 0; i < L; i++) io[k++] = o.rows[i];
          for (let i = 0; i < L; i++) io[k++] = o.empty[i] || 0;
        }
        const T = TPLT && TPLT.length ? TPLT : [];
        io[k++] = T.length;
        for (const g of T) {
          io[k++] = g.t.lines;
          io[k++] = g.oy;
          io[k++] = g.have;
          io[k++] = g.n;
          io[k++] = g.t.block.length;
          for (const [x, y] of g.t.block) {
            io[k++] = x;
            io[k++] = y;
          }
          io[k++] = g.t.need.length;
          for (const [x, y] of g.t.need) {
            io[k++] = x;
            io[k++] = y;
          }
        }
        let slot = WSLOT.get(P.reuseKey);
        if (slot === void 0) {
          slot = WSLOT.size % 4;
          WSLOT.set(P.reuseKey, slot);
        }
        const last = WSLOT.get(" sig" + slot);
        WSLOT.set(" sig" + slot, sig);
        return { slot, reused: m.tree_begin(slot, P.reuse ? 1 : 0, last === sig ? 1 : 0) };
      }
      function wasmChildren(m, slot) {
        const n = m.tree_children(slot), io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536), ev = new Float64Array(m.memory.buffer, m.out_ptr(), 4096), pf = new Float64Array(m.memory.buffer, m.params_ptr(), 160), out = [];
        for (let i = 0; i < n; i++) {
          const k = i * 49, rows = Array.from(io.subarray(k + 9, k + 49));
          out.push({ move: { x: io[k], y: io[k + 1], r: io[k + 2], type: PIECES[io[k + 3]], hold: !!io[k + 4], spin: io[k + 5] }, dead: !!io[k + 6], rows, eval: ev[2 * i], pend: ev[2 * i + 1] });
        }
        return { list: out, nodes: pf[140], iters: pf[141], depth: pf[142], reused: pf[143] };
      }
      let WTPLS = null, WNAMES = null;
      function wasmTplTargets(m, rows0, seq, P) {
        if (!TPLS.length) return null;
        if (WTPLS !== TPLS) {
          let n = 1;
          for (const t of TPLS) n += 4 + 2 * t.block.length + 2 * t.need.length;
          const ptr = m.big_ptr(n), io2 = new Int32Array(m.memory.buffer, ptr, n);
          let k2 = 0;
          io2[k2++] = TPLS.length;
          for (const t of TPLS) {
            io2[k2++] = t.h;
            io2[k2++] = t.lines;
            io2[k2++] = t.block.length;
            for (const [x, y] of t.block) {
              io2[k2++] = x;
              io2[k2++] = y;
            }
            io2[k2++] = t.need.length;
            for (const [x, y] of t.need) {
              io2[k2++] = x;
              io2[k2++] = y;
            }
          }
          m.set_templates();
          WNAMES = /* @__PURE__ */ new Map();
          const io22 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
          TPLS.forEach((t, i) => {
            if (!WNAMES.has(t.name)) WNAMES.set(t.name, WNAMES.size);
            io22[i] = WNAMES.get(t.name);
          });
          m.set_template_names(TPLS.length);
          WTPLS = TPLS;
        }
        const io = new Int32Array(m.memory.buffer, m.io_ptr(), 65536);
        for (let y = 0; y < 40; y++) io[y] = rows0[y];
        const only = P.tplOnly ? new Set(P.tplOnly) : null;
        TPLS.forEach((t, i) => {
          io[40 + i] = only && !only.has(t.name) ? 0 : 1;
        });
        const pf = new Float64Array(m.memory.buffer, m.params_ptr(), 160);
        pf[152] = numOf(P.tplPieces);
        pf[153] = P.tplMin == null ? NaN : P.tplMin;
        pf[154] = numOf(P.tplKeepW);
        const keep = P.tplKeep != null && WNAMES.has(P.tplKeep) ? WNAMES.get(P.tplKeep) : -1;
        const k = m.tpl_targets(seq.length, keep, P.tplTop || 4), io3 = new Int32Array(m.memory.buffer, m.io_ptr(), 65536), sc = new Float64Array(m.memory.buffer, m.out_ptr(), 4096), out = [];
        for (let i = 0; i < k; i++) out.push({ t: TPLS[io3[i * 4]], oy: io3[i * 4 + 1], have: io3[i * 4 + 2], n: io3[i * 4 + 3], score: sc[i] });
        return out;
      }
      const REUSE = /* @__PURE__ */ new Map();
      function sameRows(a, b) {
        if (a.length !== b.length) return false;
        for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
      }
      function create(engine, state, options = {}) {
        const P = { ...DEFAULTS, ...root.__treePlannerParams || {}, ...options };
        if (!SP2.load(engine, String(P.kickset || "SRS+"))) return null;
        if (SP2.useRules) SP2.useRules({ allow180: P.allow180 !== false, slam: !!P.slam });
        {
          const w = SP2.setWidth ? SP2.setWidth(state.board[0]?.length || 10) : 10;
          if (w !== W2) {
            W2 = w;
            FULL = (1 << W2) - 1;
          }
          if (W2 !== 10) P.openers = null;
        }
        const H = state.board.length, rows0 = new Array(H);
        for (let y = 0; y < H; y++) {
          let m = 0;
          for (let x = 0; x < W2; x++) if (state.board[y][x] !== null) m |= 1 << x;
          rows0[y] = m;
        }
        const seq = [String(state.falling).toLowerCase(), ...(state.queue || []).map((t) => String(t).toLowerCase())].filter((t) => PIECES.includes(t));
        const holdOk = state.holdAllowed !== false, rand = rng(P.seed), holes = (P.garbageHoles || []).slice();
        const g0 = Math.max(0, Number(P.gRows) || 0);
        let rootNode = {
          rows: rows0,
          hold: state.hold ? String(state.hold).toLowerCase() : null,
          qi: 0,
          b2b: Math.max(0, state.b2b | 0),
          combo: Math.max(0, state.combo | 0),
          pend: Math.max(0, Number(P.incoming) || 0),
          g: g0,
          gi: 0,
          acc: 0,
          eval: 0,
          children: null,
          spec: null,
          depth: 0
        };
        let rootCells = 0;
        for (const m of rows0) if (m) rootCells += popc(m);
        const TPLT0 = P.tplW ? W2 === 10 && H === 40 && !P.noWasm && wasmOk() ? wasmTplTargets(root.__butterWasm, rows0, seq, P) : tplTargets(rows0, seq, P) : null;
        const HSL = P.tplW && P.holeSlot ? holeSlots(rows0, P) : null;
        const TPLT = HSL && HSL.length ? (TPLT0 || []).concat(HSL) : TPLT0;
        const opens = (P.openers || []).map((o) => {
          const rows = o.rows || o;
          return { rows, empty: o.empty || rows.map(() => 0), book: o.book || null, n: o.n || 1 };
        }).filter(() => P.openLive !== void 0 ? !!P.openLive : !g0), openOn = opens.length > 0;
        const seen = /* @__PURE__ */ new Map();
        let nodes = 0, done = false, spent = 0, best = null, maxDepth = 0, iters = 0;
        const pieceAt = (i, extra) => i < seq.length ? seq[i] : extra;
        const sig = JSON.stringify([openOn, P.followKind, P.followBias, P.protect, P.kindBias, P.ban, P.style, P.tank, P.tankSafe, P.charging]);
        let reused = 0;
        const WM = !P.noWasm && wasmOk() && W2 === 10 && H === 40 ? root.__butterWasm : null;
        let WS = null;
        if (WM) {
          const b = wasmBegin(WM, P, rows0, rootNode, seq, opens, openOn, TPLT, sig);
          if (b && b !== -1) WS = b;
        }
        if (P.reuse && !WS) {
          const prev = REUSE.get(P.reuseKey);
          REUSE.delete(P.reuseKey);
          if (prev && prev.sig === sig && prev.root.children) for (const c of prev.root.children) {
            if (c.dead || c.hold !== rootNode.hold || c.b2b !== rootNode.b2b || c.combo !== rootNode.combo || c.pend !== rootNode.pend || !sameRows(c.rows, rows0)) continue;
            const left = prev.seq.slice(c.qi);
            let ok = left.length <= seq.length;
            for (let i = 0; ok && i < left.length; i++) if (left[i] !== seq[i]) ok = false;
            if (!ok) continue;
            const shift = c.qi, walk = (n, mv) => {
              n.qi -= shift;
              n.depth--;
              if (n.depth === 1) mv = n.own;
              n.move = mv;
              if (n.spec && n.qi < seq.length) {
                n.children = n.spec[seq[n.qi]] || null;
                n.spec = null;
              }
              let k = 0;
              if (n.children) for (const ch of n.children) {
                walk(ch, mv);
                k++;
              }
              if (n.spec) for (const t in n.spec) for (const ch of n.spec[t]) walk(ch, mv);
              if (n.children && n.children.length) n.children.sort((a, b) => b.eval - a.eval);
              if (n.spec) for (const t in n.spec) n.spec[t].sort((a, b) => b.eval - a.eval);
              if (n.children || n.spec) n.eval = score(n);
              reused++;
            };
            walk(c, null);
            c.depth = 0;
            c.move = void 0;
            c.parent = null;
            rootNode = c;
            break;
          }
          if (root.__reuseDbg && prev) {
            const why = !reused && prev.root.children ? prev.root.children.map((c) => sameRows(c.rows, rows0) ? c.hold !== rootNode.hold ? "hold" : c.b2b !== rootNode.b2b ? "b2b" : c.combo !== rootNode.combo ? "combo" : c.pend !== rootNode.pend ? "pend" : "seq" : null).find(Boolean) || "board" : null;
            root.__reuseDbg(reused ? "ok" : prev.sig !== sig ? "sig" : why);
          }
        }
        function expandWith(node, cur, next) {
          const out2 = [];
          const opts = [[cur, node.hold, 1, false]];
          if (holdOk) {
            if (node.hold && node.hold !== cur) opts.push([node.hold, cur, 1, true]);
            else if (!node.hold && next) opts.push([next, cur, 2, true]);
          }
          for (const [type, hold, adv, held] of opts) {
            for (const p of SP2.placements(node.rows, type, 4, 19, P.maxTail)) {
              const r = lock(node.rows, type, p, node.g);
              const c = child(node, type, p, r, hold, adv, held);
              nodes++;
              if (c) out2.push(c);
            }
          }
          return out2;
        }
        function child(node, type, p, r, hold, adv, held) {
          let rew = 0;
          if (P.protect && !r.lines) {
            const H2 = r.rows.length;
            for (let k = 0; k < P.protect.length; k++) if (r.rows[H2 - 1 - k] & P.protect[k]) {
              rew -= P.protectW;
              break;
            }
          }
          let b2b = node.b2b, combo = node.combo, pend = node.pend, g = node.g - r.dug, rows = r.rows, gi = node.gi, brk = !!node.brk;
          const fullT = type === "t" && p.spin === 2;
          if (r.lines) {
            combo++;
            const special = p.spin || r.lines === 4;
            let atk = SP2.attackOf(type, p.spin, r.lines, b2b, combo);
            if (!special && b2b > 0) {
              if (P.charging && b2b > P.chargeAt) atk += b2b - P.chargeAt + P.chargeBase;
              b2b = 0;
            }
            if (special) b2b++;
            let pc = true;
            for (let y = 0; y < rows.length; y++) if (rows[y]) {
              pc = false;
              break;
            }
            if (pc) {
              atk += P.pcAttack;
              b2b += P.pcB2B;
            }
            if (P.style === "cc1") {
              const b2bBefore = node.b2b, rew0 = rew;
              if (fullT) rew += r.lines === 1 && P.tssNoDig != null && !r.dug ? P.tssNoDig : P.tspin[Math.min(3, r.lines)];
              else if (type === "t" && p.spin === 1) {
                if (P.tMiniAny != null) {
                  if (!(P.tMini2 && r.lines >= 2)) rew += P.tMiniAny;
                } else if (combo < 2) rew += P.tMiniSolo;
              } else if (p.spin && P.spinLink != null) rew += P.spinLink;
              else {
                rew += P.clear[Math.min(4, r.lines)];
                if (p.spin) rew += P.allSpin;
              }
              if (special && b2bBefore > 0) rew += P.b2bClear;
              if (p.spin && type !== "t" && b2bBefore > 0 && P.spinKeep) rew += P.spinKeep;
              if (p.spin && type !== "t") {
                const cap = 0.5 * P.tspin[2], got = rew - rew0;
                if (got > cap) rew -= got - cap;
              }
              rew += P.comboW * COMBO_G[Math.min(11, combo - 1)];
              if (pc) rew += P.atkW * P.pcAttack;
              if (!special && b2bBefore > P.chargeAt && P.charging) rew += P.atkW * (b2bBefore - P.chargeAt + P.chargeBase);
            } else {
              rew += P.atkW * atk;
              if (!p.spin && r.lines < 4 && combo < 2) rew += [0, P.clear1, P.clear2, P.clear3][r.lines];
              if (type === "t" && p.spin === 1 && combo < 2) rew += P.tMiniSolo;
            }
            if (r.lines === 4 && combo >= 2 && node.g > 0) rew += P.renQuad;
            if (!(P.digOnlySpecial && node.b2b > 0 && !(p.spin || r.lines === 4))) rew += P.digW * r.dug;
            if (P.digSpecial && r.dug && (p.spin || r.lines === 4)) rew += P.digSpecial * r.dug;
            if (P.followKind && kindOf(type, p.spin, r.lines, r.dug, combo, node.g) === P.followKind) rew += P.followW;
            if (P.followBias) {
              const k = kindOf(type, p.spin, r.lines, r.dug, combo, node.g);
              if (k && P.followBias[k]) rew += P.followW * P.followBias[k];
            }
            if (P.ban && P.ban.length || P.kindBias) {
              const k = kindOf(type, p.spin, r.lines, r.dug, combo, node.g);
              if (k) {
                if (P.ban && P.ban.includes(k)) rew -= P.banW;
                if (P.kindBias && P.kindBias[k]) rew += P.kindBias[k];
              }
            }
            if (P.b2bBreak && r.lines) {
              const special2 = p.spin || r.lines === 4;
              const kills = P.oppRoom != null && P.charging && node.b2b > P.chargeAt && node.b2b - P.chargeAt + P.chargeBase >= P.oppRoom;
              let t0 = node._top;
              if (t0 === void 0) {
                t0 = 0;
                const h0 = heightsOf(node.rows);
                for (let x = 0; x < W2; x++) if (h0[x] > t0) t0 = h0[x];
                node._top = t0;
              }
              const danger = t0 + node.pend >= P.breakSafe;
              if ((kills || danger) && !special2 && node.b2b > P.chargeAt && P.charging) rew += 3e3 * Math.max(0, 1 - 0.3 * node.depth);
              if (!special2 && node.b2b > 0 && !kills && !danger) {
                rew -= P.b2bBreak;
                brk = true;
              }
              if (brk && (combo >= P.breakRen || r.lines === 4 && combo >= 2)) {
                rew += P.b2bBreak;
                brk = false;
              }
            }
            if (P.tank && pend > 0 && atk > 0 && !(P.tankMin && node.combo >= 2)) {
              const h = heightsOf(rows);
              let top = 0;
              for (let x = 0; x < W2; x++) if (h[x] > top) top = h[x];
              if (P.tankMin && pend < P.tankMin) {
                if (P.cancelSpin && p.spin && type !== "t") rew += P.cancelSpin * Math.min(pend, atk);
              } else if (top + pend <= P.tankSafe && (!P.tankNeed || b2b >= 2 || findTslot(rows, h))) rew -= P.tankW * Math.min(pend, atk);
            }
            pend = Math.max(0, pend - atk);
          } else {
            if (P.renSwitch && node.combo >= 2) {
              const s = findTslot(rows, heightsOf(rows));
              if (s && s.lines >= 2) {
                const ts = SP2.attackOf("t", 2, s.lines, b2b, 1), last = SP2.attackOf("i", 0, 1, 0, node.combo + 1);
                if (ts > last) rew += P.renSwitch * (ts - last);
              }
            }
            combo = 0;
            brk = false;
            if (P.simGarbage && pend > 0) {
              const n2 = Math.min(pend, P.garbageCap) | 0;
              if (n2 > 0) {
                const hc = holes[gi] ?? wellOf(rows);
                gi++;
                rows = addGarbage(rows, n2, hc);
                pend -= n2;
                g += n2;
              }
            }
          }
          if (type === "t" && !(fullT && r.lines) && !(r.lines && combo >= 2)) rew += P.wastedT;
          if (P.renT || P.renTPlain || P.renHoldT) {
            if (r.lines && combo >= 2) {
              if (fullT && P.renT) rew += P.renT;
              else if (type === "t" && !p.spin && P.renTPlain) rew += P.renTPlain;
            }
            if (!r.lines && node.combo >= 2 && hold === "t" && P.renHoldT) rew += P.renHoldT;
          }
          if (node.combo < 2) {
            if (!r.lines && type === "t" && P.tStack) rew += P.tStack;
            if (type === "i" && P.wastedI && !(r.lines === 4 || p.spin && r.lines)) rew += P.wastedI;
          }
          if (P.coverGarb && g > 0) {
            const cov = (rs, gg) => {
              const H2 = rs.length, t = H2 - gg;
              if (t <= 0 || t >= H2) return 0;
              const hc = ~rs[t] & (1 << W2) - 1;
              if (!hc) return 0;
              for (let y = 0; y < t; y++) if (rs[y] & hc) return 1;
              return 0;
            };
            if (cov(rows, g) && !cov(node.rows, node.g)) rew += P.coverGarb;
          }
          const qi = node.qi + adv;
          const n = {
            rows,
            hold,
            qi,
            b2b,
            combo,
            pend,
            g,
            gi,
            brk,
            acc: node.acc + rew,
            eval: 0,
            children: null,
            spec: null,
            parent: node,
            depth: node.depth + 1,
            own: { x: p.x, y: p.y, r: p.r, type, hold: held, spin: p.spin },
            dead: rows[0] !== 0 || rows[1] !== 0
          };
          n.move = node.depth === 0 ? n.own : node.move;
          if (P.merge) {
            let h1 = 2166136261, h2 = qi * 31 + b2b * 7 + combo * 3 + pend * 131 + (hold ? hold.charCodeAt(0) : 0);
            for (let y = 0; y < rows.length; y++) {
              const v = rows[y];
              if (!v) continue;
              h1 = Math.imul(h1 ^ v ^ y << 10, 16777619);
              h2 = h2 * 33 + v + y | 0;
            }
            const k = h1 + ":" + h2, prev = seen.get(k);
            if (prev !== void 0 && prev >= n.acc) return null;
            seen.set(k, n.acc);
          }
          n.tAhead = seq.indexOf("t", qi) >= 0;
          n.eval = n.dead ? -1e9 : n.acc + boardValue(rows, n, P) + (openOn && !g ? openBonus(rows) : 0) + (TPLT && TPLT.length ? tplBonus(rows, TPLT, P) : 0) + (P.spinSlot ? spinSlotBonus(rows, n, seq, P) : 0);
          return n;
        }
        function openBonus(rows) {
          let best2 = Infinity;
          const H2 = rows.length;
          for (const o of opens) {
            const t = o.rows;
            let s = 0;
            for (let k = 0; k < t.length && k < H2; k++) s += popc(t[k] & ~rows[H2 - 1 - k]) + popc(o.empty[k] & rows[H2 - 1 - k]);
            if (s < best2) best2 = s;
          }
          return -P.openW * best2 / 4;
        }
        function wellOf(rows) {
          const h = heightsOf(rows);
          let w = 0;
          for (let x = 1; x < W2; x++) if (h[x] <= h[w]) w = x;
          return w;
        }
        function expand(node) {
          const cur = pieceAt(node.qi, null);
          if (cur) {
            node.children = expandWith(node, cur, pieceAt(node.qi + 1, null));
            node.children.sort((a, b) => b.eval - a.eval);
            return;
          }
          if (!P.speculate) {
            node.children = [];
            return;
          }
          const known = seq.slice(0, node.qi);
          node.spec = {};
          for (const t of nextPossible(known.length ? known : seq)) {
            const l = expandWith(node, t, null);
            l.sort((a, b) => b.eval - a.eval);
            node.spec[t] = l;
          }
          node.children = [];
        }
        function score(node) {
          if (node.spec) {
            const ks = Object.keys(node.spec);
            let s = 0, n = 0;
            for (const k of ks) {
              const l = node.spec[k];
              if (l.length) {
                s += l[0].eval;
                n++;
              }
            }
            return n ? s / n : -1e9;
          }
          if (node.children && node.children.length) return node.children[0].eval;
          return node.eval;
        }
        function pick(list) {
          let tot = 0;
          const k = Math.min(list.length, 8);
          for (let i = 0; i < k; i++) tot += 1 / ((i + 1) * (i + 1));
          let r = rand() * tot;
          for (let i = 0; i < k; i++) {
            r -= 1 / ((i + 1) * (i + 1));
            if (r <= 0) return list[i];
          }
          return list[0];
        }
        function iterate() {
          let node = rootNode;
          const path = [node];
          while (true) {
            if (node.spec) {
              const ks = Object.keys(node.spec).filter((k) => node.spec[k].length);
              if (!ks.length) break;
              node = pick(node.spec[ks[rand() * ks.length | 0]]);
            } else if (node.children && node.children.length) node = pick(node.children.filter((c) => !c.dead).length ? node.children : node.children);
            else if (node.children) break;
            else {
              expand(node);
              break;
            }
            path.push(node);
            if (node.dead) break;
          }
          iters++;
          if (node.depth > maxDepth) maxDepth = node.depth;
          for (let i = path.length - 1; i >= 0; i--) {
            const n = path[i];
            if (n.children && (n.children.length || n.spec)) {
              if (n.spec) for (const k in n.spec) n.spec[k].sort((a, b) => b.eval - a.eval);
              else n.children.sort((a, b) => b.eval - a.eval);
              n.eval = score(n);
            }
          }
          return path.length === 1 && rootNode.children && !rootNode.children.length;
        }
        function openPlan(list) {
          if (!openOn) return null;
          const H2 = rows0.length, D0 = rootCells / 4 + (rootNode.hold ? 1 : 0);
          const tEnd = Math.min(performance.now() + P.openMs, hardEnd);
          const better = (a, b) => a.ok !== b.ok ? a.ok > b.ok : a.g !== b.g ? a.g > b.g : a.ways > b.ways;
          let best2 = null;
          for (const o of opens) {
            const t = o.rows, e = o.empty, L = t.length;
            const bad = (rows) => {
              for (let k = 0; k < e.length; k++) if (rows[H2 - 1 - k] & e[k]) return true;
              return false;
            };
            const need = (rows) => {
              let c = 0;
              for (let k = 0; k < L; k++) c += popc(t[k] & ~rows[H2 - 1 - k]);
              return c;
            };
            if (bad(rows0) || !need(rows0)) continue;
            const blocked = (rows) => {
              const top = new Int8Array(W2).fill(-1);
              for (let x = 0; x < W2; x++) for (let k = H2 - 1; k >= 0; k--) if (rows[H2 - 1 - k] >> x & 1) {
                top[x] = k;
                break;
              }
              let c = 0;
              for (let k = 0; k < L; k++) {
                const row = rows[H2 - 1 - k];
                for (let x = 0; x < W2; x++) {
                  if (!(t[k] >> x & 1) || row >> x & 1 || top[x] < k) continue;
                  let ok = false;
                  for (const dir of [-1, 1]) for (let s = 1, X = x + dir; s <= 3 && X >= 0 && X < W2 && !(row >> X & 1); s++, X += dir) if (top[X] < k) {
                    ok = true;
                    break;
                  }
                  if (!ok) c++;
                }
              }
              return c;
            };
            const memo = /* @__PURE__ */ new Map(), tmemo = /* @__PURE__ */ new Map();
            let budget = P.openBudget;
            const leaf = (rows, hold, qi) => {
              const left = seq.slice(qi), key = rows.join(",") + "|" + hold + "|" + left.join("");
              let w = tmemo.get(key);
              if (w === void 0) {
                const rem = [], free = [];
                for (let k = 0; k < L + 1; k++) {
                  const b = rows[H2 - 1 - k] || 0, tk = t[k] || 0;
                  rem.push(tk & ~b);
                  free.push(FULL & ~tk & ~(e[k] || 0) & ~b);
                }
                const n = Math.ceil(rem.reduce((a, m) => a + popc(m), 0) / 4) + 2, avail = {};
                for (const x of left) avail[x] = (avail[x] || 0) + 1;
                if (hold) avail[hold] = (avail[hold] || 0) + 1;
                const gl = D0 + seq.length - 1, B = Math.floor(gl / 7), inB = /* @__PURE__ */ new Set();
                for (let j = 0; j < seq.length; j++) if (Math.floor((D0 + j) / 7) === B) inB.add(seq[j]);
                const restN = 6 - gl % 7;
                if (restN > 0) {
                  for (const x of PIECES) if (!inB.has(x)) avail[x] = (avail[x] || 0) + 1;
                }
                const bags = Math.max(0, Math.ceil((n - left.length - (hold ? 1 : 0) - restN) / 7));
                if (bags) for (const x of PIECES) avail[x] = (avail[x] || 0) + bags;
                avail.t = 0;
                w = performance.now() > tEnd ? 0 : tilings(rem, free, avail, 4, 400);
                tmemo.set(key, w);
              }
              return { ok: w > 0 ? 1 : 0, g: 0, ways: w };
            };
            const tKeep = !(rootNode.hold === "t" && seq[0] === "t");
            const tall = (rows) => {
              for (let k = L + 1; k < H2; k++) if (rows[H2 - 1 - k]) return true;
              return false;
            };
            const okMove = (rows, type, p) => {
              const r = lock(rows, type, p, 0);
              if (r.lines || bad(r.rows) || tall(r.rows)) return null;
              if (type === "t" && tKeep) return null;
              if (blocked(r.rows) > blocked(rows)) return null;
              return r;
            };
            const dfs = (rows, hold, qi) => {
              const cur = qi < P.openDepth ? seq[qi] : null;
              if (!cur || budget-- <= 0 || performance.now() > tEnd) return leaf(rows, hold, qi);
              const key = rows.join(",") + "|" + hold + "|" + qi;
              if (memo.has(key)) return memo.get(key);
              let out2 = leaf(rows, hold, qi);
              const opts = [[cur, hold, qi + 1]];
              if (holdOk) {
                if (hold && hold !== cur) opts.push([hold, cur, qi + 1]);
                else if (!hold && seq[qi + 1]) opts.push([seq[qi + 1], cur, qi + 2]);
              }
              const n02 = need(rows);
              for (const [type, h2, q2] of opts) for (const p of SP2.placements(rows, type, 4, 19, P.maxTail)) {
                const r = okMove(rows, type, p);
                if (!r) continue;
                const sub = dfs(r.rows, h2, q2), v = { ok: sub.ok, g: sub.g + n02 - need(r.rows), ways: sub.ways };
                if (better(v, out2)) out2 = v;
              }
              memo.set(key, out2);
              return out2;
            };
            const n0 = need(rows0);
            for (const c of list) {
              if (c.dead) continue;
              if (performance.now() > tEnd) break;
              const m = c.move;
              const r = okMove(rows0, m.type, m);
              if (!r) continue;
              const h2 = m.hold ? rootNode.hold ? seq[0] : seq[0] : rootNode.hold, q2 = m.hold && !rootNode.hold ? 2 : 1;
              const sub = dfs(r.rows, h2, q2), v = { ok: sub.ok, g: sub.g + n0 - need(r.rows), ways: sub.ways, c };
              if (v.ok && (!best2 || better(v, best2))) best2 = v;
            }
          }
          if (root.__openDbg) root.__openDbg(best2 && { g: best2.g, ways: best2.ways, type: best2.c.move.type }, rootCells);
          return best2 ? best2.c : null;
        }
        function bookPlan(list) {
          if (!openOn) return null;
          const H2 = rows0.length, S = SP2.__shapes();
          let doneAny = false;
          const picks = [];
          const tEnd = Math.min(performance.now() + P.openMs, hardEnd);
          const sq = seq.slice();
          {
            const D0 = Math.round(rootCells / 4) + (rootNode.hold ? 1 : 0), at = (D0 + sq.length) % 7;
            if (at === 6) {
              const inB = new Set(sq.slice(sq.length - 6));
              const left = PIECES.filter((t) => !inB.has(t));
              if (left.length === 1) sq.push(left[0]);
            }
          }
          for (const o of opens) {
            const B = o.book;
            if (!B || !B.length) continue;
            const e = o.empty, L = o.rows.length;
            const rb = new Array(L + 6);
            for (let k = 0; k < L + 6; k++) rb[k] = rows0[H2 - 1 - k] || 0;
            let bad = false;
            for (let k = 0; k < e.length; k++) if (rb[k] & e[k]) {
              bad = true;
              break;
            }
            if (bad) continue;
            let done2 = 0;
            for (let i = 0; i < B.length && !bad; i++) {
              let f = 0;
              for (const [x, k] of B[i].c) if (rb[k] >> x & 1) f++;
              if (f === 4) done2 |= 1 << i;
              else if (f) bad = true;
            }
            if (bad) continue;
            if (done2 === (1 << B.length) - 1) {
              doneAny = true;
              continue;
            }
            const dep = B.map((q, i) => {
              let m = 0;
              B.forEach((r, j) => {
                if (j !== i && q.c.some(([x, k]) => r.c.some(([X, K]) => X === x && K < k))) m |= 1 << j;
              });
              return m;
            });
            const rmemo = /* @__PURE__ */ new Map();
            const reach = (rows, i) => {
              const key = i + "|" + rows.join(",");
              let v = rmemo.get(key);
              if (v !== void 0) return v;
              if (performance.now() > tEnd) return false;
              const full = new Array(H2).fill(0);
              for (let k = 0; k < rows.length; k++) full[H2 - 1 - k] = rows[k];
              v = false;
              for (const q of SP2.placements(full, B[i].t, 4, 19, P.maxTail)) {
                const cs = S[B[i].t][q.r];
                if (B[i].c.every(([x, k]) => cs.some(([cx, cy]) => q.x + cx === x && H2 - 1 - (q.y + cy) === k))) {
                  v = true;
                  break;
                }
              }
              rmemo.set(key, v);
              return v;
            };
            const fits2 = (rows, i) => {
              let sup = false, drop = true;
              for (const [x, k] of B[i].c) {
                if (rows[k] >> x & 1) return 0;
                if (k === 0 || rows[k - 1] >> x & 1) sup = true;
                if (drop) {
                  for (let K = k + 1; K < rows.length; K++) if (rows[K] >> x & 1) {
                    drop = false;
                    break;
                  }
                }
              }
              return !sup ? 0 : drop ? 2 : 1;
            };
            const can = (rows, dn, i) => {
              if (dn >> i & 1) return false;
              const f = fits2(rows, i);
              if (!f || f === 1 && !reach(rows, i)) return false;
              if ((dep[i] & ~dn) !== 0) {
                const n = put(rows, i);
                for (let j = 0; j < B.length; j++) if (dep[i] >> j & 1 && !(dn >> j & 1)) {
                  const g = fits2(n, j);
                  if (g === 1 && !reach(n, j)) return false;
                }
              }
              return true;
            };
            const put = (rows, i) => {
              const n = rows.slice();
              for (const [x, k] of B[i].c) n[k] |= 1 << x;
              return n;
            };
            const memo = /* @__PURE__ */ new Map();
            const dfs = (rows, dn, hold, qi) => {
              const cur = sq[qi];
              if (!cur) return 0;
              const key = dn + "|" + hold + "|" + qi;
              if (memo.has(key)) return memo.get(key);
              if (performance.now() > hardEnd) return 0;
              let best3 = 0;
              const opts = [[cur, hold, qi + 1]];
              if (holdOk) {
                if (hold && hold !== cur) opts.push([hold, cur, qi + 1]);
                else if (!hold && sq[qi + 1]) opts.push([sq[qi + 1], cur, qi + 2]);
              }
              for (const [type, h2, q2] of opts) {
                let placed = false;
                for (let i = 0; i < B.length; i++) if (B[i].t === type && can(rows, dn, i)) {
                  placed = true;
                  const v = 1 + dfs(put(rows, i), dn | 1 << i, h2, q2);
                  if (v > best3) best3 = v;
                }
                if (!placed && (type !== "t" || h2 === "t")) {
                  const v = dfs(rows, dn, h2, q2) - 0.01;
                  if (v > best3) best3 = v;
                }
              }
              memo.set(key, best3);
              return best3;
            };
            const rem = new Array(L + 6).fill(0);
            for (let i = 0; i < B.length; i++) if (!(done2 >> i & 1)) for (const [x, k] of B[i].c) rem[k] |= 1 << x;
            const tKeep = !(rootNode.hold === "t" && seq[0] === "t");
            let best2 = null;
            const DBG = root.__bookDbg ? { cover: 0, slot: 0, tall: 0, over: 0, tk: 0, dep: 0, lines: 0, free: 0 } : null;
            for (const c of list) {
              if (c.dead) continue;
              if (best2 && performance.now() > tEnd || performance.now() > hardEnd) break;
              const m = c.move, cells = S[m.type][m.r].map(([cx, cy]) => [m.x + cx, H2 - 1 - (m.y + cy)]);
              if (cells.some(([x, k]) => k < 0 || k >= L + 6)) continue;
              const r = lock(rows0, m.type, m, 0);
              if (r.lines) continue;
              const h2 = m.hold ? seq[0] : rootNode.hold, q2 = m.hold && !rootNode.hold ? 2 : 1;
              let bi = -1;
              for (let i = 0; i < B.length; i++) if (!(done2 >> i & 1) && B[i].t === m.type && B[i].c.every(([x, k]) => cells.some(([X, K]) => X === x && K === k))) {
                bi = i;
                break;
              }
              let v;
              if (bi >= 0) {
                if (!can(rb, done2, bi)) continue;
                v = 1 + dfs(put(rb, bi), done2 | 1 << bi, h2, q2) + (m.type === "t" ? 5e-3 : 0) + (m.hold ? 0 : 1e-3);
              } else {
                if (m.type === "t" && tKeep) {
                  if (DBG) DBG.tk++;
                  continue;
                }
                let ok = true;
                for (const [x, k] of cells) {
                  if (rem[k] >> x & 1 || (e[k] || 0) >> x & 1 || k > L + 3) {
                    ok = false;
                    if (DBG) DBG[rem[k] >> x & 1 ? "cover" : (e[k] || 0) >> x & 1 ? "slot" : "tall"]++;
                    break;
                  }
                  for (let K = 0; K < k; K++) if (rem[K] >> x & 1) {
                    ok = false;
                    if (DBG) DBG.over++;
                    break;
                  }
                  if (!ok) break;
                }
                if (ok) for (const [x, k] of cells) {
                  if (k > 0 && k <= L && !(rb[k - 1] >> x & 1) && !cells.some(([X, K]) => X === x && K === k - 1)) {
                    ok = false;
                    if (DBG) DBG.hole = (DBG.hole | 0) + 1;
                    break;
                  }
                  for (let K = k - 1; K >= 0 && !(rb[K] >> x & 1); K--) if ((e[K] || 0) >> x & 1) {
                    ok = false;
                    if (DBG) DBG.mouth = (DBG.mouth | 0) + 1;
                    break;
                  }
                  if (!ok) break;
                }
                if (!ok) continue;
                const n = rb.slice();
                for (const [x, k] of cells) n[k] |= 1 << x;
                v = dfs(n, done2, h2, q2) - 0.01;
                if (DBG) {
                  DBG.free++;
                  DBG.fv = v;
                }
              }
              if (!best2 || v > best2.v + 1e-9) best2 = { v, c, book: bi >= 0 };
            }
            if (root.__bookDbg) root.__bookDbg({ done: done2.toString(2), best: best2 && { v: best2.v, book: best2.book, t: best2.c.move.type }, why: DBG, list: list.length, seq: seq.join(""), hold: rootNode.hold });
            if (best2 && best2.v > 0) picks.push({ ...best2, o });
          }
          if (!picks.length) return doneAny ? { done: true } : null;
          const top = Math.max(...picks.map((p) => p.v)), near = picks.filter((p) => p.v >= top - 0.5);
          let pick2 = near[0];
          if (near.length > 1) {
            let tot = near.reduce((a, p) => a + p.o.n, 0), r = Math.random() * tot;
            for (const p of near) {
              r -= p.o.n;
              if (r <= 0) {
                pick2 = p;
                break;
              }
            }
          }
          if (root.__openDbg) root.__openDbg({ book: pick2.book, v: pick2.v, type: pick2.c.move.type }, rootCells);
          return { c: pick2.c };
        }
        let hardEnd = 0;
        function wsync() {
          if (!WS) return;
          if (P.reuse) WM.tree_keep(WS.slot);
          const c = wasmChildren(WM, WS.slot);
          rootNode.children = c.list;
          nodes = c.nodes;
          iters = c.iters;
          maxDepth = c.depth;
          reused = c.reused;
        }
        function result() {
          if (WS) wsync();
          else if (P.reuse) REUSE.set(P.reuseKey, { root: rootNode, seq, sig });
          const list = rootNode.children || [];
          if (!list.length) return null;
          hardEnd = performance.now() + 2 * P.openMs;
          const bp = bookPlan(list);
          if (bp && bp.c) return out(bp.c);
          const op = bp && bp.done ? null : openPlan(list);
          if (op) return out(op);
          const inc = Math.max(0, Number(P.incoming) || 0);
          const pickList = [];
          for (const c2 of list) {
            if (c2.dead) continue;
            if (inc) {
              const h = heightsOf(c2.rows);
              if (!(h[3] + c2.pend <= 20 && h[4] + c2.pend <= 20 && h[5] + c2.pend <= 20)) continue;
            }
            pickList.push(c2);
          }
          if (!pickList.length) return out(list[0]);
          let c = pickList[0];
          if (P.pickBeta > 0) {
            const top = pickList.slice(0, 6), w = top.map((x) => Math.exp(P.pickBeta * (x.eval - c.eval)));
            let s = w.reduce((a, b) => a + b, 0) * Math.random();
            for (let i = 0; i < top.length; i++) {
              s -= w[i];
              if (s <= 0) {
                c = top[i];
                break;
              }
            }
          }
          if (P.misdrop > 0 && Math.random() < P.misdrop) {
            const m = c.move, near = list.filter((x) => !x.dead && x.move.type === m.type && x.move.hold === m.hold && x.move.r === m.r && Math.abs(x.move.x - m.x) === 1);
            if (near.length) c = near[Math.random() * near.length | 0];
          }
          return out(c);
        }
        function dbg(c) {
          if (!root.__treeDebug) return;
          const r = lock(rootNode.rows, c.move.type, c.move, rootNode.g);
          if (!r.lines || c.move.spin || r.lines === 4) return;
          const show = (rows) => rows.slice(-12).map((m) => Array.from({ length: W2 }, (_, x) => m >> x & 1 ? "#" : ".").join("")).join("\n");
          console.error("PLAIN", r.lines, "b2b", rootNode.b2b, "combo", rootNode.combo, "pend", rootNode.pend, "seq", seq.join(""), "hold", rootNode.hold);
          console.error(show(rootNode.rows));
          for (const k of (rootNode.children || []).slice(0, 4)) {
            let n = k, line = [];
            while (n) {
              line.push(n.move && n === k ? k.move.type + k.move.x + "," + k.move.r + (k.move.hold ? "H" : "") : "");
              n = n.children && n.children[0];
            }
            console.error(" cand", k.move.type, k.move.x, k.move.r, "acc", k.acc | 0, "eval", k.eval | 0, "own", k.eval - k.acc | 0);
          }
        }
        const out = (c) => (dbg(c), { ...c.move, value: c.eval, nodes, iters, depth: maxDepth, reused });
        return {
          step(ms = 4) {
            if (done) return true;
            const t0 = performance.now(), end = t0 + Math.min(ms, Math.max(1, P.ms - spent));
            try {
              if (WS) {
                while (performance.now() < end) {
                  if (WM.tree_run(WS.slot, 8)) {
                    done = true;
                    break;
                  }
                }
              } else {
                if (!rootNode.children) expand(rootNode);
                while (performance.now() < end) {
                  if (iterate() || nodes >= P.maxNodes || iters >= P.maxIters) {
                    done = true;
                    break;
                  }
                }
              }
              if (spent + performance.now() - t0 >= P.ms) done = true;
            } catch (e) {
              done = true;
              if (root.__treeDebug) console.error(e);
            }
            spent += performance.now() - t0;
            if (done) best = result();
            return done;
          },
          // before the search is done (a Worker host asks after every 25 ms slice): the tree's best line only, without the
          // opener searches, which run once when it is done or stopped
          // (an app Worker takes this interim move when the PPS clock runs out and never asks for the final one: the tree is
          // kept here too, so the next move can start from it)
          result: () => {
            if (done) return best;
            if (WS) wsync();
            else if (P.reuse) REUSE.set(P.reuseKey, { root: rootNode, seq, sig });
            const l = (rootNode.children || []).filter((c) => !c.dead);
            return l.length ? out(l[0]) : null;
          },
          get done() {
            return done;
          },
          get tpl() {
            return TPLT && TPLT.length ? TPLT[0].t.name : null;
          },
          get spent() {
            return spent;
          },
          get nodes() {
            return nodes;
          },
          stop() {
            if (!done) {
              done = true;
              best = result();
            }
            return best;
          }
        };
      }
      function plan(engine, state, options = {}) {
        const p = create(engine, state, options);
        if (!p) return null;
        while (!p.step(50)) ;
        return p.result();
      }
      const api = { create, plan, setTemplates, matchTemplates, boardValue, findTslot, nextPossible, moveFeatures, weightsOf, optionsOf, kindOf, KINDS, FIT_KEYS, DEFAULTS };
      if (typeof module !== "undefined") module.exports = api;
      else root.LocalTreePlanner = api;
    })(typeof window === "undefined" ? globalThis : window);
  }
});

// repo/bench/browser/src/shim-fs.js
var get = (p) => {
  const k = String(p).split("/").pop(), f = globalThis.__VOLFILES && globalThis.__VOLFILES[k];
  if (f == null) throw Error("no file " + k);
  return f;
};
var fs = {
  readFileSync(p, enc) {
    const f = get(p);
    if (enc) return typeof f === "string" ? f : new TextDecoder().decode(f);
    return typeof f === "string" ? new TextEncoder().encode(f) : f;
  },
  appendFileSync(p, d) {
    console.log("#APPEND " + String(d).trimEnd());
  },
  writeFileSync() {
  },
  existsSync: (p) => {
    try {
      get(p);
      return true;
    } catch {
      return false;
    }
  }
};
var shim_fs_default = fs;
var readFileSync = fs.readFileSync;
var appendFileSync = fs.appendFileSync;
var writeFileSync = fs.writeFileSync;
var existsSync = fs.existsSync;

// ../tetrio-replay-video/vendor/triangle/utils/events/hook.ts
var Hook = class {
  #emitter;
  #listeners = [];
  constructor(emitter) {
    this.#emitter = emitter;
  }
  on(event, cb) {
    this.#emitter.on(event, cb);
    this.#listeners.push([event, cb]);
    return this;
  }
  once(event, cb) {
    this.#emitter.once(event, cb);
    this.#listeners.push([event, cb]);
    return this;
  }
  off(event, cb) {
    this.#emitter.off(event, cb);
    this.#listeners = this.#listeners.filter(
      ([e, c]) => e !== event || c !== cb
    );
    return this;
  }
  destroy() {
    this.#listeners.forEach(([event, cb]) => {
      this.#emitter.off(event, cb);
    });
    this.#listeners = [];
  }
};

// ../tetrio-replay-video/vendor/triangle/utils/events/index.ts
var EventEmitter = class {
  #listeners;
  #maxListeners = {
    default: 10,
    overrides: /* @__PURE__ */ new Map()
  };
  /** Enables more debugging logs for memory leaks */
  verbose = false;
  constructor() {
    this.#listeners = [];
  }
  on(event, cb) {
    this.#listeners.push([event, cb, false]);
    const listeners = this.#listeners.filter(([e]) => e === event);
    if (listeners.length > (this.#maxListeners.overrides.get(event) ?? this.#maxListeners.default)) {
      console.warn(
        `Max listeners exceeded for event "${String(event)}". Current: ${this.#listeners.filter(([e]) => e === event).length}, Max: ${this.#maxListeners.overrides.get(event) ?? this.#maxListeners.default}. 
Trace: ${new Error().stack}`
      );
      if (this.verbose)
        console.warn(
          `Trace: ${new Error().stack}

Listeners:
`,
          listeners.map(([_, fn]) => fn.toString()).join("\n\n")
        );
    }
    return this;
  }
  off(event, cb) {
    this.#listeners = this.#listeners.filter(
      ([e, c]) => e !== event || c !== cb
    );
    return this;
  }
  emit(event, data) {
    const toRemove = /* @__PURE__ */ new Set();
    const listeners = [...this.#listeners];
    listeners.forEach(([e, cb, once], idx) => {
      if (e !== event) return;
      cb(data);
      if (once) toRemove.add(idx);
    });
    this.#listeners = this.#listeners.filter((_, idx) => !toRemove.has(idx));
    return this;
  }
  async emitAsync(event, data) {
    const toRemove = /* @__PURE__ */ new Set();
    const promises = this.#listeners.map(async ([e, cb, once], idx) => {
      if (e !== event) return void 0;
      const result = await cb(data);
      if (once) toRemove.add(idx);
      return result;
    });
    const results = await Promise.all(promises);
    this.#listeners = this.#listeners.filter((_, idx) => !toRemove.has(idx));
    return results;
  }
  once(event, cb) {
    this.#listeners.push([event, cb, true]);
    return this;
  }
  removeAllListeners(event) {
    if (event) {
      this.#listeners = this.#listeners.filter(([e]) => e !== event);
    } else {
      this.#listeners = [];
    }
  }
  setMaxListeners(eventOrN, n) {
    const count = n ?? eventOrN;
    if (!Number.isInteger(count) || count <= 0) {
      throw new RangeError("Max listeners must be a positive integer");
    }
    if (typeof eventOrN === "number") {
      this.#maxListeners.default = eventOrN;
    } else if (Array.isArray(eventOrN)) {
      eventOrN.forEach((event) => {
        this.#maxListeners.overrides.set(event, count);
      });
    } else {
      this.#maxListeners.overrides.set(eventOrN, count);
    }
  }
  get maxListeners() {
    return this.#maxListeners;
  }
  /**
   * @internal
   */
  set _maxListeners(data) {
    this.#maxListeners = data;
  }
  hook() {
    return new Hook(this);
  }
  export() {
    return {
      listeners: this.#listeners.map(([event, cb, once]) => ({
        event,
        cb,
        once
      })),
      maxListeners: this.#maxListeners,
      verbose: this.verbose
    };
  }
  import(data) {
    data.listeners.forEach(({ event, cb, once }) => {
      if (once) {
        this.once(event, cb);
      } else {
        this.on(event, cb);
      }
    });
    this.#maxListeners = data.maxListeners;
    this.verbose = data.verbose;
    return this;
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/damageCalc/index.ts
var garbageData = {
  single: 0,
  double: 1,
  triple: 2,
  quad: 4,
  penta: 5,
  tspinMini: 0,
  tspin: 0,
  tspinMiniSingle: 0,
  tspinSingle: 2,
  tspinMiniDouble: 1,
  tspinMiniTriple: 2,
  tspinDouble: 4,
  tspinTriple: 6,
  tspinQuad: 10,
  tspinPenta: 12,
  backtobackBonus: 1,
  backtobackBonusLog: 0.8,
  comboMinifier: 1,
  comboMinifierLog: 1.25,
  comboBonus: 0.25,
  allClear: 10,
  comboTable: {
    none: [0],
    "classic guideline": [0, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5],
    "modern guideline": [0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4]
  }
};
var garbageCalcV2 = (data, config) => {
  let garbage = 0;
  const { spin: rawSpin, lines, piece, combo, b2b, enemies } = data;
  const {
    spinBonuses,
    comboTable,
    garbageTargetBonus,
    b2b: b2bOptions
  } = config;
  const spin = rawSpin === "none" ? null : rawSpin;
  switch (lines) {
    case 0:
      garbage = spin === "mini" ? garbageData.tspinMini : spin === "normal" ? garbageData.tspin : 0;
      break;
    case 1:
      garbage = spin === "mini" ? garbageData.tspinMiniSingle : spin === "normal" ? garbageData.tspinSingle : garbageData.single;
      break;
    case 2:
      garbage = spin === "mini" ? garbageData.tspinMiniDouble : spin === "normal" ? garbageData.tspinDouble : garbageData.double;
      break;
    case 3:
      garbage = spin === "mini" ? garbageData.tspinMiniTriple : spin === "normal" ? garbageData.tspinTriple : garbageData.triple;
      break;
    case 4:
      garbage = spin ? garbageData.tspinQuad : garbageData.quad;
      break;
    case 5:
      garbage = spin ? garbageData.tspinPenta : garbageData.penta;
      break;
    default: {
      const t = lines - 5;
      garbage = spin ? garbageData.tspinPenta + 2 * t : garbageData.penta + t;
      break;
    }
  }
  if (spin && spinBonuses === "handheld" && piece.toUpperCase() !== "T") {
    garbage /= 2;
  }
  if (lines > 0 && b2b > 0) {
    if (b2bOptions.chaining) {
      const b2bGains = garbageData.backtobackBonus * (Math.floor(1 + Math.log1p(b2b * garbageData.backtobackBonusLog)) + (b2b == 1 ? 0 : (1 + Math.log1p(b2b * garbageData.backtobackBonusLog) % 1) / 3));
      garbage += b2bGains;
    } else {
      garbage += garbageData.backtobackBonus;
    }
  }
  if (combo > 0) {
    if (comboTable === "multiplier") {
      garbage *= 1 + garbageData.comboBonus * combo;
      if (combo > 1) {
        garbage = Math.max(
          Math.log1p(
            garbageData.comboMinifier * combo * garbageData.comboMinifierLog
          ),
          garbage
        );
      }
    } else {
      const comboTableData = garbageData.comboTable[comboTable] || [0];
      garbage += comboTableData[Math.max(0, Math.min(combo - 1, comboTableData.length - 1))];
    }
  }
  let garbageBonus = 0;
  if (lines > 0 && garbageTargetBonus !== "none") {
    let targetBonus = 0;
    switch (enemies) {
      case 0:
      case 1:
        break;
      case 2:
        targetBonus += 1;
        break;
      case 3:
        targetBonus += 3;
        break;
      case 4:
        targetBonus += 5;
        break;
      case 5:
        targetBonus += 7;
        break;
      default:
        targetBonus += 9;
    }
    if (garbageTargetBonus === "normal") {
      garbage += targetBonus;
    } else {
      garbageBonus = targetBonus;
    }
  }
  return {
    garbage,
    bonus: garbageBonus
  };
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/increase/index.ts
var IncreaseTracker = class {
  #value;
  base;
  increase;
  margin;
  frame;
  constructor(base, increase, margin) {
    this.#value = this.base = base;
    this.increase = increase;
    this.margin = margin;
    this.frame = 0;
  }
  reset() {
    this.#value = this.base;
    this.frame = 0;
  }
  tick() {
    this.frame++;
    if (this.frame > this.margin) this.#value += this.increase / 60;
    return this.get();
  }
  snapshot() {
    return {
      value: this.#value,
      frame: this.frame
    };
  }
  fromSnapshot(snapshot) {
    this.#value = snapshot.value;
    this.frame = snapshot.frame;
  }
  get() {
    return this.#value;
  }
  set(value) {
    this.#value = value;
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/kicks/data.ts
var kicks = {
  SRS: {
    kicks: {
      "01": [
        [-1, 0],
        [-1, -1],
        [0, 2],
        [-1, 2]
      ],
      10: [
        [1, 0],
        [1, 1],
        [0, -2],
        [1, -2]
      ],
      12: [
        [1, 0],
        [1, 1],
        [0, -2],
        [1, -2]
      ],
      21: [
        [-1, 0],
        [-1, -1],
        [0, 2],
        [-1, 2]
      ],
      23: [
        [1, 0],
        [1, -1],
        [0, 2],
        [1, 2]
      ],
      32: [
        [-1, 0],
        [-1, 1],
        [0, -2],
        [-1, -2]
      ],
      30: [
        [-1, 0],
        [-1, 1],
        [0, -2],
        [-1, -2]
      ],
      "03": [
        [1, 0],
        [1, -1],
        [0, 2],
        [1, 2]
      ],
      "02": [
        [0, -1],
        [1, -1],
        [-1, -1],
        [1, 0],
        [-1, 0]
      ],
      13: [
        [1, 0],
        [1, -2],
        [1, -1],
        [0, -2],
        [0, -1]
      ],
      20: [
        [0, 1],
        [-1, 1],
        [1, 1],
        [-1, 0],
        [1, 0]
      ],
      31: [
        [-1, 0],
        [-1, -2],
        [-1, -1],
        [0, -2],
        [0, -1]
      ]
    },
    i_kicks: {
      "01": [
        [-2, 0],
        [1, 0],
        [-2, 1],
        [1, -2]
      ],
      10: [
        [2, 0],
        [-1, 0],
        [2, -1],
        [-1, 2]
      ],
      12: [
        [-1, 0],
        [2, 0],
        [-1, -2],
        [2, 1]
      ],
      21: [
        [1, 0],
        [-2, 0],
        [1, 2],
        [-2, -1]
      ],
      23: [
        [2, 0],
        [-1, 0],
        [2, -1],
        [-1, 2]
      ],
      32: [
        [-2, 0],
        [1, 0],
        [-2, 1],
        [1, -2]
      ],
      30: [
        [1, 0],
        [-2, 0],
        [1, 2],
        [-2, -1]
      ],
      "03": [
        [-1, 0],
        [2, 0],
        [-1, -2],
        [2, 1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    i2_kicks: {
      "01": [
        [0, -1],
        [-1, 0],
        [-1, -1]
      ],
      10: [
        [0, 1],
        [1, 0],
        [1, 1]
      ],
      12: [
        [1, 0],
        [0, -1],
        [1, 0]
      ],
      21: [
        [-1, 0],
        [0, 1],
        [-1, 0]
      ],
      23: [
        [0, 1],
        [1, 0],
        [1, -1]
      ],
      32: [
        [0, -1],
        [-1, 0],
        [-1, 1]
      ],
      30: [
        [-1, 0],
        [0, 1],
        [-1, 2]
      ],
      "03": [
        [1, 0],
        [0, -1],
        [1, -2]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    i3_kicks: {
      "01": [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ],
      10: [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1]
      ],
      12: [
        [1, 0],
        [-1, 0],
        [0, -2],
        [0, 2]
      ],
      21: [
        [-1, 0],
        [1, 0],
        [0, 2],
        [0, -2]
      ],
      23: [
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1]
      ],
      32: [
        [1, 0],
        [-1, 0],
        [0, -1],
        [0, 1]
      ],
      30: [
        [-1, 0],
        [1, 0],
        [0, 0],
        [0, 0]
      ],
      "03": [
        [1, 0],
        [-1, 0],
        [0, 0],
        [0, 0]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    l3_kicks: {
      "01": [
        [-1, 0],
        [1, 0]
      ],
      10: [
        [1, 0],
        [-1, 0]
      ],
      12: [
        [0, -1],
        [0, 1]
      ],
      21: [
        [0, 1],
        [0, -1]
      ],
      23: [
        [1, 0],
        [-1, 0]
      ],
      32: [
        [-1, 0],
        [1, 0]
      ],
      30: [
        [0, 1],
        [0, -1]
      ],
      "03": [
        [0, -1],
        [0, 1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    i5_kicks: {
      "01": [
        [-2, 0],
        [2, 0],
        [-2, 1],
        [2, -2]
      ],
      10: [
        [2, 0],
        [-2, 0],
        [2, -1],
        [-2, 2]
      ],
      12: [
        [-2, 0],
        [2, 0],
        [-2, -2],
        [2, 1]
      ],
      21: [
        [2, 0],
        [-2, 0],
        [2, 2],
        [-2, -1]
      ],
      23: [
        [2, 0],
        [-2, 0],
        [2, -1],
        [-2, 2]
      ],
      32: [
        [-2, 0],
        [2, 0],
        [-2, 1],
        [2, -2]
      ],
      30: [
        [2, 0],
        [-2, 0],
        [2, 2],
        [-2, -1]
      ],
      "03": [
        [-2, 0],
        [2, 0],
        [-2, -2],
        [2, 1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    oo_kicks: {
      "01": [
        [0, -1],
        [-1, -1],
        [0, 1],
        [-1, 1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      10: [
        [1, 0],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      12: [
        [-1, 0],
        [0, -1],
        [-1, 1],
        [-1, -1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      21: [
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      23: [
        [0, -1],
        [-1, -1],
        [0, 1],
        [-1, 1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      32: [
        [1, 0],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      30: [
        [-1, 0],
        [0, -1],
        [-1, 1],
        [-1, -1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      "03": [
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      "02": [[0, -1]],
      13: [[1, 0]],
      20: [[0, 1]],
      31: [[-1, 0]]
    },
    additional_offsets: {},
    spawn_rotation: {},
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "l",
      o: "o",
      s: "s",
      i: "i",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    preview_overrides: {}
  },
  "SRS+": {
    kicks: {
      "01": [
        [-1, 0],
        [-1, -1],
        [0, 2],
        [-1, 2]
      ],
      10: [
        [1, 0],
        [1, 1],
        [0, -2],
        [1, -2]
      ],
      12: [
        [1, 0],
        [1, 1],
        [0, -2],
        [1, -2]
      ],
      21: [
        [-1, 0],
        [-1, -1],
        [0, 2],
        [-1, 2]
      ],
      23: [
        [1, 0],
        [1, -1],
        [0, 2],
        [1, 2]
      ],
      32: [
        [-1, 0],
        [-1, 1],
        [0, -2],
        [-1, -2]
      ],
      30: [
        [-1, 0],
        [-1, 1],
        [0, -2],
        [-1, -2]
      ],
      "03": [
        [1, 0],
        [1, -1],
        [0, 2],
        [1, 2]
      ],
      "02": [
        [0, -1],
        [1, -1],
        [-1, -1],
        [1, 0],
        [-1, 0]
      ],
      13: [
        [1, 0],
        [1, -2],
        [1, -1],
        [0, -2],
        [0, -1]
      ],
      20: [
        [0, 1],
        [-1, 1],
        [1, 1],
        [-1, 0],
        [1, 0]
      ],
      31: [
        [-1, 0],
        [-1, -2],
        [-1, -1],
        [0, -2],
        [0, -1]
      ]
    },
    i_kicks: {
      "01": [
        [1, 0],
        [-2, 0],
        [-2, 1],
        [1, -2]
      ],
      10: [
        [-1, 0],
        [2, 0],
        [-1, 2],
        [2, -1]
      ],
      12: [
        [-1, 0],
        [2, 0],
        [-1, -2],
        [2, 1]
      ],
      21: [
        [-2, 0],
        [1, 0],
        [-2, -1],
        [1, 2]
      ],
      23: [
        [2, 0],
        [-1, 0],
        [2, -1],
        [-1, 2]
      ],
      32: [
        [1, 0],
        [-2, 0],
        [1, -2],
        [-2, 1]
      ],
      30: [
        [1, 0],
        [-2, 0],
        [1, 2],
        [-2, -1]
      ],
      "03": [
        [-1, 0],
        [2, 0],
        [2, 1],
        [-1, -2]
      ],
      "02": [[0, -1]],
      13: [[1, 0]],
      20: [[0, 1]],
      31: [[-1, 0]]
    },
    i2_kicks: {
      "01": [
        [0, -1],
        [-1, 0],
        [-1, -1]
      ],
      10: [
        [0, 1],
        [1, 0],
        [1, 1]
      ],
      12: [
        [1, 0],
        [0, -1],
        [1, 0]
      ],
      21: [
        [-1, 0],
        [0, 1],
        [-1, 0]
      ],
      23: [
        [0, 1],
        [1, 0],
        [1, -1]
      ],
      32: [
        [0, -1],
        [-1, 0],
        [-1, 1]
      ],
      30: [
        [-1, 0],
        [0, 1],
        [-1, 2]
      ],
      "03": [
        [1, 0],
        [0, -1],
        [1, -2]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    i3_kicks: {
      "01": [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ],
      10: [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1]
      ],
      12: [
        [1, 0],
        [-1, 0],
        [0, -2],
        [0, 2]
      ],
      21: [
        [-1, 0],
        [1, 0],
        [0, 2],
        [0, -2]
      ],
      23: [
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1]
      ],
      32: [
        [1, 0],
        [-1, 0],
        [0, -1],
        [0, 1]
      ],
      30: [
        [-1, 0],
        [1, 0],
        [0, 0],
        [0, 0]
      ],
      "03": [
        [1, 0],
        [-1, 0],
        [0, 0],
        [0, 0]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    l3_kicks: {
      "01": [
        [-1, 0],
        [1, 0]
      ],
      10: [
        [1, 0],
        [-1, 0]
      ],
      12: [
        [0, -1],
        [0, 1]
      ],
      21: [
        [0, 1],
        [0, -1]
      ],
      23: [
        [1, 0],
        [-1, 0]
      ],
      32: [
        [-1, 0],
        [1, 0]
      ],
      30: [
        [0, 1],
        [0, -1]
      ],
      "03": [
        [0, -1],
        [0, 1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    i5_kicks: {
      "01": [
        [-2, 0],
        [2, 0],
        [-2, 1],
        [2, -2]
      ],
      10: [
        [2, 0],
        [-2, 0],
        [2, -1],
        [-2, 2]
      ],
      12: [
        [-2, 0],
        [2, 0],
        [-2, -2],
        [2, 1]
      ],
      21: [
        [2, 0],
        [-2, 0],
        [2, 2],
        [-2, -1]
      ],
      23: [
        [2, 0],
        [-2, 0],
        [2, -1],
        [-2, 2]
      ],
      32: [
        [-2, 0],
        [2, 0],
        [-2, 1],
        [2, -2]
      ],
      30: [
        [2, 0],
        [-2, 0],
        [2, 2],
        [-2, -1]
      ],
      "03": [
        [-2, 0],
        [2, 0],
        [-2, -2],
        [2, 1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    oo_kicks: {
      "01": [
        [0, -1],
        [-1, -1],
        [0, 1],
        [-1, 1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      10: [
        [1, 0],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      12: [
        [-1, 0],
        [0, -1],
        [-1, 1],
        [-1, -1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      21: [
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      23: [
        [0, -1],
        [-1, -1],
        [0, 1],
        [-1, 1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      32: [
        [1, 0],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      30: [
        [-1, 0],
        [0, -1],
        [-1, 1],
        [-1, -1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      "03": [
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      "02": [[0, -1]],
      13: [[1, 0]],
      20: [[0, 1]],
      31: [[-1, 0]]
    },
    additional_offsets: {},
    spawn_rotation: {},
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "l",
      o: "o",
      s: "s",
      i: "i",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    preview_overrides: {}
  },
  "SRS-X": {
    kicks: {
      "01": [
        [-1, 0],
        [-1, -1],
        [0, 2],
        [-1, 2]
      ],
      10: [
        [1, 0],
        [1, 1],
        [0, -2],
        [1, -2]
      ],
      12: [
        [1, 0],
        [1, 1],
        [0, -2],
        [1, -2]
      ],
      21: [
        [-1, 0],
        [-1, -1],
        [0, 2],
        [-1, 2]
      ],
      23: [
        [1, 0],
        [1, -1],
        [0, 2],
        [1, 2]
      ],
      32: [
        [-1, 0],
        [-1, 1],
        [0, -2],
        [-1, -2]
      ],
      30: [
        [-1, 0],
        [-1, 1],
        [0, -2],
        [-1, -2]
      ],
      "03": [
        [1, 0],
        [1, -1],
        [0, 2],
        [1, 2]
      ],
      "02": [
        [1, 0],
        [2, 0],
        [1, 1],
        [2, 1],
        [-1, 0],
        [-2, 0],
        [-1, 1],
        [-2, 1],
        [0, -1],
        [3, 0],
        [-3, 0]
      ],
      13: [
        [0, 1],
        [0, 2],
        [-1, 1],
        [-1, 2],
        [0, -1],
        [0, -2],
        [-1, -1],
        [-1, -2],
        [1, 0],
        [0, 3],
        [0, -3]
      ],
      20: [
        [-1, 0],
        [-2, 0],
        [-1, -1],
        [-2, -1],
        [1, 0],
        [2, 0],
        [1, -1],
        [2, -1],
        [0, 1],
        [-3, 0],
        [3, 0]
      ],
      31: [
        [0, 1],
        [0, 2],
        [1, 1],
        [1, 2],
        [0, -1],
        [0, -2],
        [1, -1],
        [1, -2],
        [-1, 0],
        [0, 3],
        [0, -3]
      ]
    },
    i_kicks: {
      "01": [
        [-2, 0],
        [1, 0],
        [-2, 1],
        [1, -2]
      ],
      10: [
        [2, 0],
        [-1, 0],
        [2, -1],
        [-1, 2]
      ],
      12: [
        [-1, 0],
        [2, 0],
        [-1, -2],
        [2, 1]
      ],
      21: [
        [1, 0],
        [-2, 0],
        [1, 2],
        [-2, -1]
      ],
      23: [
        [2, 0],
        [-1, 0],
        [2, -1],
        [-1, 2]
      ],
      32: [
        [-2, 0],
        [1, 0],
        [-2, 1],
        [1, -2]
      ],
      30: [
        [1, 0],
        [-2, 0],
        [1, 2],
        [-2, -1]
      ],
      "03": [
        [-1, 0],
        [2, 0],
        [-1, -2],
        [2, 1]
      ],
      "02": [
        [-1, 0],
        [-2, 0],
        [1, 0],
        [2, 0],
        [0, 1]
      ],
      13: [
        [0, 1],
        [0, 2],
        [0, -1],
        [0, -2],
        [-1, 0]
      ],
      20: [
        [1, 0],
        [2, 0],
        [-1, 0],
        [-2, 0],
        [0, -1]
      ],
      31: [
        [0, 1],
        [0, 2],
        [0, -1],
        [0, -2],
        [1, 0]
      ]
    },
    i2_kicks: {
      "01": [
        [0, -1],
        [-1, 0],
        [-1, -1]
      ],
      10: [
        [0, 1],
        [1, 0],
        [1, 1]
      ],
      12: [
        [1, 0],
        [0, -1],
        [1, 0]
      ],
      21: [
        [-1, 0],
        [0, 1],
        [-1, 0]
      ],
      23: [
        [0, 1],
        [1, 0],
        [1, -1]
      ],
      32: [
        [0, -1],
        [-1, 0],
        [-1, 1]
      ],
      30: [
        [-1, 0],
        [0, 1],
        [-1, 2]
      ],
      "03": [
        [1, 0],
        [0, -1],
        [1, -2]
      ],
      "02": [
        [-1, 0],
        [-2, 0],
        [1, 0],
        [2, 0],
        [0, 1]
      ],
      13: [
        [0, 1],
        [0, 2],
        [0, -1],
        [0, -2],
        [-1, 0]
      ],
      20: [
        [1, 0],
        [2, 0],
        [-1, 0],
        [-2, 0],
        [0, -1]
      ],
      31: [
        [0, 1],
        [0, 2],
        [0, -1],
        [0, -2],
        [1, 0]
      ]
    },
    i3_kicks: {
      "01": [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1]
      ],
      10: [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1]
      ],
      12: [
        [1, 0],
        [-1, 0],
        [0, -2],
        [0, 2]
      ],
      21: [
        [-1, 0],
        [1, 0],
        [0, 2],
        [0, -2]
      ],
      23: [
        [-1, 0],
        [1, 0],
        [0, 1],
        [0, -1]
      ],
      32: [
        [1, 0],
        [-1, 0],
        [0, -1],
        [0, 1]
      ],
      30: [
        [-1, 0],
        [1, 0],
        [0, 0],
        [0, 0]
      ],
      "03": [
        [1, 0],
        [-1, 0],
        [0, 0],
        [0, 0]
      ],
      "02": [
        [1, 0],
        [2, 0],
        [1, 1],
        [2, 1],
        [-1, 0],
        [-2, 0],
        [-1, 1],
        [-2, 1],
        [0, -1],
        [3, 0],
        [-3, 0]
      ],
      13: [
        [0, 1],
        [0, 2],
        [-1, 1],
        [-1, 2],
        [0, -1],
        [0, -2],
        [-1, -1],
        [-1, -2],
        [1, 0],
        [0, 3],
        [0, -3]
      ],
      20: [
        [-1, 0],
        [-2, 0],
        [-1, -1],
        [-2, -1],
        [1, 0],
        [2, 0],
        [1, -1],
        [2, -1],
        [0, 1],
        [-3, 0],
        [3, 0]
      ],
      31: [
        [0, 1],
        [0, 2],
        [1, 1],
        [1, 2],
        [0, -1],
        [0, -2],
        [1, -1],
        [1, -2],
        [-1, 0],
        [0, 3],
        [0, -3]
      ]
    },
    l3_kicks: {
      "01": [
        [-1, 0],
        [1, 0]
      ],
      10: [
        [1, 0],
        [-1, 0]
      ],
      12: [
        [0, -1],
        [0, 1]
      ],
      21: [
        [0, 1],
        [0, -1]
      ],
      23: [
        [1, 0],
        [-1, 0]
      ],
      32: [
        [-1, 0],
        [1, 0]
      ],
      30: [
        [0, 1],
        [0, -1]
      ],
      "03": [
        [0, -1],
        [0, 1]
      ],
      "02": [
        [1, 0],
        [2, 0],
        [1, 1],
        [2, 1],
        [-1, 0],
        [-2, 0],
        [-1, 1],
        [-2, 1],
        [0, -1],
        [3, 0],
        [-3, 0]
      ],
      13: [
        [0, 1],
        [0, 2],
        [-1, 1],
        [-1, 2],
        [0, -1],
        [0, -2],
        [-1, -1],
        [-1, -2],
        [1, 0],
        [0, 3],
        [0, -3]
      ],
      20: [
        [-1, 0],
        [-2, 0],
        [-1, -1],
        [-2, -1],
        [1, 0],
        [2, 0],
        [1, -1],
        [2, -1],
        [0, 1],
        [-3, 0],
        [3, 0]
      ],
      31: [
        [0, 1],
        [0, 2],
        [1, 1],
        [1, 2],
        [0, -1],
        [0, -2],
        [1, -1],
        [1, -2],
        [-1, 0],
        [0, 3],
        [0, -3]
      ]
    },
    i5_kicks: {
      "01": [
        [-2, 0],
        [2, 0],
        [-2, 1],
        [2, -2]
      ],
      10: [
        [2, 0],
        [-2, 0],
        [2, -1],
        [-2, 2]
      ],
      12: [
        [-2, 0],
        [2, 0],
        [-2, -2],
        [2, 1]
      ],
      21: [
        [2, 0],
        [-2, 0],
        [2, 2],
        [-2, -1]
      ],
      23: [
        [2, 0],
        [-2, 0],
        [2, -1],
        [-2, 2]
      ],
      32: [
        [-2, 0],
        [2, 0],
        [-2, 1],
        [2, -2]
      ],
      30: [
        [2, 0],
        [-2, 0],
        [2, 2],
        [-2, -1]
      ],
      "03": [
        [-2, 0],
        [2, 0],
        [-2, -2],
        [2, 1]
      ],
      "02": [
        [1, 0],
        [2, 0],
        [1, 1],
        [2, 1],
        [-1, 0],
        [-2, 0],
        [-1, 1],
        [-2, 1],
        [0, -1],
        [3, 0],
        [-3, 0]
      ],
      13: [
        [0, 1],
        [0, 2],
        [-1, 1],
        [-1, 2],
        [0, -1],
        [0, -2],
        [-1, -1],
        [-1, -2],
        [1, 0],
        [0, 3],
        [0, -3]
      ],
      20: [
        [-1, 0],
        [-2, 0],
        [-1, -1],
        [-2, -1],
        [1, 0],
        [2, 0],
        [1, -1],
        [2, -1],
        [0, 1],
        [-3, 0],
        [3, 0]
      ],
      31: [
        [0, 1],
        [0, 2],
        [1, 1],
        [1, 2],
        [0, -1],
        [0, -2],
        [1, -1],
        [1, -2],
        [-1, 0],
        [0, 3],
        [0, -3]
      ]
    },
    oo_kicks: {
      "01": [
        [0, -1],
        [-1, -1],
        [0, 1],
        [-1, 1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      10: [
        [1, 0],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      12: [
        [-1, 0],
        [0, -1],
        [-1, 1],
        [-1, -1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      21: [
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      23: [
        [0, -1],
        [-1, -1],
        [0, 1],
        [-1, 1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      32: [
        [1, 0],
        [0, -1],
        [1, 1],
        [1, -1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      30: [
        [-1, 0],
        [0, -1],
        [-1, 1],
        [-1, -1],
        [1, 0],
        [1, -1],
        [1, 1]
      ],
      "03": [
        [0, -1],
        [1, -1],
        [0, 1],
        [1, 1],
        [-1, 0],
        [-1, -1],
        [-1, 1]
      ],
      "02": [[0, -1]],
      13: [[1, 0]],
      20: [[0, 1]],
      31: [[-1, 0]]
    },
    additional_offsets: {},
    spawn_rotation: {},
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "l",
      o: "o",
      s: "s",
      i: "i",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    preview_overrides: {}
  },
  "TETRA-X": {
    kicks: {
      "01": [
        [0, 1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
        [0, -1],
        [-1, -1],
        [1, -1]
      ],
      10: [
        [0, 1],
        [1, 0],
        [-1, 0],
        [1, 1],
        [-1, 1],
        [0, -1],
        [1, -1],
        [-1, -1]
      ],
      12: [
        [0, 1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
        [0, -1],
        [-1, -1],
        [1, -1]
      ],
      21: [
        [0, 1],
        [1, 0],
        [-1, 0],
        [1, 1],
        [-1, 1],
        [0, -1],
        [1, -1],
        [-1, -1]
      ],
      23: [
        [0, 1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
        [0, -1],
        [-1, -1],
        [1, -1]
      ],
      32: [
        [0, 1],
        [1, 0],
        [-1, 0],
        [1, 1],
        [-1, 1],
        [0, -1],
        [1, -1],
        [-1, -1]
      ],
      30: [
        [0, 1],
        [-1, 0],
        [1, 0],
        [-1, 1],
        [1, 1],
        [0, -1],
        [-1, -1],
        [1, -1]
      ],
      "03": [
        [0, 1],
        [1, 0],
        [-1, 0],
        [1, 1],
        [-1, 1],
        [0, -1],
        [1, -1],
        [-1, -1]
      ],
      "02": [
        [0, 1],
        [0, -1],
        [-1, 0],
        [1, 0]
      ],
      13: [
        [0, 1],
        [0, -1],
        [-1, 0],
        [1, 0]
      ],
      20: [
        [0, 1],
        [0, -1],
        [-1, 0],
        [1, 0]
      ],
      31: [
        [0, 1],
        [0, -1],
        [-1, 0],
        [1, 0]
      ]
    },
    i_kicks: {
      "01": [
        [0, -1],
        [0, -2],
        [0, 1],
        [1, -1],
        [-1, -1],
        [1, -2],
        [-1, -2]
      ],
      10: [
        [0, -1],
        [0, -2],
        [0, 1],
        [-1, 0],
        [1, 0],
        [2, 0]
      ],
      12: [
        [0, -1],
        [0, -2],
        [0, 1],
        [-1, 0],
        [1, 0],
        [2, 0]
      ],
      21: [
        [0, 1],
        [0, 2],
        [0, -1],
        [-1, 1],
        [1, 1],
        [-1, 2],
        [1, 2]
      ],
      23: [
        [0, 1],
        [0, 2],
        [0, -1],
        [1, 1],
        [-1, 1],
        [1, 2],
        [-1, 2]
      ],
      32: [
        [0, -1],
        [0, -2],
        [0, 1],
        [1, 0],
        [-1, 0],
        [-2, 0]
      ],
      30: [
        [0, -1],
        [0, -2],
        [0, 1],
        [1, 0],
        [-1, 0],
        [-2, 0]
      ],
      "03": [
        [0, -1],
        [0, -2],
        [0, 1],
        [-1, -1],
        [1, -1],
        [-1, -2],
        [1, -2]
      ],
      "02": [
        [0, -1],
        [0, 1]
      ],
      13: [
        [0, -1],
        [0, 1]
      ],
      20: [
        [0, -1],
        [0, 1]
      ],
      31: [
        [0, -1],
        [0, 1]
      ]
    },
    additional_offsets: {},
    spawn_rotation: {},
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "o",
      o: "s",
      s: "i",
      i: "l",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    preview_overrides: {}
  },
  NRS: {
    kicks: {
      "01": [],
      10: [],
      12: [],
      21: [],
      23: [],
      32: [],
      30: [],
      "03": [],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    additional_offsets: {
      z: [
        [1, 1],
        [1, 0],
        [1, 0],
        [2, 0]
      ],
      l: [
        [1, 0],
        [1, 0],
        [1, 0],
        [1, 0]
      ],
      o: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      s: [
        [1, 1],
        [1, 0],
        [1, 0],
        [2, 0]
      ],
      i: [
        [0, 1],
        [0, 0],
        [0, 0],
        [1, 0]
      ],
      j: [
        [1, 0],
        [1, 0],
        [1, 0],
        [1, 0]
      ],
      t: [
        [1, 0],
        [1, 0],
        [1, 0],
        [1, 0]
      ]
    },
    spawn_rotation: { z: 0, l: 2, o: 0, s: 0, i: 0, j: 2, t: 2 },
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "l",
      o: "o",
      s: "s",
      i: "i",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    preview_overrides: {
      l: [
        [0, 0, 201],
        [1, 0, 68],
        [2, 0, 124],
        [0, 1, 31]
      ],
      j: [
        [0, 0, 199],
        [1, 0, 68],
        [2, 0, 114],
        [2, 1, 31]
      ],
      t: [
        [0, 0, 199],
        [1, 0, 74],
        [2, 0, 124],
        [1, 1, 31]
      ]
    }
  },
  ARS: {
    kicks: {
      "01": [
        [1, 0],
        [-1, 0]
      ],
      10: [
        [1, 0],
        [-1, 0]
      ],
      12: [
        [1, 0],
        [-1, 0]
      ],
      21: [
        [1, 0],
        [-1, 0]
      ],
      23: [
        [1, 0],
        [-1, 0]
      ],
      32: [
        [1, 0],
        [-1, 0]
      ],
      30: [
        [1, 0],
        [-1, 0]
      ],
      "03": [
        [1, 0],
        [-1, 0]
      ],
      "02": [
        [1, 0],
        [-1, 0]
      ],
      13: [
        [1, 0],
        [-1, 0]
      ],
      20: [
        [1, 0],
        [-1, 0]
      ],
      31: [
        [1, 0],
        [-1, 0]
      ]
    },
    additional_offsets: {
      i1: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      z: [
        [0, 1],
        [0, 0],
        [0, 0],
        [1, 0]
      ],
      l: [
        [0, 1],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      o: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      s: [
        [0, 1],
        [-1, 0],
        [0, 0],
        [0, 0]
      ],
      i: [
        [0, 0],
        [0, 0],
        [0, -1],
        [1, 0]
      ],
      j: [
        [0, 1],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      t: [
        [0, 1],
        [0, 0],
        [0, 0],
        [0, 0]
      ]
    },
    spawn_rotation: { z: 0, l: 2, o: 0, s: 0, i: 0, j: 2, t: 2 },
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "s",
      l: "l",
      o: "o",
      s: "t",
      i: "z",
      j: "j",
      t: "i",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    preview_overrides: {
      l: [
        [0, 0, 201],
        [1, 0, 68],
        [2, 0, 124],
        [0, 1, 31]
      ],
      j: [
        [0, 0, 199],
        [1, 0, 68],
        [2, 0, 114],
        [2, 1, 31]
      ],
      t: [
        [0, 0, 199],
        [1, 0, 74],
        [2, 0, 124],
        [1, 1, 31]
      ]
    },
    center_column: [
      [-1, -1],
      [0, -1],
      [1, -1],
      [-1, 0],
      [0, 0],
      [1, 0],
      [-1, 1],
      [0, 1],
      [1, 1]
    ]
  },
  ASC: {
    kicks: {
      "01": [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      10: [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      12: [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      21: [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      23: [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      32: [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      30: [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      "03": [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    i_kicks: {
      "01": [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      10: [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      12: [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      21: [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      23: [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      32: [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      30: [
        [-1, 0],
        [0, 1],
        [-1, 1],
        [0, 2],
        [-1, 2],
        [-2, 0],
        [-2, 1],
        [-2, 2],
        [1, 0],
        [1, 1],
        [0, -1],
        [-1, -1],
        [-2, -1],
        [1, 2],
        [2, 0],
        [0, -2],
        [-1, -2],
        [-2, -2],
        [2, 1],
        [2, 2],
        [1, -1]
      ],
      "03": [
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
        [1, 2],
        [2, 0],
        [2, 1],
        [2, 2],
        [-1, 0],
        [-1, 1],
        [0, -1],
        [1, -1],
        [2, -1],
        [-1, 2],
        [-2, 0],
        [0, -2],
        [1, -2],
        [2, -2],
        [-2, 1],
        [-2, 2],
        [-1, -1]
      ],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    allow_o_kick: true,
    additional_offsets: {
      i1: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      z: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      l: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      o: [
        [0, 0],
        [0, 1],
        [-1, 1],
        [-1, 0]
      ],
      s: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      i: [
        [0, 0],
        [0, -1],
        [1, -1],
        [1, 0]
      ],
      j: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ],
      t: [
        [0, 0],
        [0, 0],
        [0, 0],
        [0, 0]
      ]
    },
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "l",
      o: "o",
      s: "s",
      i: "i",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    spawn_rotation: {},
    preview_overrides: {}
  },
  none: {
    kicks: {
      "01": [],
      10: [],
      12: [],
      21: [],
      23: [],
      32: [],
      30: [],
      "03": [],
      "02": [],
      13: [],
      20: [],
      31: []
    },
    additional_offsets: {},
    colorMap: {
      i1: "i",
      i2: "i",
      i3: "i",
      l3: "j",
      i5: "i",
      z: "z",
      l: "l",
      o: "o",
      s: "s",
      i: "i",
      j: "j",
      t: "t",
      oo: "o",
      g: "g",
      d: "d",
      gb: "gb",
      gbd: "gbd"
    },
    spawn_rotation: {},
    preview_overrides: {}
  }
};
var cornerTable = {
  z: [
    [
      [-2, -1],
      [1, -1],
      [2, 0],
      [-1, 0]
    ],
    [
      [0, -1],
      [1, -2],
      [0, 2],
      [1, 1]
    ],
    [
      [-2, 0],
      [1, 0],
      [2, 1],
      [-1, 1]
    ],
    [
      [-1, -1],
      [0, -2],
      [0, 1],
      [-1, 2]
    ]
  ],
  l: [
    [
      [-1, -1],
      [0, -1],
      [1, 1],
      [-1, 1]
    ],
    [
      [-1, -1],
      [1, -1],
      [1, 0],
      [-1, 1]
    ],
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [0, 1]
    ],
    [
      [-1, 0],
      [1, -1],
      [1, 1],
      [-1, 1]
    ]
  ],
  s: [
    [
      [-1, -1],
      [2, -1],
      [1, 0],
      [-2, 0]
    ],
    [
      [0, -2],
      [1, -1],
      [1, 2],
      [0, 1]
    ],
    [
      [-1, 0],
      [2, 0],
      [1, 1],
      [-2, 1]
    ],
    [
      [-1, -2],
      [0, -1],
      [-1, 1],
      [0, 2]
    ]
  ],
  j: [
    [
      [0, -1],
      [1, -1],
      [1, 1],
      [-1, 1]
    ],
    [
      [-1, -1],
      [1, 0],
      [1, 1],
      [-1, 1]
    ],
    [
      [-1, -1],
      [1, -1],
      [0, 1],
      [-1, 1]
    ],
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 0]
    ]
  ],
  t: [
    [
      [-1, -1, 3, 0],
      [1, -1, 0, 1],
      [1, 1, 1, 2],
      [-1, 1, 2, 3]
    ],
    [
      [-1, -1, 3, 0],
      [1, -1, 0, 1],
      [1, 1, 1, 2],
      [-1, 1, 2, 3]
    ],
    [
      [-1, -1, 3, 0],
      [1, -1, 0, 1],
      [1, 1, 1, 2],
      [-1, 1, 2, 3]
    ],
    [
      [-1, -1, 3, 0],
      [1, -1, 0, 1],
      [1, 1, 1, 2],
      [-1, 1, 2, 3]
    ]
  ]
};
var spinbonusRules = {
  none: {},
  stupid: {
    types: [
      "i1",
      "i2",
      "i3",
      "l3",
      "i5",
      "z",
      "l",
      "o",
      "s",
      "i",
      "j",
      "t",
      "oo"
    ],
    types_mini: ["t"]
  },
  all: {
    types: [
      "i1",
      "i2",
      "i3",
      "l3",
      "i5",
      "z",
      "l",
      "o",
      "s",
      "i",
      "j",
      "t",
      "oo"
    ],
    types_mini: ["t"]
  },
  "all+": {
    types: [
      "i1",
      "i2",
      "i3",
      "l3",
      "i5",
      "z",
      "l",
      "o",
      "s",
      "i",
      "j",
      "t",
      "oo"
    ],
    types_mini: ["t"]
  },
  "all-mini": {
    types: [
      "i1",
      "i2",
      "i3",
      "l3",
      "i5",
      "z",
      "l",
      "o",
      "s",
      "i",
      "j",
      "t",
      "oo"
    ],
    types_mini: ["t"]
  },
  "all-mini+": {
    types: [
      "i1",
      "i2",
      "i3",
      "l3",
      "i5",
      "z",
      "l",
      "o",
      "s",
      "i",
      "j",
      "t",
      "oo"
    ],
    types_mini: ["t"]
  },
  "mini-only": {
    types: [
      "i1",
      "i2",
      "i3",
      "l3",
      "i5",
      "z",
      "l",
      "o",
      "s",
      "i",
      "j",
      "t",
      "oo"
    ],
    types_mini: ["t"]
  },
  handheld: { types: ["t", "s", "z", "l", "j"], types_mini: ["t"] },
  "T-spins": { types: ["t"], types_mini: ["t"] },
  "T-spins+": { types: ["t"], types_mini: ["t"] }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/kicks/index.ts
var legal = (blocks, board) => {
  if (board.length === 0) return false;
  const boardWidth = board[0].length;
  const boardHeight = board.length;
  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    const x = block[0];
    const y = block[1];
    if (x < 0) return false;
    if (x >= boardWidth) return false;
    if (y < 0) return false;
    if (y >= boardHeight) return false;
    if (board[y][x]) return false;
  }
  return true;
};
var performKick = (kicktable, piece, pieceLocation, ao, maxMovement, blocks, startRotation, endRotation, board) => {
  try {
    const floorPieceY = Math.floor(pieceLocation[1]);
    const baseX = pieceLocation[0] - ao[0];
    const baseY = floorPieceY - ao[1];
    const initialBlocks = new Array(blocks.length);
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      initialBlocks[i] = [baseX + block[0], baseY - block[1]];
    }
    if (legal(initialBlocks, board)) return true;
    const kickID = `${startRotation}${endRotation}`;
    const table = kicks[kicktable];
    const customKicksetID = `${piece.toLowerCase()}_kicks`;
    const kickset = customKicksetID in table ? table[customKicksetID][kickID] : table.kicks[kickID];
    const testBlocks = new Array(blocks.length);
    for (let i = 0; i < kickset.length; i++) {
      const [dx, dy] = kickset[i];
      const newY = maxMovement ? pieceLocation[1] - dy - ao[1] : Math.ceil(pieceLocation[1]) - 0.1 - dy - ao[1];
      const floorNewY = Math.floor(newY);
      const movedBaseX = baseX + dx;
      for (let j = 0; j < blocks.length; j++) {
        const block = blocks[j];
        testBlocks[j] = [movedBaseX + block[0], floorNewY - block[1]];
      }
      if (legal(testBlocks, board)) {
        return {
          newLocation: [pieceLocation[0] + dx - ao[0], newY],
          kick: [dx, -dy],
          id: kickID,
          index: i
        };
      }
    }
    return false;
  } catch {
    return false;
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/tetromino/data.ts
var tetrominoes = {
  i1: {
    matrix: {
      w: 1,
      h: 1,
      dx: 0,
      dy: 1,
      data: [[[0, 0, 255]], [[0, 0, 255]], [[0, 0, 255]], [[0, 0, 255]]]
    },
    preview: { w: 1, h: 1, data: [[0, 0, 255]] }
  },
  i2: {
    matrix: {
      w: 2,
      h: 2,
      dx: 0,
      dy: 1,
      data: [
        [
          [0, 0, 199],
          [1, 0, 124]
        ],
        [
          [1, 0, 241],
          [1, 1, 31]
        ],
        [
          [1, 1, 124],
          [0, 1, 199]
        ],
        [
          [0, 1, 31],
          [0, 0, 241]
        ]
      ]
    },
    preview: {
      w: 2,
      h: 1,
      data: [
        [0, 0, 199],
        [1, 0, 124]
      ]
    }
  },
  i3: {
    matrix: {
      w: 3,
      h: 3,
      dx: 1,
      dy: 1,
      data: [
        [
          [0, 1, 199],
          [1, 1, 68],
          [2, 1, 124]
        ],
        [
          [1, 0, 241],
          [1, 1, 17],
          [1, 2, 31]
        ],
        [
          [2, 1, 124],
          [1, 1, 68],
          [0, 1, 199]
        ],
        [
          [1, 2, 31],
          [1, 1, 17],
          [1, 0, 241]
        ]
      ]
    },
    preview: {
      w: 3,
      h: 1,
      data: [
        [0, 0, 199],
        [1, 0, 68],
        [2, 0, 124]
      ]
    }
  },
  l3: {
    matrix: {
      w: 2,
      h: 2,
      dx: 0,
      dy: 1,
      data: [
        [
          [0, 0, 241],
          [0, 1, 39],
          [1, 1, 124]
        ],
        [
          [1, 0, 124],
          [0, 0, 201],
          [0, 1, 31]
        ],
        [
          [1, 1, 31],
          [1, 0, 114],
          [0, 0, 199]
        ],
        [
          [0, 1, 199],
          [1, 1, 156],
          [1, 0, 241]
        ]
      ]
    },
    preview: {
      w: 2,
      h: 2,
      data: [
        [0, 0, 241],
        [0, 1, 39],
        [1, 1, 124]
      ]
    }
  },
  i5: {
    matrix: {
      w: 5,
      h: 5,
      dx: 2,
      dy: 2,
      data: [
        [
          [0, 2, 199],
          [1, 2, 68],
          [2, 2, 68],
          [3, 2, 68],
          [4, 2, 124]
        ],
        [
          [2, 0, 241],
          [2, 1, 17],
          [2, 2, 17],
          [2, 3, 17],
          [2, 4, 31]
        ],
        [
          [4, 2, 124],
          [3, 2, 68],
          [2, 2, 68],
          [1, 2, 68],
          [0, 2, 199]
        ],
        [
          [2, 4, 31],
          [2, 3, 17],
          [2, 2, 17],
          [2, 1, 17],
          [2, 0, 241]
        ]
      ]
    },
    preview: {
      w: 5,
      h: 1,
      data: [
        [0, 0, 199],
        [1, 0, 68],
        [2, 0, 68],
        [3, 0, 68],
        [4, 0, 124]
      ]
    }
  },
  z: {
    matrix: {
      w: 3,
      h: 3,
      dx: 1,
      dy: 1,
      data: [
        [
          [0, 0, 199],
          [1, 0, 114],
          [1, 1, 39],
          [2, 1, 124]
        ],
        [
          [2, 0, 241],
          [2, 1, 156],
          [1, 1, 201],
          [1, 2, 31]
        ],
        [
          [2, 2, 124],
          [1, 2, 39],
          [1, 1, 114],
          [0, 1, 199]
        ],
        [
          [0, 2, 31],
          [0, 1, 201],
          [1, 1, 156],
          [1, 0, 241]
        ]
      ]
    },
    preview: {
      w: 3,
      h: 2,
      data: [
        [0, 0, 199],
        [1, 0, 114],
        [1, 1, 39],
        [2, 1, 124]
      ]
    }
  },
  l: {
    matrix: {
      w: 3,
      h: 3,
      dx: 1,
      dy: 1,
      data: [
        [
          [2, 0, 241],
          [0, 1, 199],
          [1, 1, 68],
          [2, 1, 156]
        ],
        [
          [2, 2, 124],
          [1, 0, 241],
          [1, 1, 17],
          [1, 2, 39]
        ],
        [
          [0, 2, 31],
          [2, 1, 124],
          [1, 1, 68],
          [0, 1, 201]
        ],
        [
          [0, 0, 199],
          [1, 2, 31],
          [1, 1, 17],
          [1, 0, 114]
        ]
      ]
    },
    preview: {
      w: 3,
      h: 2,
      data: [
        [2, 0, 241],
        [0, 1, 199],
        [1, 1, 68],
        [2, 1, 156]
      ]
    }
  },
  o: {
    matrix: {
      w: 2,
      h: 2,
      dx: 0,
      dy: 1,
      data: [
        [
          [0, 0, 193],
          [1, 0, 112],
          [0, 1, 7],
          [1, 1, 28]
        ],
        [
          [1, 0, 112],
          [1, 1, 28],
          [0, 0, 193],
          [0, 1, 7]
        ],
        [
          [1, 1, 28],
          [0, 1, 7],
          [1, 0, 112],
          [0, 0, 193]
        ],
        [
          [0, 1, 7],
          [0, 0, 193],
          [1, 1, 28],
          [1, 0, 112]
        ]
      ]
    },
    preview: {
      w: 2,
      h: 2,
      data: [
        [0, 0, 193],
        [1, 0, 112],
        [0, 1, 7],
        [1, 1, 28]
      ]
    }
  },
  s: {
    matrix: {
      w: 3,
      h: 3,
      dx: 1,
      dy: 1,
      data: [
        [
          [1, 0, 201],
          [2, 0, 124],
          [0, 1, 199],
          [1, 1, 156]
        ],
        [
          [2, 1, 114],
          [2, 2, 31],
          [1, 0, 241],
          [1, 1, 39]
        ],
        [
          [1, 2, 156],
          [0, 2, 199],
          [2, 1, 124],
          [1, 1, 201]
        ],
        [
          [0, 1, 39],
          [0, 0, 241],
          [1, 2, 31],
          [1, 1, 114]
        ]
      ]
    },
    preview: {
      w: 3,
      h: 2,
      data: [
        [1, 0, 201],
        [2, 0, 124],
        [0, 1, 199],
        [1, 1, 156]
      ]
    }
  },
  i: {
    matrix: {
      w: 4,
      h: 4,
      dx: 1,
      dy: 1,
      data: [
        [
          [0, 1, 199],
          [1, 1, 68],
          [2, 1, 68],
          [3, 1, 124]
        ],
        [
          [2, 0, 241],
          [2, 1, 17],
          [2, 2, 17],
          [2, 3, 31]
        ],
        [
          [3, 2, 124],
          [2, 2, 68],
          [1, 2, 68],
          [0, 2, 199]
        ],
        [
          [1, 3, 31],
          [1, 2, 17],
          [1, 1, 17],
          [1, 0, 241]
        ]
      ]
    },
    preview: {
      w: 4,
      h: 1,
      data: [
        [0, 0, 199],
        [1, 0, 68],
        [2, 0, 68],
        [3, 0, 124]
      ]
    }
  },
  j: {
    matrix: {
      w: 3,
      h: 3,
      dx: 1,
      dy: 1,
      data: [
        [
          [0, 0, 241],
          [0, 1, 39],
          [1, 1, 68],
          [2, 1, 124]
        ],
        [
          [2, 0, 124],
          [1, 0, 201],
          [1, 1, 17],
          [1, 2, 31]
        ],
        [
          [2, 2, 31],
          [2, 1, 114],
          [1, 1, 68],
          [0, 1, 199]
        ],
        [
          [0, 2, 199],
          [1, 2, 156],
          [1, 1, 17],
          [1, 0, 241]
        ]
      ]
    },
    preview: {
      w: 3,
      h: 2,
      data: [
        [0, 0, 241],
        [0, 1, 39],
        [1, 1, 68],
        [2, 1, 124]
      ]
    }
  },
  t: {
    matrix: {
      w: 3,
      h: 3,
      dx: 1,
      dy: 1,
      data: [
        [
          [1, 0, 241],
          [0, 1, 199],
          [1, 1, 164],
          [2, 1, 124]
        ],
        [
          [2, 1, 124],
          [1, 0, 241],
          [1, 1, 41],
          [1, 2, 31]
        ],
        [
          [1, 2, 31],
          [2, 1, 124],
          [1, 1, 74],
          [0, 1, 199]
        ],
        [
          [0, 1, 199],
          [1, 2, 31],
          [1, 1, 146],
          [1, 0, 241]
        ]
      ]
    },
    preview: {
      w: 3,
      h: 2,
      data: [
        [1, 0, 241],
        [0, 1, 199],
        [1, 1, 164],
        [2, 1, 124]
      ]
    }
  },
  oo: {
    matrix: {
      w: 4,
      h: 4,
      dx: 1,
      dy: 1,
      data: [
        [
          [0, 1, 193],
          [1, 1, 64],
          [2, 1, 64],
          [3, 1, 112],
          [0, 2, 7],
          [1, 2, 4],
          [2, 2, 4],
          [3, 2, 28]
        ],
        [
          [2, 0, 112],
          [2, 1, 16],
          [2, 2, 16],
          [2, 3, 28],
          [1, 0, 193],
          [1, 1, 1],
          [1, 2, 1],
          [1, 3, 7]
        ],
        [
          [3, 2, 28],
          [2, 2, 68],
          [1, 2, 68],
          [0, 2, 7],
          [3, 1, 112],
          [2, 1, 64],
          [1, 1, 64],
          [0, 1, 193]
        ],
        [
          [1, 3, 7],
          [1, 2, 1],
          [1, 1, 1],
          [1, 0, 193],
          [2, 3, 28],
          [2, 2, 16],
          [2, 1, 16],
          [2, 0, 112]
        ]
      ]
    },
    preview: {
      w: 4,
      h: 2,
      data: [
        [0, 0, 193],
        [1, 0, 64],
        [2, 0, 64],
        [3, 0, 112],
        [0, 1, 7],
        [1, 1, 4],
        [2, 1, 4],
        [3, 1, 28]
      ]
    },
    xweight: 1
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/tetromino/index.ts
var Tetromino = class {
  #rotation;
  symbol;
  states;
  location;
  locking;
  lockResets;
  rotResets;
  safeLock;
  highestY;
  fallingRotations;
  totalRotations;
  irs;
  ihs;
  aox;
  aoy;
  keys;
  #legalAt(board, x, y) {
    const blocks = this.blocks;
    if (board.length === 0) return false;
    const boardWidth = board[0].length;
    const boardHeight = board.length;
    for (let i = 0; i < this.blocks.length; i++) {
      const block = blocks[i];
      const abs_x = x + block[0];
      const abs_y = y - block[1];
      if (abs_x < 0) return false;
      if (abs_x >= boardWidth) return false;
      if (abs_y < 0) return false;
      if (abs_y >= boardHeight) return false;
      if (board[abs_y][abs_x]) return false;
    }
    return true;
  }
  constructor(options) {
    this.rotation = options.initialRotation;
    this.symbol = options.symbol;
    const tetromino = tetrominoes[this.symbol.toLowerCase()];
    this.states = tetromino.matrix.data;
    this.location = [
      Math.floor(options.boardWidth / 2 - tetromino.matrix.w / 2),
      options.boardHeight + 2.04
    ];
    this.locking = 0;
    this.lockResets = 0;
    this.rotResets = 0;
    this.safeLock = options.from?.safeLock ?? 0;
    this.highestY = options.boardHeight + 2;
    this.fallingRotations = 0;
    this.totalRotations = 0;
    this.irs = options.from?.irs ?? 0;
    this.ihs = options.from?.ihs ?? false;
    this.aox = 0;
    this.aoy = 0;
    this.keys = 0;
  }
  get blocks() {
    return this.states[Math.min(this.rotation, this.states.length)];
  }
  get absoluteBlocks() {
    const blocks = this.blocks;
    const abs = new Array(blocks.length);
    const x = this.location[0];
    const y = this.y;
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      abs[i] = [block[0] + x, -block[1] + y];
    }
    return abs;
  }
  absoluteAt({
    x = this.location[0],
    y = this.location[1],
    rotation = this.rotation
  }) {
    const normalizedRotation = (rotation % 4 + 4) % 4;
    const state = this.states[normalizedRotation];
    const abs = new Array(state.length);
    const yFloor = Math.floor(y);
    for (let i = 0; i < state.length; i++) {
      const block = state[i];
      abs[i] = [block[0] + x, -block[1] + yFloor];
    }
    return abs;
  }
  get rotation() {
    return this.#rotation % 4;
  }
  set rotation(value) {
    this.#rotation = value % 4;
  }
  get x() {
    return this.location[0];
  }
  set x(value) {
    this.location[0] = value;
  }
  get y() {
    return Math.floor(this.location[1]);
  }
  set y(value) {
    this.location[1] = value;
  }
  isStupidSpinPosition(board) {
    return !this.#legalAt(board, this.location[0], this.y - 1);
  }
  isAllSpinPosition(board) {
    return !this.#legalAt(board, this.location[0] - 1, this.y) && !this.#legalAt(board, this.location[0] + 1, this.y) && !this.#legalAt(board, this.location[0], this.y + 1) && !this.#legalAt(board, this.location[0], this.y - 1);
  }
  rotate(board, kickTable, amt, maxMovement) {
    const rotatedBlocks = this.states[(this.rotation + amt) % 4];
    const kickRes = performKick(
      kickTable,
      this.symbol,
      this.location,
      [this.aox, this.aoy],
      maxMovement,
      rotatedBlocks,
      this.rotation,
      (this.rotation + amt) % 4,
      board
    );
    if (typeof kickRes === "object") {
      this.location = [...kickRes.newLocation];
    }
    if (kickRes) {
      this.rotation = this.rotation + amt;
      return kickRes;
    }
    return false;
  }
  moveRight(board) {
    if (this.#legalAt(board, this.location[0] + 1, this.y)) {
      this.location[0]++;
      return true;
    }
    return false;
  }
  moveLeft(board) {
    if (this.#legalAt(board, this.location[0] - 1, this.y)) {
      this.location[0]--;
      return true;
    }
    return false;
  }
  dasRight(board) {
    if (this.moveRight(board)) {
      while (this.moveRight(board)) {
      }
      return true;
    }
    return false;
  }
  dasLeft(board) {
    if (this.moveLeft(board)) {
      while (this.moveLeft(board)) {
      }
      return true;
    }
    return false;
  }
  softDrop(board) {
    const start = this.location[1];
    while (this.#legalAt(board, this.location[0], this.y - 1)) {
      this.location[1]--;
    }
    return start !== this.location[1];
  }
  snapshot() {
    return {
      aox: this.aox,
      aoy: this.aoy,
      fallingRotations: this.fallingRotations,
      highestY: this.highestY,
      ihs: this.ihs,
      irs: this.irs,
      keys: this.keys,
      rotation: this.rotation,
      location: deepCopy(this.location),
      locking: this.locking,
      lockResets: this.lockResets,
      rotResets: this.rotResets,
      safeLock: this.safeLock,
      symbol: this.symbol,
      totalRotations: this.totalRotations
    };
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/polyfills/index.ts
var polyfills;
((polyfills2) => {
  class Map2 {
    #entries = [];
    constructor(iterable) {
      if (iterable) {
        for (const [key, value] of iterable) {
          this.set(key, value);
        }
      }
    }
    get size() {
      return this.#entries.length;
    }
    set = (key, value) => {
      const index = this.#entries.findIndex(([k]) => k === key);
      if (index !== -1) {
        this.#entries[index][1] = value;
      } else {
        this.#entries.push([key, value]);
      }
      return this;
    };
    get = (key) => {
      const entry = this.#entries.find(([k]) => k === key);
      return entry ? entry[1] : void 0;
    };
    has = (key) => {
      return this.#entries.some(([k]) => k === key);
    };
    delete = (key) => {
      const index = this.#entries.findIndex(([k]) => k === key);
      if (index !== -1) {
        this.#entries.splice(index, 1);
        return true;
      }
      return false;
    };
    clear = () => {
      this.#entries = [];
    };
    forEach = (callback, thisArg) => {
      const entriesCopy = this.#entries.slice();
      for (const [key, value] of entriesCopy) {
        callback.call(thisArg, value, key, this);
      }
    };
    *entries() {
      for (const entry of this.#entries) {
        yield entry;
      }
    }
    *keys() {
      for (const [key] of this.#entries) {
        yield key;
      }
    }
    *values() {
      for (const [, value] of this.#entries) {
        yield value;
      }
    }
    [Symbol.iterator] = function* () {
      yield* this.entries();
    };
  }
  polyfills2.Map = Map2;
})(polyfills || (polyfills = {}));

// ../tetrio-replay-video/vendor/triangle/engine/utils/rng/index.ts
var RNG = class _RNG {
  static #MODULUS = 2147483647;
  static #MULTIPLIER = 16807;
  static #MAX_FLOAT = 2147483646;
  #value;
  index = 0;
  constructor(seed) {
    this.#value = seed % _RNG.#MODULUS;
    if (this.#value <= 0) {
      this.#value += _RNG.#MAX_FLOAT;
    }
    this.next = this.next.bind(this);
    this.nextFloat = this.nextFloat.bind(this);
    this.shuffleArray = this.shuffleArray.bind(this);
    this.updateFromIndex = this.updateFromIndex.bind(this);
    this.clone = this.clone.bind(this);
  }
  next() {
    this.index++;
    return this.#value = _RNG.#MULTIPLIER * this.#value % _RNG.#MODULUS;
  }
  nextFloat() {
    return (this.next() - 1) / _RNG.#MAX_FLOAT;
  }
  shuffleArray(array) {
    if (array.length === 0) {
      return array;
    }
    for (let i = array.length - 1; i !== 0; i--) {
      const r = Math.floor(this.nextFloat() * (i + 1));
      [array[i], array[r]] = [array[r], array[i]];
    }
    return array;
  }
  get seed() {
    return this.#value;
  }
  set seed(value) {
    this.#value = value % _RNG.#MODULUS;
    if (this.#value <= 0) {
      this.#value += _RNG.#MAX_FLOAT;
    }
  }
  updateFromIndex(index) {
    while (this.index < index) {
      this.next();
    }
  }
  clone() {
    return new _RNG(this.#value);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/utils/index.ts
function deepCopy(obj, handlers) {
  if (obj === null || typeof obj !== "object") {
    return obj;
  }
  if (handlers) {
    for (let i = 0, n = handlers.length; i < n; i++) {
      const h = handlers[i];
      if (obj instanceof h.type) {
        return h.copy(obj);
      }
    }
  }
  if (Array.isArray(obj)) {
    const arr = obj;
    const len = arr.length;
    const out2 = new Array(len);
    for (let i = 0; i < len; i++) {
      out2[i] = deepCopy(arr[i], handlers);
    }
    return out2;
  }
  const src = obj;
  const out = {};
  for (const k in src) {
    if (Object.prototype.hasOwnProperty.call(src, k)) {
      out[k] = deepCopy(src[k], handlers);
    }
  }
  return out;
}

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/core.ts
var Bag = class {
  rng;
  id = 0;
  extra = [];
  lastGenerated = null;
  constructor(seed) {
    this.rng = new RNG(seed);
  }
  snapshot() {
    return {
      rng: this.rng.seed,
      id: this.id,
      extra: this.extra.slice(),
      lastGenerated: this.lastGenerated
    };
  }
  // note: not static because of inheritance
  fromSnapshot(snapshot) {
    this.rng = new RNG(snapshot.rng);
    this.id = snapshot.id;
    this.extra = snapshot.extra.slice();
    this.lastGenerated = snapshot.lastGenerated;
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/bag7.ts
var Bag7 = class extends Bag {
  next() {
    return this.rng.shuffleArray([
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */
    ]);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/bag7-1.ts
var Bag7Plus1 = class extends Bag {
  next() {
    return this.rng.shuffleArray([
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */,
      ["z" /* Z */, "l" /* L */, "o" /* O */, "s" /* S */, "i" /* I */, "j" /* J */, "t" /* T */][Math.floor(this.rng.nextFloat() * 7)]
    ]);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/bag7-2.ts
var Bag7Plus2 = class extends Bag {
  next() {
    return this.rng.shuffleArray([
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */,
      ["z" /* Z */, "l" /* L */, "o" /* O */, "s" /* S */, "i" /* I */, "j" /* J */, "t" /* T */][Math.floor(this.rng.nextFloat() * 7)],
      ["z" /* Z */, "l" /* L */, "o" /* O */, "s" /* S */, "i" /* I */, "j" /* J */, "t" /* T */][Math.floor(this.rng.nextFloat() * 7)]
    ]);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/bag7-x.ts
var Bag7PlusX = class _Bag7PlusX extends Bag {
  static #extraPieceCount = [3, 2, 1, 1];
  next() {
    const extra = _Bag7PlusX.#extraPieceCount[this.id++] ?? 0;
    if (this.extra.length < extra)
      this.extra = this.rng.shuffleArray([
        "z" /* Z */,
        "l" /* L */,
        "o" /* O */,
        "s" /* S */,
        "i" /* I */,
        "j" /* J */,
        "t" /* T */
      ]);
    return this.rng.shuffleArray([
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */,
      ...this.extra.splice(0, extra)
    ]);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/bag14.ts
var Bag14 = class extends Bag {
  next() {
    return this.rng.shuffleArray([
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */,
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */
    ]);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/classic.ts
var Classic = class _Classic extends Bag {
  static #TETROMINOS = [
    "z" /* Z */,
    "l" /* L */,
    "o" /* O */,
    "s" /* S */,
    "i" /* I */,
    "j" /* J */,
    "t" /* T */
  ];
  next() {
    let index = Math.floor(
      this.rng.nextFloat() * (_Classic.#TETROMINOS.length + 1)
    );
    if (index === this.lastGenerated || index >= _Classic.#TETROMINOS.length) {
      index = Math.floor(this.rng.nextFloat() * _Classic.#TETROMINOS.length);
    }
    this.lastGenerated = index;
    return [_Classic.#TETROMINOS[index]];
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/pairs.ts
var Pairs = class extends Bag {
  next() {
    const s = this.rng.shuffleArray([
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */
    ]);
    const pairs = this.rng.shuffleArray([s[0], s[0], s[0], s[1], s[1], s[1]]);
    return pairs;
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/random.ts
var Random = class extends Bag {
  next() {
    const TETROMINOS = [
      "z" /* Z */,
      "l" /* L */,
      "o" /* O */,
      "s" /* S */,
      "i" /* I */,
      "j" /* J */,
      "t" /* T */
    ];
    return [TETROMINOS[Math.floor(this.rng.nextFloat() * TETROMINOS.length)]];
  }
};

// stub:bag-stub
var ZenithBag = class {
  constructor() {
    throw new Error("QP rules not included");
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/rng/index.ts
var rngMap = {
  "7-bag": Bag7,
  "14-bag": Bag14,
  classic: Classic,
  pairs: Pairs,
  "total mayhem": Random,
  "7+1-bag": Bag7Plus1,
  "7+2-bag": Bag7Plus2,
  "7+x-bag": Bag7PlusX,
  zenith: ZenithBag
  // [trv]
};

// ../tetrio-replay-video/vendor/triangle/engine/queue/index.ts
var Queue = class extends Array {
  seed;
  type;
  bag;
  #minLength;
  repopulateListener = null;
  noSZO = false;
  static get [Symbol.species]() {
    return Array;
  }
  constructor(options) {
    super();
    this.seed = options.seed;
    this.type = options.type;
    this.noSZO = !!options.noSZO;
    this.reset();
    this.minLength = options.minLength;
  }
  reset() {
    this.bag = new rngMap[this.type](this.seed);
    if (this.noSZO) {
      const first = this.bag.next();
      const bad = /* @__PURE__ */ new Set(["s", "z", "o"]);
      for (let i = 0; i < first.length && bad.has(first[0]); i++) first.push(first.shift());
      this.push(...first);
    }
    this.#repopulate();
  }
  /** @internal */
  clear() {
    this.length = 0;
  }
  onRepopulate(listener) {
    this.repopulateListener = listener;
  }
  get minLength() {
    return this.#minLength;
  }
  set minLength(val) {
    this.#minLength = val;
    this.#repopulate();
  }
  get next() {
    return this[0];
  }
  shift() {
    this.#repopulate();
    const val = super.shift();
    return val;
  }
  /** @internal */
  repopulateOnce() {
    const newValues = this.bag.next();
    this.push(...newValues);
    return [...newValues];
  }
  #repopulate() {
    const added = [];
    while (this.length < this.minLength) {
      added.push(...this.repopulateOnce());
    }
    if (this.repopulateListener && added.length) {
      this.repopulateListener(added);
    }
  }
  snapshot() {
    return {
      value: Array.from(this),
      bag: this.bag.snapshot()
    };
  }
  fromSnapshot(snapshot) {
    this.bag.fromSnapshot(snapshot.bag);
    this.splice(0, this.length, ...snapshot.value);
  }
  raw() {
    return Array.from(this);
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/board/index.ts
var Board = class {
  state;
  #height;
  #width;
  #buffer;
  constructor(options) {
    this.#width = options.width;
    this.#height = options.height;
    this.#buffer = options.buffer;
    const fullHeight = this.fullHeight;
    const width = this.width;
    this.state = new Array(fullHeight);
    for (let y = 0; y < fullHeight; y++) {
      this.state[y] = new Array(width).fill(null);
    }
  }
  get height() {
    return this.#height;
  }
  set height(value) {
    this.#height = value;
  }
  get width() {
    return this.#width;
  }
  set width(value) {
    this.#width = value;
  }
  get buffer() {
    return this.#buffer;
  }
  set buffer(value) {
    this.#buffer = value;
  }
  get fullHeight() {
    return this.height + this.buffer;
  }
  occupied(x, y) {
    return x < 0 || y < 0 || x >= this.width || y >= this.fullHeight || this.state[y][x] !== null;
  }
  add(...blocks) {
    for (let i = 0; i < blocks.length; i++) {
      const [item, x, y] = blocks[i];
      if (y < 0 || y >= this.fullHeight || x < 0 || x >= this.width) continue;
      this.state[y][x] = item;
    }
  }
  clearLines() {
    let garbageCleared = 0;
    const lines = [];
    const fullHeight = this.fullHeight;
    const width = this.width;
    for (let idx = 0; idx < fullHeight; idx++) {
      const row = this.state[idx];
      let isFullLine = true;
      let hasGarbage = false;
      for (let x = 0; x < width; x++) {
        const block = row[x];
        if (block === null || block.mino === "bomb" /* BOMB */ || block.mino === "gbd" /* UNCLEARABLE */) {
          isFullLine = false;
          break;
        }
        if (block.mino === "gb" /* GARBAGE */) hasGarbage = true;
      }
      if (isFullLine) {
        lines.push(idx);
        if (idx > 0) {
          const rowAbove = this.state[idx - 1];
          for (let x = 0; x < width; x++) {
            const block = rowAbove[x];
            if (block) {
              block.connections |= 8;
              if (block.connections & 2) block.connections &= 15;
            }
          }
        }
        if (idx < fullHeight - 1) {
          const rowBelow = this.state[idx + 1];
          for (let x = 0; x < width; x++) {
            const block = rowBelow[x];
            if (block) {
              block.connections |= 2;
              if (block.connections & 8) block.connections &= 15;
            }
          }
        }
        if (hasGarbage) garbageCleared++;
      }
    }
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      this.state.splice(line, 1);
      this.state.push(new Array(this.width).fill(null));
    }
    return { lines: lines.length, garbageCleared, rows: lines };
  }
  clearBombs(placedBlocks) {
    let lowestY = this.fullHeight;
    for (let i = 0; i < placedBlocks.length; i++) {
      const y = placedBlocks[i][1];
      if (y < lowestY) lowestY = y;
    }
    if (lowestY === 0) return { lines: 0, garbageCleared: 0 };
    const bombColumns = [];
    for (let i = 0; i < placedBlocks.length; i++) {
      const [x, y] = placedBlocks[i];
      if (y === lowestY && this.state[y - 1][x]?.mino === "bomb" /* BOMB */) {
        bombColumns.push(x);
      }
    }
    if (bombColumns.length === 0) return { lines: 0, garbageCleared: 0 };
    const lines = [];
    while (lowestY > 0) {
      let hasBomb = false;
      for (let i = 0; i < bombColumns.length; i++) {
        const col = bombColumns[i];
        if (this.state[lowestY - 1][col]?.mino === "bomb" /* BOMB */) {
          hasBomb = true;
          break;
        }
      }
      if (!hasBomb) break;
      lines.push(--lowestY);
    }
    if (lines.length === 0) return { lines: 0, garbageCleared: 0 };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      this.state.splice(line, 1);
      this.state.push(new Array(this.width).fill(null));
    }
    return { lines: lines.length, garbageCleared: lines.length };
  }
  clearBombsAndLines(placedBlocks) {
    const bombs = this.clearBombs(placedBlocks);
    const lines = this.clearLines();
    return {
      lines: lines.lines + bombs.lines,
      garbageCleared: bombs.garbageCleared + lines.garbageCleared
    };
  }
  get perfectClear() {
    return this.state.every((row) => row.every((block) => block === null));
  }
  insertGarbage({
    amount,
    size,
    column,
    bombs,
    isBeginning,
    isEnd
  }) {
    const width = this.width;
    const rows = new Array(amount);
    for (let y = 0; y < amount; y++) {
      const row = new Array(width);
      for (let x = 0; x < width; x++) {
        if (x >= column && x < column + size) {
          row[x] = bombs ? { mino: "bomb" /* BOMB */, connections: 0 } : null;
        } else {
          let connection = 0;
          if (isEnd && y === 0) connection |= 2;
          if (isBeginning && y === amount - 1) connection |= 8;
          if (x === 0) connection |= 1;
          if (x === width - 1) connection |= 4;
          if (x === column - 1) connection |= 4;
          if (x === column + size) connection |= 1;
          row[x] = { mino: "gb" /* GARBAGE */, connections: connection };
        }
      }
      rows[y] = row;
    }
    this.state.splice(0, 0, ...rows);
    this.state.splice(this.fullHeight - amount - 1, amount);
  }
  reset() {
    const fullHeight = this.fullHeight;
    const width = this.width;
    this.state = new Array(fullHeight);
    for (let y = 0; y < fullHeight; y++) {
      this.state[y] = new Array(width).fill(null);
    }
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/constants/index.ts
var constants;
((constants2) => {
  let flags;
  ((flags2) => {
    flags2.ROTATION_LEFT = 1;
    flags2.ROTATION_RIGHT = 2;
    flags2.ROTATION_180 = 4;
    flags2.ROTATION_SPIN = 8;
    flags2.ROTATION_MINI = 16;
    flags2.ROTATION_SPIN_ALL = 32;
    flags2.ROTATION_ALL = flags2.ROTATION_LEFT | flags2.ROTATION_RIGHT | flags2.ROTATION_180 | flags2.ROTATION_SPIN | flags2.ROTATION_MINI | flags2.ROTATION_SPIN_ALL;
    flags2.STATE_WALL = 64;
    flags2.STATE_SLEEP = 128;
    flags2.STATE_FLOOR = 256;
    flags2.STATE_NODRAW = 512;
    flags2.STATE_ALL = flags2.STATE_WALL | flags2.STATE_SLEEP | flags2.STATE_FLOOR | flags2.STATE_NODRAW;
    flags2.ACTION_IHS = 1024;
    flags2.ACTION_FORCELOCK = 2048;
    flags2.ACTION_SOFTDROP = 4096;
    flags2.ACTION_MOVE = 8192;
    flags2.ACTION_ROTATE = 16384;
    flags2.FLAGS_COUNT = 15;
  })(flags = constants2.flags || (constants2.flags = {}));
})(constants || (constants = {}));

// ../tetrio-replay-video/vendor/triangle/engine/garbage/legacy.ts
var columnWidth = (width, garbageHoleSize) => {
  return Math.max(0, width - (garbageHoleSize - 1));
};
var LegacyGarbageQueue = class {
  options;
  queue;
  lastTankTime = 0;
  lastColumn = null;
  rng;
  // for opener phase calculations
  sent = 0;
  constructor(options) {
    this.options = deepCopy(options);
    if (!this.options.cap.absolute)
      this.options.cap.absolute = Number.MAX_SAFE_INTEGER;
    this.queue = [];
    this.rng = new RNG(this.options.seed);
  }
  snapshot() {
    return {
      seed: this.rng.seed,
      lastTankTime: this.lastTankTime,
      lastColumn: this.lastColumn,
      sent: this.sent,
      queue: deepCopy(this.queue),
      hasChangedColumn: false,
      lastReceivedCount: 0
    };
  }
  fromSnapshot(snapshot) {
    this.queue = deepCopy(snapshot.queue);
    this.lastTankTime = snapshot.lastTankTime;
    this.lastColumn = snapshot.lastColumn;
    this.rng = new RNG(snapshot.seed);
    this.sent = snapshot.sent;
  }
  rngex() {
    return this.rng.nextFloat();
  }
  get size() {
    let total = 0;
    for (let i = 0; i < this.queue.length; i++) total += this.queue[i].amount;
    return total;
  }
  receive(...args) {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg.amount > 0) this.queue.push(arg);
    }
    const cap = this.options.cap.absolute;
    let total = 0;
    for (let i = 0; i < this.queue.length; i++) total += this.queue[i].amount;
    while (total > cap) {
      const excess = total - cap;
      const lastIndex = this.queue.length - 1;
      const last = this.queue[lastIndex];
      if (last.amount <= excess) {
        total -= last.amount;
        this.queue.pop();
      } else {
        last.amount -= excess;
        total -= excess;
      }
    }
  }
  confirm(cid, gameid, frame) {
    const obj = this.queue.find((g) => g.cid === cid && g.gameid === gameid);
    if (!obj) return false;
    obj.frame = frame;
    obj.confirmed = true;
    return true;
  }
  cancel(amount, pieceCount, legacy = {}) {
    let send = amount, cancel = 0;
    const cancelled = [];
    let currentSize = 0;
    for (let i = 0; i < this.queue.length; i++)
      currentSize += this.queue[i].amount;
    if (pieceCount + 1 <= this.options.openerPhase - (legacy.openerPhase ? 1 : 0) && currentSize >= this.sent)
      cancel += amount;
    while ((send > 0 || cancel > 0) && this.queue.length > 0) {
      this.queue[0].amount--;
      currentSize--;
      if (cancelled.length === 0 || cancelled[cancelled.length - 1].cid !== this.queue[0].cid) {
        cancelled.push({ ...this.queue[0], amount: 1 });
      } else {
        cancelled[cancelled.length - 1].amount++;
      }
      if (this.queue[0].amount <= 0) this.queue.shift();
      if (send > 0) send--;
      else cancel--;
    }
    this.sent += send;
    return [send, cancelled];
  }
  /**
   * This function does NOT take into account messiness on timeout.
   * The first garbage hole will be correct,
   * but subsequent holes depend on whether or not garbage is cancelled.
   */
  predict() {
    const rng = this.rng.clone();
    const rngex = rng.nextFloat.bind(rng);
    let lastColumn = this.lastColumn;
    const reroll = () => {
      lastColumn = this.#__internal_rerollColumn(lastColumn, rngex);
      return lastColumn;
    };
    const result = this.#__internal_tank(
      deepCopy(this.queue),
      () => lastColumn,
      rngex,
      reroll,
      -Number.MIN_SAFE_INTEGER,
      Number.MAX_SAFE_INTEGER,
      false
    );
    return result.res;
  }
  get nextColumn() {
    const rng = this.rng.clone();
    if (this.lastColumn === null)
      return this.#__internal_rerollColumn(null, rng.nextFloat.bind(rng));
    return this.lastColumn;
  }
  #__internal_rerollColumn(current, rngex) {
    let col;
    const cols = columnWidth(
      this.options.boardWidth,
      this.options.garbage.holeSize
    );
    if (this.options.messiness.nosame && current !== null) {
      col = Math.floor(rngex() * (cols - 1));
      if (col >= current) col++;
    } else {
      col = Math.floor(rngex() * cols);
    }
    return col;
  }
  #rerollColumn() {
    const col = this.#__internal_rerollColumn(
      this.lastColumn,
      this.rngex.bind(this)
    );
    this.lastColumn = col;
    return col;
  }
  #__internal_tank(queue, lastColumn, rngex, reroll, frame, cap, hard) {
    if (queue.length === 0) return { res: [], lastColumn, queue };
    const res = [];
    queue = queue.sort((a, b) => a.frame - b.frame);
    if (this.options.messiness.timeout && frame >= this.lastTankTime + this.options.messiness.timeout) {
      reroll();
      this.lastTankTime = frame;
    }
    let total = 0;
    while (total < cap && queue.length > 0) {
      const item = deepCopy(queue[0]);
      if (item.frame + this.options.garbage.speed > (hard ? frame : frame - 1))
        break;
      total += item.amount;
      let exausted = false;
      if (total > cap) {
        const excess = total - cap;
        queue[0].amount = excess;
        item.amount -= excess;
      } else {
        queue.shift();
        exausted = true;
      }
      for (let i = 0; i < item.amount; i++) {
        const r = lastColumn() === null || rngex() < this.options.messiness.within;
        res.push({
          ...item,
          id: item.cid,
          amount: 1,
          column: r ? reroll() : lastColumn()
        });
      }
      if (exausted && rngex() < this.options.messiness.change) {
        reroll();
      }
    }
    return {
      res,
      queue
    };
  }
  tank(frame, cap, hard) {
    const { res, queue } = this.#__internal_tank(
      this.queue,
      () => this.lastColumn,
      this.rngex.bind(this),
      this.#rerollColumn.bind(this),
      frame,
      cap,
      hard
    );
    this.queue = queue;
    const output = new Array(res.length);
    for (let i = 0; i < res.length; i++) {
      output[i] = { ...res[i], bombs: this.options.bombs };
    }
    return output;
  }
  round(amount) {
    switch (this.options.rounding) {
      case "down":
        return Math.floor(amount);
      case "rng": {
        const floored = Math.floor(amount);
        if (floored === amount) return floored;
        const decimal = amount - floored;
        return floored + (this.rngex() < decimal ? 1 : 0);
      }
      default:
        throw new Error(`Invalid rounding mode ${this.options.rounding}`);
    }
  }
  reset() {
    this.queue = [];
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/garbage/index.ts
var GarbageQueue = class {
  options;
  queue;
  lastTankTime = 0;
  lastColumn = null;
  hasChangedColumn = false;
  lastReceivedCount = 0;
  rng;
  // for opener phase calculations
  sent = 0;
  constructor(options) {
    this.options = deepCopy(options);
    if (!this.options.cap.absolute)
      this.options.cap.absolute = Number.MAX_SAFE_INTEGER;
    this.queue = [];
    this.rng = new RNG(this.options.seed);
  }
  snapshot() {
    return {
      seed: this.rng.seed,
      lastTankTime: this.lastTankTime,
      lastColumn: this.lastColumn,
      sent: this.sent,
      hasChangedColumn: this.hasChangedColumn,
      lastReceivedCount: this.lastReceivedCount,
      queue: deepCopy(this.queue)
    };
  }
  fromSnapshot(snapshot) {
    this.queue = deepCopy(snapshot.queue);
    this.lastTankTime = snapshot.lastTankTime;
    this.lastColumn = snapshot.lastColumn;
    this.rng = new RNG(snapshot.seed);
    this.sent = snapshot.sent;
    this.hasChangedColumn = snapshot.hasChangedColumn;
    this.lastReceivedCount = snapshot.lastReceivedCount;
  }
  rngex() {
    return this.rng.nextFloat();
  }
  get size() {
    let total = 0;
    for (let i = 0; i < this.queue.length; i++) total += this.queue[i].amount;
    return total;
  }
  resetReceivedCount() {
    this.lastReceivedCount = 0;
  }
  receive(...args) {
    for (let i = 0; i < args.length; i++) {
      const arg = args[i];
      if (arg.amount > 0) this.queue.push(arg);
    }
    const cap = this.options.cap.absolute;
    let total = 0;
    for (let i = 0; i < this.queue.length; i++) total += this.queue[i].amount;
    while (total > cap) {
      const excess = total - cap;
      const lastIndex = this.queue.length - 1;
      const last = this.queue[lastIndex];
      if (last.amount <= excess) {
        total -= last.amount;
        this.queue.pop();
      } else {
        last.amount -= excess;
        total -= excess;
      }
    }
  }
  confirm(cid, gameid, frame) {
    const obj = this.queue.find((g) => g.cid === cid && g.gameid === gameid);
    if (!obj) return false;
    obj.frame = frame;
    obj.confirmed = true;
    return true;
  }
  cancel(amount, pieceCount, legacy = {}) {
    let send = amount, cancel = 0;
    const cancelled = [];
    let currentSize = 0;
    for (let i = 0; i < this.queue.length; i++)
      currentSize += this.queue[i].amount;
    if (pieceCount + 1 <= this.options.openerPhase - (legacy.openerPhase ? 1 : 0) && currentSize >= this.sent)
      cancel += amount;
    while ((send > 0 || cancel > 0) && this.queue.length > 0) {
      this.queue[0].amount--;
      if (cancelled.length === 0 || cancelled[cancelled.length - 1].cid !== this.queue[0].cid) {
        cancelled.push({ ...this.queue[0], amount: 1 });
      } else {
        cancelled[cancelled.length - 1].amount++;
      }
      if (this.queue[0].amount <= 0) {
        this.queue.shift();
        if (this.rngex() < this.options.messiness.change) {
          this.#reroll_column();
          this.hasChangedColumn = true;
        }
      }
      if (send > 0) send--;
      else cancel--;
    }
    this.sent += send;
    return [send, cancelled];
  }
  get #columnWidth() {
    return Math.max(
      0,
      this.options.boardWidth - (this.options.garbage.holeSize - 1)
    );
  }
  #reroll_column() {
    const centerBuffer = this.options.messiness.center ? Math.round(this.options.boardWidth / 5) : 0;
    let col;
    if (this.options.messiness.nosame && this.lastColumn !== null) {
      col = centerBuffer + Math.floor(this.rngex() * (this.#columnWidth - 1 - 2 * centerBuffer));
      if (col >= this.lastColumn) col++;
    } else {
      col = centerBuffer + Math.floor(this.rngex() * (this.#columnWidth - 2 * centerBuffer));
    }
    this.lastColumn = col;
    return col;
  }
  tank(frame, cap, hard) {
    if (this.queue.length === 0) return [];
    const res = [];
    this.queue = this.queue.sort((a, b) => a.frame - b.frame);
    if (this.options.messiness.timeout && frame >= this.lastTankTime + this.options.messiness.timeout) {
      this.#reroll_column();
      this.hasChangedColumn = true;
    }
    const tankAll = false;
    const lines = tankAll ? 400 : Math.floor(Math.min(cap, this.options.cap.max));
    for (let i = 0; i < lines && this.queue.length !== 0; i++) {
      const item = this.queue[0];
      if (item.frame + this.options.garbage.speed > (hard ? frame : frame - 1))
        break;
      item.amount--;
      this.lastReceivedCount++;
      let col = this.lastColumn;
      if ((col === null || this.rngex() < this.options.messiness.within) && !this.hasChangedColumn) {
        col = this.#reroll_column();
        this.hasChangedColumn = true;
      }
      res.push({
        ...item,
        amount: 1,
        column: col,
        id: item.cid
      });
      this.hasChangedColumn = false;
      if (item.amount <= 0) {
        this.queue.shift();
        if (this.rngex() < this.options.messiness.change) {
          this.#reroll_column();
          this.hasChangedColumn = true;
        }
      }
    }
    return res;
  }
  round(amount) {
    switch (this.options.rounding) {
      case "down":
        return Math.floor(amount);
      case "rng": {
        const floored = Math.floor(amount);
        if (floored === amount) return floored;
        const decimal = amount - floored;
        return floored + (this.rngex() < decimal ? 1 : 0);
      }
      default:
        throw new Error(`Invalid rounding mode ${this.options.rounding}`);
    }
  }
  reset() {
    this.queue = [];
  }
};

// ../tetrio-replay-video/vendor/triangle/engine/multiplayer/ige.ts
var IGEHandler = class {
  #players;
  #iid = 0;
  /**
   * Manages network IGE cancelling
   * @param players - list of player ids
   */
  constructor(players) {
    this.#players = new polyfills.Map();
    for (let i = 0; i < players.length; i++) {
      const player = players[i];
      this.#players.set(player, { incoming: 0, outgoing: [] });
    }
  }
  /**
   * Sends a message to a player.
   * Adds the player to the players list if it does not exist.
   * @param options - info on sending player
   * @param options.playerID - The ID of the player to send the message to.
   * @param options.amount - The amount of the message.
   */
  send({ playerID, amount }) {
    if (amount === 0) return;
    let player = this.#players.get(playerID);
    const iid = ++this.#iid;
    if (!player) {
      player = { incoming: 0, outgoing: [] };
      this.#players.set(playerID, player);
    }
    player.outgoing.push({ iid, amount });
  }
  /**
   * Receives a garbage from a player and processes it.
   * Adds the player to the players list if it does not exist.
   * @param garbage - garbage object of data
   * @param garbage.playerID - The ID of the player sending the garbage.
   * @param garbage.ackiid - The IID of the last acknowledged item.
   * @param garbage.iid - The IID of the incoming item.
   * @param garbage.amount - The amount of the incoming item.
   * @returns The remaining amount after processing the message.
   */
  receive({
    playerID,
    ackiid,
    iid,
    amount
  }) {
    let player = this.#players.get(playerID);
    if (!player) {
      player = { incoming: 0, outgoing: [] };
      this.#players.set(playerID, player);
    }
    const incomingIID = Math.max(iid, player.incoming ?? 0);
    const newIGEs = [];
    let runningAmount = amount;
    for (let i = 0; i < player.outgoing.length; i++) {
      const item = player.outgoing[i];
      if (item.iid <= ackiid) continue;
      const amt = Math.min(item.amount, runningAmount);
      item.amount -= amt;
      runningAmount -= amt;
      if (item.amount > 0) newIGEs.push(item);
    }
    this.#players.set(playerID, { incoming: incomingIID, outgoing: newIGEs });
    return runningAmount;
  }
  /** trv: record one of our sends with the iid the room gave it (local rooms, see replay.js). */
  sendAs({ playerID, amount, iid }) {
    let player = this.#players.get(playerID);
    if (!player) {
      player = { incoming: 0, outgoing: [] };
      this.#players.set(playerID, player);
    }
    player.outgoing.push({ iid, amount });
    this.#iid = Math.max(this.#iid, iid);
  }
  snapshot() {
    return {
      players: deepCopy(Object.fromEntries(this.#players.entries())),
      iid: this.#iid
    };
  }
  fromSnapshot(snapshot) {
    this.#players = new polyfills.Map();
    const entries = Object.entries(snapshot.players);
    for (let i = 0; i < entries.length; i++) {
      const [k, v] = entries[i];
      this.#players.set(Number(k), deepCopy(v));
    }
    this.#iid = snapshot.iid;
  }
};

// stub:zenith-stub
var ZenithMode = class {
  constructor() {
    throw new Error("QP rules not included");
  }
};

// ../tetrio-replay-video/vendor/triangle/chalk-stub.js
var chalk_stub_default = new Proxy(function(s) {
  return s;
}, { get: (t, k) => k === "__esModule" ? false : t, apply: (t, a, b) => b[0] });

// ../tetrio-replay-video/vendor/triangle/engine/index.ts
var Engine = class _Engine {
  queue;
  // internal queue matching tetrio length for handling resets correctly
  #queue;
  held;
  holdLocked;
  falling;
  #kickTable;
  #undoHook;
  board;
  lastSpin;
  lastWasClear;
  stats;
  gameOptions;
  garbageQueue;
  frame;
  subframe;
  initializer;
  handling;
  input;
  pc;
  b2b;
  dynamic;
  glock;
  multiplayer;
  igeHandler;
  /** [trv] QP (zenith) rules; undefined for other modes */
  zenith;
  misc;
  state;
  stock;
  practice;
  time;
  spike;
  events = new EventEmitter();
  /** @internal */
  resCache;
  constructor(options) {
    this.initializer = deepCopy(options, [
      { type: Date, copy: (d) => new Date(d) }
    ]);
    this.init();
  }
  init() {
    const engine = this;
    const options = deepCopy(this.initializer, [
      { type: Date, copy: (d) => new Date(d) }
    ]);
    const zenithBag = options.queue.type === "zenith";
    if (zenithBag) options.queue.minLength = 6;
    this.queue = new Queue(options.queue);
    this.#queue = new Queue(options.queue);
    this.#queue.minLength = zenithBag ? 6 : 14;
    if (zenithBag) {
      for (const q of [this.queue, this.#queue]) {
        q.bag.getCancelStreak = () => this.zenith?.cancelstreak ?? 0;
        q.bag.volatile = !!options.zenith?.zenith_volatile;
      }
    }
    this.queue.onRepopulate(this.#onQueueRepopulate.bind(this));
    this.#kickTable = options.kickTable;
    this.board = new Board(options.board);
    this.zenith = options.zenith ? new ZenithMode(
      {
        get frame() {
          return engine.frame;
        },
        get board() {
          return engine.board;
        },
        garbageMultiplier: () => engine.dynamic.garbageMultiplier.get(),
        garbageCap: () => engine.dynamic.garbageCap.get(),
        setGlock: (v) => {
          engine.glock = v;
        },
        getGravity: () => engine.dynamic.gravity.get(),
        setGravity: (v) => engine.dynamic.gravity.set(v),
        setLockTime: (v) => {
          engine.misc.movement.lockTime = v;
        },
        setClutch: (v) => {
          engine.gameOptions.clutch = v;
        },
        pushUpFalling: () => engine.#zenithPushUpFalling(),
        reviveReset: () => engine.#zenithReviveReset(),
        emit: (name, data) => engine.events.emit(name, data)
      },
      options.zenith
    ) : void 0;
    this.garbageQueue = new ((options.misc.date ?? /* @__PURE__ */ new Date()) > /* @__PURE__ */ new Date("2025-05-06T15:00:00-04:00") ? GarbageQueue : LegacyGarbageQueue)(options.garbage);
    this.igeHandler = new IGEHandler(options.multiplayer?.opponents || []);
    if (options.multiplayer)
      this.multiplayer = {
        options: options.multiplayer,
        targets: [],
        passthrough: {
          network: ["consistent", "zero"].includes(
            options.multiplayer.passthrough
          ),
          replay: options.multiplayer.passthrough !== "full",
          travel: ["zero", "limited"].includes(options.multiplayer.passthrough)
        }
      };
    this.held = null;
    this.holdLocked = false;
    this.lastSpin = null;
    this.lastWasClear = false;
    this.stats = {
      combo: -1,
      b2b: -1,
      pieces: 0,
      lines: 0,
      garbage: {
        sent: 0,
        attack: 0,
        receive: 0,
        cleared: 0
      }
    };
    this.pc = options.pc;
    this.b2b = {
      chaining: options.b2b.chaining,
      charging: options.b2b.charging
    };
    this.dynamic = {
      gravity: new IncreaseTracker(
        options.gravity.value,
        options.gravity.increase,
        options.gravity.marginTime
      ),
      garbageMultiplier: new IncreaseTracker(
        options.garbage.multiplier.value,
        options.garbage.multiplier.increase,
        options.garbage.multiplier.marginTime
      ),
      garbageCap: new IncreaseTracker(
        options.garbage.cap.value,
        options.garbage.cap.increase,
        options.garbage.cap.marginTime
      )
    };
    this.glock = 0;
    this.stock = options.options.stock;
    this.misc = options.misc;
    this.practice = {
      redo: [],
      undo: [],
      retry: false,
      retryIter: 0,
      lastPiece: null
    };
    this.time = {
      frameOffset: 0
    };
    this.gameOptions = options.options;
    this.handling = options.handling;
    this.input = {
      lShift: { held: false, arr: 0, das: 0, dir: -1 },
      rShift: { held: false, arr: 0, das: 0, dir: 1 },
      lastShift: -1,
      firstInputTime: -1,
      time: { start: 0, zero: true, locked: false, prev: 0 },
      lastPieceTime: 0,
      keys: {
        softDrop: false,
        hold: false,
        rotateCW: false,
        rotateCCW: false,
        rotate180: false
      }
    };
    this.frame = 0;
    this.subframe = 0;
    this.state = 0;
    this.spike = {
      count: 0,
      timer: 0
    };
    this.#flushRes();
    if (this.#undoHook) this.#undoHook.destroy();
    this.#undoHook = new Hook(this.events);
    if (this.misc.allowed.undo) {
      this.#undoHook.on(
        "falling.lock.pre",
        this.undoPieceLockHandler.bind(this)
      );
      this.#undoHook.on("falling.new", this.undoPieceSpawnHandler.bind(this));
    }
    this.nextPiece();
    this.bindAll();
  }
  #flushRes() {
    const res = this.resCache;
    this.resCache = {
      pieces: 0,
      garbage: {
        sent: [],
        received: []
      },
      keys: [],
      lastLock: res?.lastLock ?? 0
    };
    return res;
  }
  reset() {
    this.init();
  }
  bindAll() {
    this.moveRight = this.moveRight.bind(this);
    this.moveLeft = this.moveLeft.bind(this);
    this.dasRight = this.dasRight.bind(this);
    this.dasLeft = this.dasLeft.bind(this);
    this.softDrop = this.softDrop.bind(this);
    this.hardDrop = this.hardDrop.bind(this);
    this.hold = this.hold.bind(this);
    this.rotateCW = this.rotateCW.bind(this);
    this.rotateCCW = this.rotateCCW.bind(this);
    this.rotate180 = this.rotate180.bind(this);
    this.undo = this.undo.bind(this);
    this.redo = this.redo.bind(this);
    this.retry = this.retry.bind(this);
    this.snapshot = this.snapshot.bind(this);
    this.fromSnapshot = this.fromSnapshot.bind(this);
    this.nextPiece = this.nextPiece.bind(this);
  }
  #onQueueRepopulate(pieces) {
    this.events.emit("queue.add", pieces);
  }
  snapshot({ isUndoRedo = false } = {}) {
    const dynamic = {};
    for (const key in this.dynamic) {
      dynamic[key] = this.dynamic[key].snapshot();
    }
    return {
      __meta: {
        isUndoRedo
      },
      dynamic,
      board: deepCopy(this.board.state),
      falling: this.falling.snapshot(),
      frame: this.frame,
      garbage: this.garbageQueue.snapshot(),
      hold: this.held,
      holdLocked: this.holdLocked,
      lastSpin: deepCopy(this.lastSpin),
      lastWasClear: this.lastWasClear,
      queue: this.queue.snapshot(),
      _queue: this.#queue.snapshot(),
      input: deepCopy(this.input),
      subframe: this.subframe,
      targets: this.multiplayer?.targets.slice(),
      stats: deepCopy(this.stats),
      glock: this.glock,
      stock: this.stock,
      ige: this.igeHandler.snapshot(),
      state: this.state,
      spike: deepCopy(this.spike),
      time: deepCopy(this.time),
      resCache: deepCopy(this.resCache),
      practice: isUndoRedo ? {
        lastPiece: null,
        redo: [],
        undo: [],
        retry: this.practice.retry,
        retryIter: this.practice.retryIter
      } : deepCopy(this.practice)
    };
  }
  fromSnapshot(snapshot) {
    this.board.state = deepCopy(snapshot.board);
    this.falling = new Tetromino({
      boardHeight: this.board.height,
      boardWidth: this.board.width,
      initialRotation: this.kickTable.spawn_rotation[snapshot.falling.symbol.toLowerCase()] ?? 0,
      symbol: snapshot.falling.symbol,
      from: snapshot.falling
    });
    for (const key of Object.keys(snapshot.falling)) {
      this.falling[key] = deepCopy(snapshot.falling[key]);
    }
    if (!snapshot.__meta.isUndoRedo) {
      this.frame = snapshot.frame;
      this.subframe = snapshot.subframe;
    }
    this.garbageQueue.fromSnapshot(snapshot.garbage);
    this.held = snapshot.hold;
    this.holdLocked = snapshot.holdLocked;
    this.lastSpin = deepCopy(snapshot.lastSpin);
    this.lastWasClear = snapshot.lastWasClear;
    this.queue.fromSnapshot(snapshot.queue);
    this.#queue.fromSnapshot(snapshot._queue);
    if (!snapshot.__meta.isUndoRedo) {
      for (const key in snapshot.dynamic) {
        this.dynamic[key].fromSnapshot(
          snapshot.dynamic[key]
        );
      }
    }
    if (!snapshot.__meta.isUndoRedo) {
      this.input = deepCopy(snapshot.input);
    } else {
      this.input.firstInputTime = snapshot.input.firstInputTime;
      this.input.time = deepCopy(snapshot.input.time);
      this.input.lastPieceTime = snapshot.input.lastPieceTime;
      this.input.keys = {
        ...deepCopy(snapshot.input.keys),
        softDrop: this.input.keys.softDrop
      };
    }
    if (this.multiplayer && snapshot.targets && !snapshot.__meta.isUndoRedo)
      this.multiplayer.targets = [...snapshot.targets];
    this.stats = deepCopy(snapshot.stats);
    this.glock = snapshot.glock;
    this.stock = snapshot.stock;
    this.state = snapshot.state;
    this.spike = deepCopy(snapshot.spike);
    this.time = deepCopy(snapshot.time);
    this.igeHandler.fromSnapshot(snapshot.ige);
    this.resCache = deepCopy(snapshot.resCache);
    this.practice = {
      retry: snapshot.practice.retry,
      retryIter: snapshot.practice.retryIter,
      lastPiece: !snapshot.__meta.isUndoRedo ? deepCopy(snapshot.practice.lastPiece) : this.practice.lastPiece,
      redo: !snapshot.__meta.isUndoRedo ? deepCopy(snapshot.practice.redo) : this.practice.redo,
      undo: !snapshot.__meta.isUndoRedo ? deepCopy(snapshot.practice.undo) : this.practice.undo
    };
  }
  get kickTable() {
    return kicks[this.#kickTable];
  }
  get kickTableName() {
    return this.#kickTable;
  }
  set kickTable(value) {
    this.#kickTable = value;
  }
  get dynamicStats() {
    const frame = this.frame - this.time.frameOffset;
    return {
      apm: this.stats.garbage.attack / (frame / 60 / 60) || 0,
      pps: this.stats.pieces / (frame / 60) || 0,
      vs: (this.stats.garbage.attack + this.stats.garbage.cleared) / (frame / 60) * 100 || 0,
      surgePower: this.b2b.charging ? Math.floor(
        this.stats.b2b - this.b2b.charging.at + this.b2b.charging.base + 1
      ) : 0
    };
  }
  #getEffectiveGravity() {
    return this.glock <= 0 ? this.dynamic.gravity.get() : this.glock <= 180 ? (1 - this.glock / 180) ** 2 * this.dynamic.gravity.get() : 0;
  }
  #hasHitWall() {
    return !!(this.state & constants.flags.STATE_WALL);
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #hasRotated() {
    return !!(this.state & (constants.flags.ROTATION_LEFT | constants.flags.ROTATION_RIGHT));
  }
  // @ts-expect-error
  // eslint-disable-next-line no-unused-private-class-members
  #hasRotated180() {
    return !!(this.state & constants.flags.ROTATION_180);
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #isSpin() {
    return !!(this.state & constants.flags.ROTATION_SPIN);
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #isSpinMini() {
    return !(~this.state & (constants.flags.ROTATION_SPIN | constants.flags.ROTATION_MINI));
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #isSpinAll() {
    return !!(this.state & constants.flags.ROTATION_SPIN_ALL);
  }
  #isSleep() {
    return !!(this.state & constants.flags.STATE_SLEEP);
  }
  #setSleep(sleep) {
    if (sleep) this.state |= constants.flags.STATE_SLEEP;
    else this.state &= ~constants.flags.STATE_SLEEP;
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #isFloored() {
    return !!(this.state & constants.flags.STATE_FLOOR);
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #isVisible() {
    return !(this.state & constants.flags.STATE_NODRAW);
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #isSoftDropped() {
    return !!(this.state & constants.flags.ACTION_SOFTDROP);
  }
  #isForcedToLock() {
    return !!(this.state & constants.flags.ACTION_FORCELOCK);
  }
  #is20G() {
    const is20G = this.dynamic.gravity.get() > this.board.height;
    const mode20G = this.misc.movement.may20G;
    if (this.input.keys.softDrop) {
      const preferSoftDrop = this.handling.may20g || is20G && mode20G;
      return (this.handling.sdf === 41 || this.dynamic.gravity.get() * this.handling.sdf > this.board.height) && preferSoftDrop;
    }
    return is20G && mode20G;
  }
  #shouldLock() {
    return !this.misc.movement.infinite && this.falling.lockResets >= this.misc.movement.lockResets;
  }
  #shouldFallFaster() {
    return this.misc.movement.infinite ? false : this.falling.rotResets > this.misc.movement.lockResets + 15;
  }
  #clearFlags(e) {
    this.state &= ~e;
  }
  #__internal_lock(subframe = 1 - this.subframe) {
    this.falling.locking += subframe;
    return this.falling.locking > this.misc.movement.lockTime || !!this.#isForcedToLock() || this.#shouldLock();
  }
  #__internal_fall(value) {
    let y1 = Math.round(1e6 * (this.falling.location[1] - value)) / 1e6, y2 = this.falling.location[1] - 1;
    if (y1 % 1 === 0) y1 -= 1e-6;
    if (y2 % 1 === 0) y2 += 2e-6;
    if (!legal(this.falling.absoluteAt({ y: y1 }), this.board.state) || !legal(this.falling.absoluteAt({ y: y2 }), this.board.state))
      return false;
    const { highestY } = this.falling;
    if (highestY > y1) this.falling.highestY = Math.floor(y1);
    this.falling.location[1] = y1;
    if (this.gameOptions.spinBonuses !== "stupid") this.lastSpin = null;
    this.state &= ~constants.flags.STATE_FLOOR;
    if (y1 < highestY || this.misc.movement.infinite) {
      this.falling.lockResets = 0;
      this.falling.rotResets = 0;
    }
    return true;
  }
  // @ts-expect-error unused
  // eslint-disable-next-line no-unused-private-class-members
  #__internal_lockout() {
  }
  #__internal_dcd() {
    if (!this.#hasHitWall() || !this.handling.dcd) return;
    this.input.lShift.das = Math.min(
      this.input.lShift.das,
      this.handling.das - this.handling.dcd
    );
    this.input.lShift.arr = this.handling.arr;
    this.input.rShift.das = Math.min(
      this.input.rShift.das,
      this.handling.das - this.handling.dcd
    );
    this.input.rShift.arr = this.handling.arr;
  }
  #fall(subframe = 1 - this.subframe) {
    if (this.falling.safeLock > 0) this.falling.safeLock--;
    if (this.#isSleep()) return;
    let fall = this.#getEffectiveGravity() * subframe;
    if (this.glock > 0) this.glock -= subframe;
    if (this.glock < 0) this.glock = 0;
    if (this.input.keys.softDrop) {
      if (this.handling.sdf === 41) fall = 400 * subframe;
      else {
        fall *= this.handling.sdf;
        fall = Math.max(fall, 0.05 * this.handling.sdf);
      }
    }
    if (this.#shouldLock() && !legal(
      this.falling.absoluteAt({ y: this.falling.location[1] - 1 }),
      this.board.state
    )) {
      fall = 20;
      this.state |= constants.flags.ACTION_FORCELOCK;
    }
    if (this.#shouldFallFaster()) {
      fall += 0.5 * subframe * (this.falling.rotResets - (this.misc.movement.lockResets + 15));
    }
    for (let dropFactor = fall; dropFactor > 0; dropFactor -= Math.min(1, dropFactor)) {
      const y = this.falling.location[1];
      if (!this.#__internal_fall(Math.min(1, dropFactor))) {
        if (this.#__internal_lock(subframe)) {
          if (this.handling.safelock) this.falling.safeLock = 7;
          this.#lock(false);
        }
        return;
      }
      if (Math.floor(y) !== Math.floor(this.falling.location[1])) {
        this.state &= ~constants.flags.ROTATION_ALL;
      }
    }
  }
  #clampRotation(amount) {
    return ((this.falling.rotation + amount) % 4 + 4) % 4;
  }
  #__internal_rotate(newX, newY, newRotation, rotationDirection, kick, _isIRS = false) {
    if (rotationDirection >= 2) {
      rotationDirection = newRotation > this.falling.rotation ? 1 : -1;
      this.state |= constants.flags.ROTATION_180;
    }
    this.falling.x = newX;
    this.falling.y = newY;
    this.falling.rotation = newRotation;
    this.state |= rotationDirection === 1 ? constants.flags.ROTATION_RIGHT : constants.flags.ROTATION_LEFT;
    this.state &= ~(constants.flags.ROTATION_SPIN | constants.flags.ROTATION_MINI | constants.flags.ROTATION_SPIN_ALL);
    if (this.falling.lockResets < 31) this.falling.lockResets++;
    if (this.falling.rotResets < 63) this.falling.rotResets++;
    const spin = this.#detectSpin(this.#isTSpinKick(kick));
    this.lastSpin = spin;
    if (spin) {
      this.state |= constants.flags.ROTATION_SPIN;
      if (spin === "mini") {
        this.state |= constants.flags.ROTATION_MINI;
      }
    }
    this.falling.totalRotations++;
    this.#__internal_dcd();
    if (!this.#shouldLock()) {
      this.falling.locking = 0;
    }
    return true;
  }
  #kick(to) {
    const kick = performKick(
      this.kickTableName,
      this.falling.symbol,
      this.falling.location,
      [this.falling.aox, this.falling.aoy],
      !this.misc.movement.infinite && this.falling.totalRotations > this.misc.movement.lockResets + 15,
      this.falling.states[to],
      this.falling.rotation,
      to,
      this.board.state
    );
    if (typeof kick === "object") return kick;
    else
      return kick === false ? false : {
        kick: [0, 0],
        newLocation: [this.falling.location[0], this.falling.location[1]],
        id: "00",
        index: 0
      };
  }
  #rotate(amount, isIRS = false) {
    if (this.#isSleep()) {
      if (this.handling.irs === "tap")
        this.falling.irs = ((this.falling.irs + amount) % 4 + 4) % 4;
      return false;
    }
    const to = this.#clampRotation(amount);
    this.state |= constants.flags.ACTION_MOVE;
    this.state |= constants.flags.ACTION_ROTATE;
    const kick = this.#kick(to);
    return kick ? this.#__internal_rotate(
      kick.newLocation[0],
      kick.newLocation[1],
      to,
      amount,
      kick,
      isIRS
    ) : false;
  }
  nextPiece(ignoreBlockout = false, isHold = false) {
    const newTetromino = this.queue.shift();
    this.#queue.shift();
    this.initiatePiece(newTetromino, ignoreBlockout, isHold);
  }
  // TODO: finish
  // @ts-expect-error wip
  // eslint-disable-next-line no-unused-private-class-members
  #loseStockOrGameOver(_reason) {
    if (this.stock <= 0) {
    } else {
      this.#setSleep(true);
    }
  }
  initiatePiece(piece, ignoreBlockout = false, isHold = false) {
    if (this.handling.irs === "hold" && this.falling) {
      let rotationState = 0;
      if (this.input.keys.rotateCCW) rotationState -= 1;
      if (this.input.keys.rotateCW) rotationState += 1;
      if (this.input.keys.rotate180) rotationState += 2;
      this.falling.irs = (rotationState % 4 + 4) % 4;
    }
    if (this.handling.ihs === "hold" && this.input.keys.hold && !isHold) {
      this.state |= constants.flags.ACTION_IHS;
    }
    this.#__internal_dcd();
    this.state &= ~(constants.flags.ROTATION_ALL | constants.flags.STATE_ALL | constants.flags.ACTION_FORCELOCK | constants.flags.ACTION_SOFTDROP | constants.flags.ACTION_MOVE | constants.flags.ACTION_ROTATE);
    this.input.firstInputTime = -1;
    if (!isHold) this.holdLocked = false;
    this.falling = new Tetromino({
      boardHeight: this.board.height,
      boardWidth: this.board.width,
      initialRotation: this.kickTable.spawn_rotation[piece.toLowerCase()] ?? 0,
      symbol: piece,
      from: this.falling
    });
    if (!ignoreBlockout && this.#considerBlockout(isHold)) {
      this.#zenithBlockout();
      this.state ^= constants.flags.ACTION_IHS;
      this.falling.irs = 0;
    } else {
      if (this.state & constants.flags.ACTION_IHS) {
        this.state ^= constants.flags.ACTION_IHS;
        this.hold(true, ignoreBlockout);
      } else {
        if (this.falling.irs !== 0) {
          this.#rotate(this.falling.irs, true);
          this.falling.irs = 0;
        }
        if (this.#considerBlockout(!ignoreBlockout || isHold)) {
          this.#zenithBlockout();
        } else {
          if (this.zenith) this.zenith.lastwasattack = false;
          if (this.#is20G()) {
            this.#slamToFloor();
          }
        }
      }
    }
    this.events.emit("falling.new", { piece: this.falling.symbol, isHold });
  }
  #considerBlockout(isSilent = false) {
    if (legal(this.falling.absoluteBlocks, this.board.state)) {
      return false;
    }
    let clutched = false;
    if (this.lastWasClear && this.gameOptions.clutch !== false) {
      const originalY = this.falling.location[1];
      const originalHy = this.falling.highestY;
      while (this.falling.y < this.board.fullHeight) {
        this.falling.location[1]++;
        this.falling.highestY++;
        if (legal(this.falling.absoluteBlocks, this.board.state)) {
          clutched = true;
          break;
        }
      }
      if (!clutched) {
        this.falling.location[1] = originalY;
        this.falling.highestY = originalHy;
      }
    }
    if (!clutched) return true;
    if (!isSilent) {
    }
    return false;
  }
  hold(_ihs = false, ignoreBlockout = false) {
    if (this.#isSleep()) {
      if (this.handling.ihs === "tap") this.state |= constants.flags.ACTION_IHS;
      return false;
    }
    if (this.holdLocked || !this.misc.allowed.hold) return false;
    this.holdLocked = !this.misc.infiniteHold;
    if (this.held) {
      const save = this.held;
      this.held = this.falling.symbol;
      this.initiatePiece(save, ignoreBlockout, true);
    } else {
      this.held = this.falling.symbol;
      this.nextPiece(ignoreBlockout, true);
    }
    this.holdLocked = !this.misc.infiniteHold;
    return true;
  }
  #slamToFloor() {
    while (this.#__internal_fall(1)) {
    }
  }
  get toppedOut() {
    try {
      for (const block of this.falling.blocks) {
        if (this.board.state[-block[1] + this.falling.y][block[0] + this.falling.location[0]] !== null)
          return true;
      }
      return false;
    } catch {
      return true;
    }
  }
  #isTSpinKick(kick) {
    if (typeof kick === "object") {
      return (
        // fin cw and tst ccw
        (kick.id === "23" || kick.id === "03") && kick.kick[0] === 1 && kick.kick[1] === -2 || // fin ccw and tst cw
        (kick.id === "21" || kick.id === "01") && kick.kick[0] === -1 && kick.kick[1] === -2
      );
    }
    return false;
  }
  rotateCW() {
    return this.#processRotate(1);
  }
  rotateCCW() {
    return this.#processRotate(-1);
  }
  rotate180() {
    return this.#processRotate(2);
  }
  moveRight() {
    const res = this.falling.moveRight(this.board.state);
    if (res && this.gameOptions.spinBonuses !== "stupid") this.lastSpin = null;
    return res;
  }
  moveLeft() {
    const res = this.falling.moveLeft(this.board.state);
    if (res && this.gameOptions.spinBonuses !== "stupid") this.lastSpin = null;
    return res;
  }
  dasRight() {
    const res = this.falling.dasRight(this.board.state);
    if (res && this.gameOptions.spinBonuses !== "stupid") this.lastSpin = null;
    return res;
  }
  dasLeft() {
    const res = this.falling.dasLeft(this.board.state);
    if (res && this.gameOptions.spinBonuses !== "stupid") this.lastSpin = null;
    return res;
  }
  softDrop() {
    const res = this.falling.softDrop(this.board.state);
    if (res && this.gameOptions.spinBonuses !== "stupid") this.lastSpin = null;
    return res;
  }
  undoPieceSpawnHandler({ isHold }) {
    if (isHold) return;
    this.practice.lastPiece = this.snapshot({ isUndoRedo: true });
  }
  undoPieceLockHandler() {
    this.practice.undo.push(this.practice.lastPiece);
    if (this.practice.undo.length > 100) this.practice.undo.shift();
    this.practice.redo.length = 0;
  }
  undo() {
    if (!this.misc.allowed.undo || this.practice.undo.length === 0)
      return false;
    this.practice.redo.push(this.practice.lastPiece);
    this.practice.lastPiece = this.practice.undo.pop();
    this.fromSnapshot(this.practice.lastPiece);
    this.practice.retry = false;
    this.practice.retryIter = 0;
  }
  redo() {
    if (!this.misc.allowed.undo || this.practice.redo.length === 0)
      return false;
    this.practice.undo.push(this.practice.lastPiece);
    this.practice.lastPiece = this.practice.redo.pop();
    this.fromSnapshot(this.practice.lastPiece);
    this.practice.retry = false;
    this.practice.retryIter = 0;
  }
  retry() {
    if (this.misc.allowed.undo) this.undoPieceLockHandler();
    this.practice.retry = false;
    this.practice.retryIter = 0;
    this.held = null;
    this.holdLocked = false;
    this.#queue.clear();
    this.#queue.repopulateOnce();
    this.queue.fromSnapshot(this.#queue.snapshot());
    this.board.reset();
    this.garbageQueue.reset();
    this.stats = {
      combo: -1,
      b2b: -1,
      pieces: 0,
      lines: 0,
      garbage: {
        sent: 0,
        attack: 0,
        receive: 0,
        cleared: 0
      }
    };
    this.time.frameOffset = this.frame;
    this.nextPiece();
  }
  #maxSpin(...spins) {
    let best = spins[0];
    let bestScore = best === "normal" ? 2 : best === "mini" ? 1 : 0;
    for (let i = 1; i < spins.length; i++) {
      const spin = spins[i];
      const score = spin === "normal" ? 2 : spin === "mini" ? 1 : 0;
      if (score >= bestScore) {
        best = spin;
        bestScore = score;
      }
    }
    return best;
  }
  #detectSpin(finOrTst) {
    if (this.gameOptions.spinBonuses === "none") return "none";
    const tSpin = [
      "all",
      "all-mini",
      "all-mini+",
      "all+",
      "T-spins",
      "T-spins+"
    ].includes(this.gameOptions.spinBonuses) && this.falling.symbol === "t" ? this.#detectSpinFromCorners(finOrTst) : false;
    const allSpin = this.falling.isAllSpinPosition(this.board.state);
    switch (this.gameOptions.spinBonuses) {
      case "stupid":
        return this.falling.isStupidSpinPosition(this.board.state) ? "normal" : "none";
      case "T-spins":
        return tSpin || "none";
      case "T-spins+":
        return this.#maxSpin(
          tSpin || "none",
          allSpin ? this.falling.symbol === "t" ? "mini" : "none" : "none"
        );
      case "all":
        return tSpin || (allSpin ? "normal" : "none");
      case "all-mini":
        return tSpin || (allSpin ? "mini" : "none");
      case "all+":
        return this.#maxSpin(
          tSpin || "none",
          allSpin ? this.falling.symbol === "t" ? "mini" : "normal" : "none"
        );
      case "all-mini+":
        return this.#maxSpin(tSpin || "none", allSpin ? "mini" : "none");
      case "mini-only":
        return tSpin === "normal" ? "mini" : this.#maxSpin(tSpin || "none", allSpin ? "mini" : "none");
      case "handheld":
        return this.#detectSpinFromCorners(finOrTst);
    }
  }
  #spinbonuses(piece) {
    const p = tetrominoes[piece];
    const rules = spinbonusRules[this.gameOptions.spinBonuses];
    return p?.spinbonus_override ? (
      // @ts-expect-error
      p.spinbonus_override?.mini
    ) : (
      // @ts-expect-error
      !!rules?.types_mini?.includes(piece)
    );
  }
  #detectSpinFromCorners(finOrTst) {
    const blocks = this.falling.blocks;
    const absolute = new Array(blocks.length);
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      absolute[i] = [
        block[0] + this.falling.location[0],
        -block[1] + this.falling.y - 1
      ];
    }
    if (legal(absolute, this.board.state)) return "none";
    let corners = 0;
    let frontCorners = 0;
    for (let i = 0; i < 4; i++) {
      const table = cornerTable[this.falling.symbol]?.[this.falling.rotation];
      if (!table) break;
      if (this.board.occupied(
        this.falling.x + table[i][0] + 1,
        this.falling.y - table[i][1] - 1
      )) {
        corners++;
        if (this.falling.rotation === table[i][2] || this.falling.rotation === table[i][3]) {
          frontCorners++;
        }
      }
    }
    if (corners < 3) return "none";
    let spin = "normal";
    if (this.#spinbonuses(this.falling.symbol) && frontCorners !== 2)
      spin = "mini";
    if (finOrTst) spin = "normal";
    return spin;
  }
  /** */
  hardDrop() {
    while (this.#__internal_fall(1)) ;
    return this.#lock(true);
  }
  #lock(hard) {
    this.holdLocked = false;
    const blocks = this.falling.blocks;
    const placed = new Array(blocks.length);
    const placedPos = new Array(blocks.length);
    const connectInput = new Array(blocks.length);
    for (let i = 0; i < blocks.length; i++) {
      const block = blocks[i];
      const x = this.falling.location[0] + block[0];
      const y = this.falling.y - block[1];
      placed[i] = [this.falling.symbol, x, y];
      placedPos[i] = [x, y];
      connectInput[i] = [x, -y];
    }
    const connected = this.connect(connectInput);
    const boardAddParams = new Array(connected.length);
    for (let i = 0; i < connected.length; i++) {
      const c = connected[i];
      boardAddParams[i] = [
        { mino: this.falling.symbol, connections: c[2] },
        c[0],
        -c[1]
      ];
    }
    this.board.add(...boardAddParams);
    if (this.zenith) return this.#lockZenith();
    const { lines, garbageCleared } = this.board.clearBombsAndLines(placedPos);
    const pc = this.board.perfectClear;
    this.stats.garbage.cleared += garbageCleared;
    let brokeB2B = this.stats.b2b;
    if (lines > 0) {
      this.stats.combo++;
      if ((this.lastSpin && this.lastSpin !== "none" || lines >= 4) && !(pc && this.pc && this.pc.b2b)) {
        this.stats.b2b++;
        brokeB2B = false;
      }
      if (pc && this.pc && this.pc.b2b) {
        this.stats.b2b += this.pc.b2b;
        brokeB2B = false;
      }
      if (brokeB2B !== false) {
        this.stats.b2b = -1;
      }
    } else {
      this.stats.combo = -1;
      brokeB2B = false;
    }
    const gSpecialBonus = this.garbageQueue.options.specialBonus && garbageCleared > 0 && (this.lastSpin && this.lastSpin !== "none" || lines >= 4) ? 1 : 0;
    const garbage = garbageCalcV2(
      {
        b2b: Math.max(this.stats.b2b, 0),
        combo: Math.max(this.stats.combo, 0),
        enemies: 0,
        lines,
        piece: this.falling.symbol,
        spin: this.lastSpin ? this.lastSpin : "none"
      },
      {
        ...this.gameOptions,
        b2b: { chaining: this.b2b.chaining, charging: !!this.b2b.charging }
      }
    );
    const gEvents = garbage.garbage > 0 || gSpecialBonus > 0 ? [
      this.garbageQueue.round(
        garbage.garbage * this.dynamic.garbageMultiplier.get() + gSpecialBonus
      )
    ] : [];
    let surged = 0;
    if (brokeB2B !== false) {
      const btb = brokeB2B;
      if (this.b2b.charging !== false && btb + 1 > this.b2b.charging.at) {
        surged = Math.floor(
          (btb - this.b2b.charging.at + this.b2b.charging.base + 1) * this.dynamic.garbageMultiplier.get()
        );
        const garbages = [
          Math.round(surged / 3),
          Math.round(surged / 3),
          surged - 2 * Math.round(surged / 3)
        ];
        gEvents.splice(0, 0, ...garbages);
        brokeB2B = false;
      }
    }
    if (pc && this.pc) {
      gEvents.push(
        this.garbageQueue.round(
          this.pc.garbage * this.dynamic.garbageMultiplier.get()
        )
      );
    }
    const filteredGarbage = [];
    for (let i = 0; i < gEvents.length; i++) {
      const g = gEvents[i];
      if (g > 0) filteredGarbage.push(g);
    }
    const res = {
      mino: this.falling.symbol,
      garbageCleared,
      lines,
      spin: this.lastSpin ? this.lastSpin : "none",
      garbage: filteredGarbage,
      rawGarbage: [...filteredGarbage],
      surge: surged,
      stats: this.stats,
      garbageAdded: false,
      topout: false,
      keysPresses: this.resCache.keys.splice(0),
      pieceTime: Math.round((this.frame + this.subframe - this.resCache.lastLock) * 10) / 10
    };
    for (const gb of res.garbage) this.stats.garbage.attack += gb;
    if (lines > 0) {
      const cancelEvents = [];
      this.lastWasClear = true;
      while (res.garbage.length > 0) {
        if (res.garbage[0] === 0) {
          res.garbage.shift();
          continue;
        }
        const [r, cancelled] = this.garbageQueue.cancel(
          res.garbage[0],
          this.stats.pieces,
          {
            openerPhase: (this.misc.date ?? /* @__PURE__ */ new Date()) < new Date(2025, 1, 16)
          }
        );
        for (let i = 0; i < cancelled.length; i++) {
          const c = cancelled[i];
          cancelEvents.push({
            iid: c.cid,
            amount: c.amount,
            size: c.size
          });
        }
        if (r === 0) res.garbage.shift();
        else {
          res.garbage[0] = r;
          break;
        }
      }
      for (let i = 0; i < cancelEvents.length; i++) {
        this.events.emit("garbage.cancel", cancelEvents[i]);
      }
    } else {
      this.lastWasClear = false;
      const garbages = this.garbageQueue.tank(
        this.frame,
        this.dynamic.garbageCap.get(),
        hard
      );
      res.garbageAdded = garbages;
      if (res.garbageAdded) {
        const tankEvent = [];
        for (let idx = 0; idx < garbages.length; idx++) {
          const garbage2 = garbages[idx];
          this.board.insertGarbage({
            ...garbage2,
            bombs: this.garbageQueue.options.bombs,
            isBeginning: idx === 0 || garbages[idx - 1].id !== garbage2.id,
            isEnd: idx === garbages.length - 1 || garbages[idx + 1].id !== garbage2.id
          });
          if (tankEvent.length === 0 || tankEvent[tankEvent.length - 1].iid !== garbage2.id) {
            tankEvent.push({
              iid: garbage2.id,
              column: garbage2.column,
              amount: garbage2.amount,
              size: garbage2.size
            });
          } else {
            tankEvent[tankEvent.length - 1].amount += garbage2.amount;
          }
        }
        for (let i = 0; i < tankEvent.length; i++) {
          this.events.emit("garbage.tank", tankEvent[i]);
        }
      }
    }
    this.events.emit("falling.lock.pre", void 0);
    this.nextPiece();
    this.lastSpin = null;
    try {
      if (!legal(this.falling.absoluteBlocks, this.board.state))
        res.topout = true;
    } catch {
      res.topout = true;
    }
    if (res.garbage.length > 0) {
      if (this.multiplayer) {
        for (let i = 0; i < this.multiplayer.targets.length; i++) {
          const target = this.multiplayer.targets[i];
          for (let j = 0; j < res.garbage.length; j++) {
            this.igeHandler.send({ amount: res.garbage[j], playerID: target });
          }
        }
      }
    }
    let sent = 0;
    for (let i = 0; i < res.garbage.length; i++) {
      sent += res.garbage[i];
    }
    this.stats.garbage.sent += sent;
    if (sent > 0) {
      this.spike.count += sent;
      this.spike.timer = 60;
    }
    this.resCache.pieces++;
    this.resCache.garbage.sent.push(...res.garbage);
    this.resCache.garbage.received.push(...res.garbageAdded || []);
    this.resCache.lastLock = this.frame + this.subframe;
    this.stats.pieces++;
    this.stats.lines += lines;
    this.events.emit("falling.lock", deepCopy(res));
    return res;
  }
  /** [trv] QP: blockout ends the game ("garbagesmash" right after garbage rose) */
  #zenithBlockout() {
    const z = this.zenith;
    if (z) z.loseStockOrGameOver(z.lastwasattack ? "garbagesmash" : "topout");
  }
  /** [trv] QP DUO zthm.ReviveSelfFinish: DestroyBoard, bag=[], hold=null, combo/B2B 0, PopulateBag, Next */
  #zenithReviveReset() {
    for (const row of this.board.state) row.fill(null);
    this.queue.clear();
    this.#queue.clear();
    this.held = null;
    this.holdLocked = false;
    this.stats.combo = -1;
    this.stats.b2b = -1;
    this.#setSleep(false);
    this.state ^= constants.flags.ACTION_IHS;
    this.falling.irs = 0;
    this.nextPiece();
  }
  /** [trv] TETR.IO PushUpFallingIfNeeded (garbage rising under the falling piece) */
  #zenithPushUpFalling() {
    if (this.#isSleep()) return;
    if (legal(this.falling.absoluteBlocks, this.board.state)) return;
    if (legal(
      this.falling.absoluteAt({ y: this.falling.location[1] + 1 }),
      this.board.state
    ))
      this.falling.location[1] += 1;
    else this.zenith.loseStockOrGameOver("topout");
  }
  /** [trv] QP lock: TETR.IO ClearLines / AnnounceLines / FightLines / TakeAllDamage. */
  #lockZenith() {
    const z = this.zenith;
    z.onLock();
    const symbol = String(this.falling.symbol).toLowerCase();
    const tet = tetrominoes[symbol];
    const piece = {
      type: symbol,
      spin: !!this.lastSpin && this.lastSpin !== "none",
      mini: this.lastSpin === "mini",
      x: this.falling.location[0] + tet.matrix.dx,
      r: this.falling.rotation,
      blocks: this.falling.absoluteBlocks.map(
        (b) => [b[0], b[1]]
      )
    };
    const { lines, garbageCleared, rows } = this.board.clearLines();
    this.lastWasClear = lines > 0;
    z.clearLines(lines, garbageCleared, piece, rows);
    this.stats.combo = z.stats.combo - 1;
    this.stats.b2b = z.stats.btb - 1;
    this.stats.garbage.attack = z.stats.garbage.attack;
    this.stats.garbage.sent = z.stats.garbage.sent;
    this.stats.garbage.receive = z.stats.garbage.received;
    this.stats.garbage.cleared = z.stats.garbage.cleared;
    const res = {
      mino: this.falling.symbol,
      garbageCleared,
      lines,
      spin: this.lastSpin ? this.lastSpin : "none",
      garbage: [...z.lockSent],
      rawGarbage: [...z.lockAttack],
      surge: z.lastoffensive.surge,
      stats: this.stats,
      garbageAdded: false,
      topout: false,
      keysPresses: this.resCache.keys.splice(0),
      pieceTime: Math.round((this.frame + this.subframe - this.resCache.lastLock) * 10) / 10
    };
    this.events.emit("falling.lock.pre", void 0);
    this.nextPiece();
    this.lastSpin = null;
    try {
      if (!legal(this.falling.absoluteBlocks, this.board.state))
        res.topout = true;
    } catch {
      res.topout = true;
    }
    let sent = 0;
    for (let i = 0; i < res.garbage.length; i++) sent += res.garbage[i];
    if (sent > 0) {
      this.spike.count += sent;
      this.spike.timer = 60;
    }
    this.resCache.pieces++;
    this.resCache.garbage.sent.push(...res.garbage);
    this.resCache.lastLock = this.frame + this.subframe;
    this.stats.pieces++;
    this.stats.lines += lines;
    this.events.emit("falling.lock", deepCopy(res));
    return res;
  }
  press(key) {
    if (key in this) return this[key]();
    else throw new Error("invalid key: " + key);
  }
  #keydown({ data: event }) {
    this.#processSubframe(event.subframe);
    this.resCache.keys.push(event.key);
    switch (event.key) {
      case "moveLeft":
        this.falling.keys++;
        if (this.input.firstInputTime == -1)
          this.input.firstInputTime = this.frame + this.subframe;
        this.#activateShift("lShift", !!event.hoisted);
        this.#__internal_shift();
        return;
      case "moveRight":
        this.falling.keys++;
        if (this.input.firstInputTime == -1)
          this.input.firstInputTime = this.frame + this.subframe;
        this.#activateShift("rShift", !!event.hoisted);
        this.#__internal_shift();
        return;
      case "softDrop":
        this.input.keys.softDrop = true;
        if (this.input.firstInputTime == -1)
          this.input.firstInputTime = this.frame + this.subframe;
        return;
      // todo: handle exit key somehow?
      // case "exit":
      // 	return;
      case "retry":
        this.practice.retry = true;
        this.practice.retryIter = 0;
        return;
      case "undo":
        this.undo();
        return;
      case "redo":
        this.redo();
        return;
      case "rotateCCW":
        this.input.keys.rotateCCW = true;
        break;
      case "rotateCW":
        this.input.keys.rotateCW = true;
        break;
      case "rotate180":
        this.input.keys.rotate180 = true;
        break;
      case "hold":
        this.input.keys.hold = true;
        break;
    }
    switch (event.key) {
      case "rotateCCW":
        if (this.input.firstInputTime == -1)
          this.input.firstInputTime = this.frame + this.subframe;
        this.#processRotate(-1);
        break;
      case "rotateCW":
        if (this.input.firstInputTime == -1)
          this.input.firstInputTime = this.frame + this.subframe;
        this.#processRotate(1);
        break;
      case "rotate180":
        if (!this.misc.allowed.spin180) return;
        if (this.input.firstInputTime == -1)
          this.input.firstInputTime = this.frame + this.subframe;
        this.#processRotate(2);
        break;
      case "hardDrop":
        if (this.misc.allowed.hardDrop === false || this.falling.safeLock !== 0)
          return;
        this.hardDrop();
        return;
      case "hold":
        this.hold();
        return;
    }
  }
  #keyup({ data: event }) {
    this.#processSubframe(event.subframe);
    switch (event.key) {
      case "moveLeft":
        this.input.lShift.held = false;
        this.input.lShift.das = 0;
        this.input.lastShift = this.input.rShift.held ? this.input.rShift.dir : this.input.lastShift;
        if (this.handling.cancel) {
          this.input.rShift.arr = this.handling.arr;
          this.input.rShift.das = 0;
        }
        break;
      case "moveRight":
        this.input.rShift.held = false;
        this.input.rShift.das = 0;
        this.input.lastShift = this.input.lShift.held ? this.input.lShift.dir : this.input.lastShift;
        if (this.handling.cancel) {
          this.input.lShift.arr = this.handling.arr;
          this.input.lShift.das = 0;
        }
        break;
      case "softDrop":
        this.state |= constants.flags.ACTION_SOFTDROP;
        this.input.keys.softDrop = false;
        break;
      // todo: handle exit key somehow?
      // case "exit":
      // 	return;
      case "retry":
        this.practice.retry = false;
        this.practice.retryIter = 0;
        return;
      case "rotateCCW":
        this.input.keys.rotateCCW = false;
        break;
      case "rotateCW":
        this.input.keys.rotateCW = false;
        break;
      case "rotate180":
        this.input.keys.rotate180 = false;
        break;
      case "hold":
        this.input.keys.hold = false;
        break;
    }
  }
  #activateShift(shift, hoisted) {
    this.input[shift].held = true;
    this.input[shift].das = hoisted ? this.handling.das - this.handling.dcd : 0;
    this.input[shift].arr = this.handling.arr;
    this.input.lastShift = this.input[shift].dir;
  }
  #processRotate(rotation) {
    this.falling.keys += rotation >= 2 ? 2 : 1;
    return this.#rotate(rotation);
  }
  #processSubframe(subframe) {
    if (subframe <= this.subframe) return;
    const delta = subframe - this.subframe;
    this.#processAllShift(delta);
    this.#fall(delta);
    this.subframe = subframe;
  }
  #processInterrupts() {
    if (this.misc.allowed.retry && this.practice.retry) {
      if (this.misc.stride) return this.retry();
      const tick = this.practice.retryIter++;
      if (tick > 15) {
        this.retry();
      }
    }
  }
  #__internal_shift() {
    if (!this.#isSleep()) {
      this.state |= constants.flags.ACTION_MOVE;
      if (legal(
        this.falling.absoluteAt({
          x: this.falling.location[0] + this.input.lastShift
        }),
        this.board.state
      )) {
        this.falling.location[0] += this.input.lastShift;
        if (this.falling.lockResets < 31) this.falling.lockResets++;
        this.#clearFlags(
          constants.flags.ROTATION_ALL | constants.flags.STATE_WALL
        );
        if (this.#is20G()) this.#slamToFloor();
        if (!this.#shouldLock()) this.falling.locking = 0;
        return true;
      } else {
        this.state |= constants.flags.STATE_WALL;
        return false;
      }
    }
  }
  #processShift(shift, delta) {
    if (!this.input[shift].held || this.input.lastShift !== this.input[shift].dir)
      return;
    const arrDelta = Math.max(
      0,
      delta - Math.max(0, this.handling.das - this.input[shift].das)
    );
    this.input[shift].das = Math.min(
      this.input[shift].das + delta,
      this.handling.das
    );
    if (this.input[shift].das < this.handling.das) return;
    if (this.#isSleep()) return;
    this.input[shift].arr += arrDelta;
    if (this.input[shift].arr < this.handling.arr) return;
    const arrMultiplier = this.handling.arr === 0 ? this.board.width : Math.floor(this.input[shift].arr / this.handling.arr);
    this.input[shift].arr -= this.handling.arr * arrMultiplier;
    for (let i = 0; i < arrMultiplier; i++) this.#__internal_shift();
  }
  #processAllShift(subFrameDiff = 1 - this.subframe) {
    this.#processShift("lShift", subFrameDiff);
    this.#processShift("rShift", subFrameDiff);
  }
  #tickSpike() {
    if (this.spike.timer > 0) {
      this.spike.timer--;
      if (this.spike.timer === 0) this.spike.count = 0;
    }
  }
  #run(frames) {
    for (let i = 0; i < frames.length; i++) {
      const frame = frames[i];
      switch (frame.type) {
        case "keydown":
          this.#keydown(frame);
          break;
        case "keyup":
          this.#keyup(frame);
          break;
        case "ige":
          if (this.zenith) {
            if (frame.data.type === "interaction" && frame.data.data.type === "garbage")
              this.zenith.addPendingGarbage(frame.data.data);
            else if (frame.data.type === "interaction_confirm")
              this.zenith.interactionConfirm(frame.data.data);
            else if (frame.data.type === "kev")
              this.zenith.kev(frame.data.data);
            else if (frame.data.type === "target" && this.multiplayer)
              this.multiplayer.targets = frame.data.data.targets;
            break;
          }
          if (frame.data.type === "trv.send") {
            const d = frame.data.data;
            this.igeHandler.sendAs({ playerID: d.gameid, amount: d.amt, iid: d.iid });
            break;
          }
          if (frame.data.type === "interaction") {
            if (frame.data.data.type === "garbage") {
              const original = frame.data.data.amt;
              const amount = this.multiplayer?.passthrough?.network ? this.igeHandler.receive({
                playerID: frame.data.data.gameid,
                ackiid: frame.data.data.ackiid,
                amount: frame.data.data.amt,
                iid: frame.data.data.iid
              }) : frame.data.data.amt;
              this.receiveGarbage({
                frame: Number.MAX_SAFE_INTEGER - this.garbageQueue.options.garbage.speed,
                amount,
                // trv: local (offline patch) rooms send no size: use the room's hole size
                size: frame.data.data.size ?? this.garbageQueue.options.garbage.holeSize ?? 1,
                cid: frame.data.data.iid,
                gameid: frame.data.data.gameid,
                confirmed: false
              });
              this.stats.garbage.receive += amount;
              this.events.emit("garbage.receive", {
                iid: frame.data.data.iid,
                amount,
                originalAmount: original
              });
            }
          } else if (frame.data.type === "interaction_confirm") {
            if (frame.data.data.type === "garbage") {
              this.garbageQueue.confirm(
                frame.data.data.iid,
                frame.data.data.gameid,
                // trv: older local rooms: garbage ready on arrival (no garbagespeed wait)
                frame.data.data.trvReady ? frame.frame - this.garbageQueue.options.garbage.speed : frame.frame
              );
              this.events.emit("garbage.confirm", {
                iid: frame.data.data.iid,
                gameid: frame.data.data.gameid,
                frame: frame.frame
              });
            }
          } else if (frame.data.type === "target" && this.multiplayer) {
            this.multiplayer.targets = frame.data.data.targets;
          }
          break;
      }
    }
  }
  tick(frames) {
    this.subframe = 0;
    if (this.zenith?.gameover) {
      this.frame++;
      return this.#flushRes();
    }
    if (this.zenith?.paused) {
      const iges = frames.filter((f) => f.type === "ige");
      if (iges.length) this.#run(iges);
      this.frame++;
      this.zenith.afterFall();
      return this.#flushRes();
    }
    if (frames.length > 0) this.#run(frames);
    this.frame++;
    this.#processAllShift();
    this.#fall();
    this.#processInterrupts();
    if (this.zenith) this.zenith.afterFall();
    this.#tickSpike();
    this.dynamic.gravity.tick();
    this.dynamic.garbageMultiplier.tick();
    this.dynamic.garbageCap.tick();
    return this.#flushRes();
  }
  receiveGarbage(...garbage) {
    this.garbageQueue.receive(...garbage);
  }
  getPreview(piece) {
    return tetrominoes[piece.toLowerCase()].preview;
  }
  connect(blocks) {
    const exists = (x, y) => {
      for (let i = 0; i < blocks.length; i++) {
        const block = blocks[i];
        if (block[0] === x && block[1] === y) return true;
      }
      return false;
    };
    const out = new Array(blocks.length);
    for (let i = 0; i < blocks.length; i++) {
      const x = blocks[i][0];
      const y = blocks[i][1];
      let state = 0;
      if (!exists(x, y - 1)) state |= 8 /* TOP */;
      if (!exists(x + 1, y)) state |= 4 /* RIGHT */;
      if (!exists(x, y + 1)) state |= 2 /* BOTTOM */;
      if (!exists(x - 1, y)) state |= 1 /* LEFT */;
      if (state === (8 /* TOP */ | 1 /* LEFT */) && !exists(x + 1, y + 1) || state === (8 /* TOP */ | 4 /* RIGHT */) && !exists(x - 1, y + 1) || state === (2 /* BOTTOM */ | 1 /* LEFT */) && !exists(x + 1, y - 1) || state === (2 /* BOTTOM */ | 4 /* RIGHT */) && !exists(x - 1, y - 1) || state === 2 /* BOTTOM */ && !exists(x + 1, y - 1) && !exists(x - 1, y - 1) || state === 1 /* LEFT */ && !exists(x + 1, y - 1) && !exists(x + 1, y + 1) || state === 8 /* TOP */ && !exists(x - 1, y + 1) && !exists(x + 1, y + 1) || state === 4 /* RIGHT */ && !exists(x - 1, y - 1) && !exists(x - 1, y + 1)) {
        state |= 16 /* CORNER */;
      }
      out[i] = [x, y, state];
    }
    return out;
  }
  getConnectedPreview(piece) {
    const data = tetrominoes[piece.toLowerCase()].preview;
    return {
      ...data,
      data: this.connect(data.data)
    };
  }
  /** @deprecated Engine.onQueuePieces is deprecated and no longer functional. Switch to Engine.events.on("queue.add", (pieces) => {}) instead. */
  onQueuePieces(_listener) {
    console.log(
      `${chalk_stub_default.redBright("[Triangle.js]")} Engine.onQueuePieces is deprecated and no longer functional. Switch to Engine.events.on("queue.add", (pieces) => {}) instead.`
    );
  }
  get currentSpike() {
    return this.spike.count;
  }
  static colorMap = {
    ["i" /* I */]: chalk_stub_default.bgCyan,
    ["j" /* J */]: chalk_stub_default.bgBlue,
    ["l" /* L */]: chalk_stub_default.bgYellow,
    ["o" /* O */]: chalk_stub_default.bgWhite,
    ["s" /* S */]: chalk_stub_default.bgGreenBright,
    ["t" /* T */]: chalk_stub_default.bgMagentaBright,
    ["z" /* Z */]: chalk_stub_default.bgRedBright,
    ["gb" /* GARBAGE */]: chalk_stub_default.bgBlackBright,
    ["bomb" /* BOMB */]: chalk_stub_default.bgHex("#FFA500")
  };
  get text() {
    const boardTop = this.board.state.findIndex(
      (row) => row.every((block) => block === null)
    );
    const height = Math.max(this.garbageQueue.size, boardTop, 0);
    const output = [];
    for (let i = 0; i < height; i++) {
      let str = i % 2 === 0 ? "|" : " ";
      if (i < this.garbageQueue.size) str += " " + chalk_stub_default.bgRed(" ") + " ";
      else str += "   ";
      if (i > boardTop) {
        output.push(
          str + "  ".repeat(this.board.width) + " " + (i % 2 === 0 ? "|" : " ")
        );
        continue;
      }
      for (let j = 0; j < this.board.width; j++) {
        const block = this.board.state[i][j];
        str += block ? _Engine.colorMap[block.mino]("  ") : "  ";
      }
      output.push(str + " " + (i % 2 === 0 ? "|" : " "));
    }
    return output.reverse().join("\n");
  }
  /** Return an engine with the same config. Does not preserve state. */
  clone() {
    return new _Engine(this.initializer);
  }
};

// ../tetrio-replay-video/src/defaults.js
var OPTION_DEFAULTS = {
  "seed_random": false,
  "score": 0,
  "are": 0,
  "lineclear_are": 0,
  "g": 0.02,
  "gincrease": 0,
  "gmargin": 0,
  "gravitymay20g": true,
  "shielded": 0,
  "hasgarbage": false,
  "usebombs": false,
  "garbagespeed": 20,
  "garbagefavor": 0,
  "garbagemultiplier": 1,
  "receivemultiplier": 1,
  "cancelmultiplier": 1,
  "garbagemargin": 0,
  "garbageincrease": 0,
  "garbageholesize": 1,
  "garbagephase": 0,
  "garbagequeue": false,
  "garbageentry": "instant",
  "garbageare": 5,
  "garbagearebump": 12,
  "garbagecap": 8,
  "garbagecapincrease": 0,
  "garbagecapmargin": 0,
  "garbagecapmax": 40,
  "garbageabsolutecap": 0,
  "garbageattackcap": 0,
  "garbagetargetbonus": "none",
  "garbageblocking": "combo blocking",
  "passthrough": "zero",
  "openerphase": 0,
  "roundmode": "down",
  "garbagespecialbonus": false,
  "spinbonuses": "T-spins",
  "combotable": "multiplier",
  "kickset": "SRS+",
  "bagtype": "7-bag",
  "messiness_change": 1,
  "messiness_inner": 0,
  "messiness_nosame": false,
  "messiness_center": false,
  "messiness_timeout": 0,
  "b2bchaining": false,
  "b2bcharging": false,
  "b2bextras": false,
  "b2bcharge_at": 4,
  "b2bcharge_base": 0,
  "allclears": true,
  "allclear_garbage": 10,
  "allclear_b2b": 0,
  "allclear_b2b_sends": false,
  "allclear_b2b_dupes": true,
  "allclear_charges": false,
  "allow_harddrop": true,
  "allow180": false,
  "infinite_hold": false,
  "infinite_movement": false,
  "nextcount": 5,
  "clutch": true,
  "no_szo": false,
  "nolockout": false,
  "manual_allowed": true,
  "new_payback": false,
  "can_undo": false,
  "boardwidth": 10,
  "boardheight": 20,
  "boardbuffer": 20,
  "stock": 0,
  "infinite_stock": false,
  "locktime": 30,
  "lockresets": 15,
  "prestart": 0,
  "precountdown": 0,
  "countdown": false,
  "countdown_count": 3,
  "countdown_interval": 1e3,
  "inverted": false,
  "mission": "",
  "mission_type": "mission",
  "no_mission_sound": false,
  "objective_type": "none",
  "objective_count": 0,
  "objective_time": 0,
  "objective_result": "",
  "zoominto": "none",
  "noextrawidth": false,
  "stride": false,
  "pro": false,
  "pro_alert": false,
  "pro_retry": false,
  "can_retry": false,
  "slot_counter1": "",
  "slot_counter2": "",
  "slot_counter3": "",
  "slot_counter4": "",
  "slot_counter5": "",
  "slot_bar1": "",
  "slot_bar2": "",
  "absolute_lines": false,
  "display_zen": false,
  "display_username": false,
  "display_fire": false,
  "display_replay": false,
  "display_next": true,
  "display_hold": true,
  "display_shadow": true,
  "levels": false,
  "masterlevels": false,
  "startinglevel": 1,
  "levelspeed": 1,
  "levelstatic": false,
  "levelstaticspeed": 10,
  "levelgbase": 0.8,
  "levelgspeed": 7e-3,
  "boardskin": "generic",
  "map": "",
  "room_handling": false,
  "room_handling_arr": 2,
  "room_handling_das": 10,
  "room_handling_sdf": 6,
  "noreplay": false,
  "nosound": false,
  "bgmnoreset": false,
  "neverstopbgm": false,
  "song": "RANDOMcalm",
  "survivalmode": "none",
  "survival_messiness": 0,
  "survival_layer_amt": 10,
  "survival_layer_non": false,
  "survival_layer_min": 0,
  "survival_timer_itv": 1,
  "survival_cap": 0,
  "invisible": false,
  "master_invisible": false,
  "void_holes": 0,
  "void_holes_hungryness": 12,
  "tutorial": false,
  "usezenconfig": false,
  "zenlevels": false,
  "zenlevel": 1,
  "zenprogress": 0,
  "nosiren": false,
  "anchorseed": false,
  "forfeit_time": 60,
  "username": "",
  "latencymode": "medium",
  "fulloffset": 300,
  "fullinterval": 300,
  "fromretry": false,
  "retryisclear": false,
  "topoutisclear": false,
  "zenith": false,
  "zenith_expert": false,
  "zenith_doublehole": false,
  "zenith_volatile": false,
  "zenith_gravity": false,
  "zenith_messy": false,
  "zenith_allspin": false,
  "zenith_duo": false,
  "zenith_mods": [],
  "zenith_ally": [],
  "zenith_allyexpert": false,
  "zenith_isshadowedside": false,
  "TEMP_zenith_rng": false,
  "TEMP_zenith_grace": "",
  "version": 19,
  "handling": {
    "arr": 2,
    "das": 10,
    "dcd": 1,
    "sdf": 6,
    "safelock": true,
    "cancel": false,
    "may20g": true,
    "irs": "tap",
    "ihs": "tap"
  }
};

// ../tetrio-replay-video/src/replay.js
var ZENITH_RUNTIME_OPTIONS = ["messiness_change", "messiness_inner", "messiness_center", "garbagefavor", "garbagephase", "receivemultiplier", "clutch"];
function resolveOptions(rep) {
  const end = rep.events.find((e) => e.type === "end");
  const endOpts = end && end.data && end.data.options || {};
  const zen = !!(rep.options && rep.options.zenith) || !!endOpts.zenith;
  const start = { ...endOpts };
  if (zen) for (const k of ZENITH_RUNTIME_OPTIONS) delete start[k];
  const o = { ...OPTION_DEFAULTS, ...start, ...rep.options };
  o.handling = { ...OPTION_DEFAULTS.handling, ...rep.options.handling || endOpts.handling || {} };
  return o;
}
function createEngine(o, date = /* @__PURE__ */ new Date()) {
  const eng = new Engine({
    multiplayer: { opponents: [], passthrough: o.passthrough },
    board: { width: o.boardwidth, height: o.boardheight, buffer: o.boardbuffer ?? 20 },
    kickTable: o.kickset,
    options: {
      comboTable: o.combotable,
      garbageBlocking: o.garbageblocking,
      clutch: o.clutch,
      garbageTargetBonus: o.garbagetargetbonus,
      spinBonuses: o.spinbonuses,
      stock: o.stock
    },
    queue: { minLength: 31, seed: o.seed, type: o.bagtype, noSZO: !!o.no_szo },
    garbage: {
      cap: {
        absolute: o.garbageabsolutecap,
        increase: o.garbagecapincrease,
        max: o.garbagecapmax,
        value: o.garbagecap,
        marginTime: o.garbagecapmargin
      },
      multiplier: { value: o.garbagemultiplier, increase: o.garbageincrease, marginTime: o.garbagemargin },
      boardWidth: o.boardwidth,
      garbage: { speed: o.garbagespeed, holeSize: o.garbageholesize },
      messiness: {
        change: o.messiness_change,
        nosame: o.messiness_nosame,
        timeout: o.messiness_timeout,
        within: o.messiness_inner,
        center: o.messiness_center ?? false
      },
      bombs: o.usebombs,
      seed: o.seed,
      rounding: o.roundmode,
      openerPhase: o.openerphase,
      specialBonus: o.garbagespecialbonus
    },
    pc: o.allclears ? { garbage: o.allclear_garbage, b2b: o.allclear_b2b } : false,
    b2b: {
      chaining: o.b2bchaining,
      charging: o.b2bcharging ? { at: o.b2bcharge_at, base: o.b2bcharge_base } : false
    },
    gravity: { value: o.g, increase: o.gincrease, marginTime: o.gmargin },
    misc: {
      movement: {
        infinite: o.infinite_movement,
        lockResets: o.lockresets,
        lockTime: o.locktime,
        may20G: o.gravitymay20g ?? false
      },
      allowed: {
        spin180: o.allow180,
        hardDrop: o.allow_harddrop,
        hold: o.display_hold,
        undo: o.can_undo,
        retry: o.can_retry
      },
      infiniteHold: o.infinite_hold,
      stride: o.stride,
      username: o.username,
      // Engine behaviour depends on the game date (TETR.IO rule changes).
      date
    },
    handling: o.handling,
    // QP (zenith): TETR.IO's garbage / altitude rules need the full option set
    zenith: o.zenith ? o : void 0
  });
  const so = eng.zenith?.so;
  if (o.coach_tl_holes && so) for (const [k, v] of [["messiness_change", 1], ["messiness_inner", 0], ["messiness_center", false], ["messiness_nosame", false]])
    Object.defineProperty(so, k, { get: () => v, set: () => {
    }, configurable: true });
  return eng;
}

// ../tetrio-hub/tools/patch/ai-src/engine/ai-tshape-table.js
(function(root) {
  root.LocalTShapeTable = { "3": 0.042, "5": -0.053, "6": -0.031, "7": -0.221, "14": -0.439, "15": -0.103, "21": -0.216, "23": -0.153, "28": -0.149, "29": -0.44, "30": 0.335, "31": -0.133, "35": -0.252, "38": -0.031, "39": -0.111, "43": -0.406, "46": -0.331, "47": -0.085, "51": -0.221, "53": -0.254, "55": -0.155, "70": 0.703, "71": -0.424, "78": -0.254, "79": -0.148, "86": -0.03, "93": -0.317, "94": 0.025, "95": -0.071, "103": -0.118, "107": -0.074, "111": -0.072, "151": 0.033, "157": -0.135, "158": -0.196, "159": -0.1, "177": -0.049, "179": -0.216, "181": 0.058, "183": -0.036, "196": -0.044, "197": 0.186, "199": -0.036, "205": 0.577, "206": -0.081, "207": -0.439, "214": 0.113, "215": -0.344, "221": 0.064, "222": 0.309, "223": -0.151, "259": 0.375, "263": -0.145, "267": -0.048, "271": -0.273, "279": -0.05, "291": -0.131, "295": -0.19, "302": -0.384, "307": -0.036, "309": -0.336, "311": -0.031, "335": 0.102, "359": -0.051, "367": -0.072, "389": -0.048, "391": -0.167, "407": -0.295, "417": -0.038, "421": 1.855, "423": -0.241, "435": -0.101, "437": -0.181, "439": -0.027, "518": -0.043, "519": -0.201, "527": -0.103, "535": -0.047, "541": -0.044, "543": -0.046, "550": -0.052, "551": -0.031, "555": -0.054, "559": 0.332, "582": 0.038, "583": 0.061, "589": 0.054, "590": -0.03, "591": -0.219, "599": -0.063, "605": -0.223, "615": -0.117, "623": -0.23, "708": -0.031, "719": -0.262, "726": -0.116, "727": 0.94, "733": -0.094, "734": -0.221, "735": 0.203, "815": 0.078, "871": 0.107, "879": 0.512, "1175": -0.089, "1182": -0.037, "1183": -0.329, "1203": -0.073, "1207": -0.26, "1229": -0.037, "1231": -0.023, "1238": -0.05, "1246": -0.125, "1247": -0.084, "1431": -0.283, "1445": 0.427, "1447": 0.162, "1459": -0.032, "1463": -0.144, "1540": -0.031, "1551": -0.216, "1606": -0.084, "1607": -0.205, "1613": -0.133, "1615": -0.204, "1631": 0.178, "1671": -0.045, "1687": -0.053, "1694": -0.037, "1695": -0.022, "1741": 0.142, "1743": 0.087, "1750": -0.104, "1751": 0.409, "1757": -0.111, "1758": -0.262, "1759": -0.028, "2051": -0.281, "2055": -0.289, "2063": -0.199, "2087": 1.047, "2095": 0.297, "2099": -0.048, "2123": -0.065, "2127": -0.057, "2307": 0.982, "2309": -0.137, "2311": -0.07, "2319": -0.17, "2339": -0.067, "2341": 0.645, "2343": -0.15, "2350": -0.044, "2351": -0.072, "2355": 0.044, "2357": -0.176, "2359": -0.034, "2379": -0.06, "2406": -0.032, "2415": 0.032, "2433": -0.033, "2451": -0.196, "2455": 0.02, "2469": 0.274, "2471": -0.238, "2483": 0.129, "2485": -0.192, "2487": -0.206, "2927": -0.153, "3079": -0.24, "3109": -0.065, "3127": 0.111, "3219": -0.043, "3255": -0.229, "3329": -0.06, "3365": -0.328, "3367": -0.289, "3381": 0.046, "3383": 0.437, "3475": -0.193, "3479": 0.125, "3489": -0.06, "3493": 1.053, "3495": 0.149, "3507": 0.312, "3511": -0.146, "4099": -0.04, "4103": -0.266, "4110": -0.398, "4111": -0.136, "4117": -0.375, "4119": -0.128, "4125": -0.343, "4126": -0.058, "4127": -0.147, "4131": -0.227, "4134": -0.031, "4135": -0.102, "4139": -0.203, "4142": -0.027, "4143": -0.164, "4145": -0.051, "4147": -0.224, "4149": -0.341, "4151": -0.175, "4166": 0.612, "4167": -0.349, "4174": -0.161, "4175": -0.221, "4182": -0.039, "4188": 0.102, "4189": 0.054, "4190": -0.167, "4191": -0.189, "4195": -0.042, "4198": -0.156, "4203": -0.157, "4206": -0.051, "4207": -0.29, "4247": -0.199, "4253": -0.165, "4254": -0.217, "4255": -0.04, "4275": -0.303, "4277": 0.087, "4279": -0.193, "4295": 0.131, "4300": -0.051, "4301": 0.917, "4303": -0.345, "4311": 0.092, "4317": 0.136, "4318": 0.226, "4319": -0.138, "4359": -0.239, "4363": -0.076, "4367": -0.257, "4387": -0.213, "4391": -0.213, "4395": -0.289, "4398": -0.413, "4399": -0.077, "4401": -0.039, "4403": -0.131, "4405": -0.128, "4407": -0.082, "4427": -0.091, "4431": -0.088, "4455": -0.073, "4459": 0.298, "4462": -0.079, "4463": 0.192, "4485": -0.048, "4487": -0.117, "4503": -0.048, "4517": 3.405, "4519": -0.215, "4531": -0.116, "4533": -0.251, "4535": -0.096, "4615": -0.129, "4623": 0.22, "4631": -0.071, "4637": -0.043, "4639": 0.16, "4651": -0.089, "4654": -0.043, "4655": -0.144, "4678": 0.103, "4679": 0.29, "4686": -0.07, "4687": -0.117, "4701": -0.204, "4703": 0.074, "4715": 0.207, "4718": -0.034, "4719": -0.084, "4804": -0.031, "4812": -0.051, "4813": 0.055, "4815": -0.32, "4823": 0.392, "4829": -0.125, "4830": -0.095, "4831": -0.056, "4903": -0.053, "4911": 0.024, "4974": -0.092, "5271": 0.143, "5278": 0.089, "5279": -0.054, "5299": -0.038, "5303": 0.102, "5319": -0.048, "5325": 0.209, "5335": 0.108, "5343": -0.076, "5541": 0.465, "5543": -0.167, "5555": -0.032, "5559": -0.306, "5639": -0.047, "5702": -0.122, "5703": -0.06, "5709": -0.155, "5711": 0.099, "5725": -0.082, "5726": -0.06, "5727": 0.358, "5782": -0.06, "5789": -0.034, "5791": -0.228, "5837": 0.727, "5838": 0.205, "5839": -0.127, "5847": 0.571, "5853": -0.195, "5854": 0.107, "5855": 0.085, "6147": -0.044, "6151": -0.12, "6159": -0.067, "6163": -0.033, "6183": -0.176, "6187": 0.12, "6190": 0.21, "6191": 1.042, "6195": -0.059, "6199": 0.291, "6223": -0.106, "6403": 0.361, "6405": 0.249, "6407": 0.179, "6415": -0.047, "6435": 0.08, "6437": 0.316, "6439": -0.109, "6443": -0.093, "6446": -0.238, "6447": -0.223, "6453": 0.113, "6455": -0.025, "6511": -0.158, "6529": -0.063, "6533": -0.091, "6535": -0.043, "6547": -0.052, "6551": 0.072, "6565": -0.238, "6567": -0.259, "6581": -0.155, "6583": 0.048, "7023": -0.079, "7223": 0.105, "7351": -0.044, "7461": -0.044, "7463": -0.22, "7479": 0.304, "7575": 0.096, "7589": 0.929, "7591": -0.363, "7603": 0.131, "7607": -0.17, "8199": -0.137, "8206": -0.403, "8207": -0.427, "8213": -0.051, "8215": -0.207, "8220": 0.062, "8221": -0.327, "8222": -0.344, "8223": -0.219, "8227": -0.264, "8231": -0.43, "8235": -0.09, "8238": -0.06, "8239": -0.248, "8243": -0.409, "8245": -0.308, "8247": -0.285, "8262": 0.188, "8263": -0.3, "8271": -0.373, "8285": 1.615, "8286": 0.636, "8291": -0.042, "8294": -0.184, "8295": -0.287, "8299": -0.195, "8302": -0.043, "8303": -0.488, "8343": -0.085, "8350": -0.046, "8351": -0.42, "8371": -0.128, "8373": -0.099, "8375": -0.271, "8389": -0.127, "8397": -0.157, "8399": -0.305, "8407": 0.169, "8413": 0.146, "8415": -0.393, "8451": -0.051, "8455": -0.041, "8459": -0.183, "8462": -0.134, "8463": -0.111, "8467": 0.103, "8483": -0.046, "8486": -0.073, "8487": -0.409, "8491": -0.117, "8494": -0.396, "8495": -0.377, "8497": 0.046, "8499": 0.191, "8501": 0.397, "8503": 0.102, "8527": 0.07, "8550": -0.124, "8559": -0.352, "8581": -0.047, "8583": -0.133, "8611": -0.047, "8613": -0.212, "8615": -0.311, "8627": -0.175, "8629": -0.244, "8631": -0.439, "8710": -0.053, "8719": -0.176, "8747": -0.177, "8750": -0.037, "8751": -0.048, "8775": -0.296, "8781": -0.073, "8783": -0.33, "8797": 0.249, "8798": 0.294, "8799": -0.2, "8807": -0.276, "8811": -0.12, "8815": -0.212, "8909": -0.076, "8911": -0.238, "8926": -0.042, "8927": -0.458, "9062": -0.045, "9063": 0.077, "9067": -0.073, "9070": -0.076, "9071": -0.203, "9375": -0.117, "9399": -0.289, "9421": -0.045, "9423": -0.23, "9438": -0.055, "9439": -0.291, "9651": -0.048, "9653": -0.04, "9655": -0.268, "9807": -0.037, "9821": -0.075, "9822": 0.112, "9823": 0.047, "9885": -0.076, "9887": -0.112, "9934": 0.121, "9935": -0.184, "9949": -0.045, "9951": -0.368, "10255": -0.223, "10275": -0.042, "10279": -0.179, "10286": 0.252, "10287": -0.107, "10293": -0.036, "10295": -0.077, "10499": 0.052, "10501": 0.207, "10503": -0.038, "10510": -0.16, "10511": -0.239, "10533": -0.046, "10535": -0.177, "10543": -0.452, "10549": 0.292, "10551": 0.179, "10575": -0.045, "10598": -0.035, "10661": -0.044, "10663": -0.152, "10677": 0.128, "10679": -0.273, "11119": -0.157, "11303": -0.169, "11559": -0.114, "11571": -0.042, "11573": 0.228, "11575": 0.108, "11687": -0.198, "11701": -0.132, "11703": -0.072, "16387": 0.53, "16390": 0.102, "16391": -0.097, "16398": -0.044, "16399": 0.101, "16407": -0.062, "16415": 0.227, "16419": -0.036, "16423": -0.208, "16439": 0.459, "16454": 0.111, "16463": 0.638, "16479": 0.151, "16483": -0.047, "16494": -0.054, "16495": 0.286, "16535": 0.158, "16543": -0.097, "16567": 0.076, "16591": -0.116, "16599": -0.28, "16606": -0.132, "16607": 0.425, "16655": -0.043, "16679": -0.181, "16693": -0.077, "16695": -0.178, "16751": -0.157, "16791": -0.088, "16807": -0.059, "16823": -0.24, "16903": 0.027, "16927": -0.14, "16943": -0.096, "16967": -0.084, "16973": 0.102, "16975": -0.291, "16991": 0.115, "17003": -0.034, "17006": -0.044, "17007": 0.091, "17103": -0.042, "17119": 0.134, "17191": -0.088, "17623": -0.03, "17815": -0.095, "17999": -0.049, "18015": -0.057, "18127": -0.271, "18134": -0.054, "18143": -0.163, "18467": -0.036, "18471": 0.11, "18487": -0.147, "18695": -0.176, "18725": 0.231, "18727": -0.029, "18735": 0.028, "18743": -0.16, "18799": 0.137, "18839": -0.064, "18855": 0.11, "18871": 0.073, "19639": -0.042, "19767": -0.048, "19879": -0.127, "19895": 0.401, "20483": 0.377, "20487": -0.244, "20491": 0.207, "20494": -0.119, "20495": -0.077, "20501": 0.051, "20503": 0.035, "20509": -0.234, "20510": 0.117, "20511": -0.083, "20515": 0.118, "20518": 0.112, "20519": -0.154, "20526": 0.128, "20527": 0.075, "20533": 0.137, "20550": -0.074, "20551": -0.289, "20558": -0.113, "20559": -0.154, "20573": 0.319, "20574": 0.038, "20575": 0.127, "20582": -0.228, "20583": -0.184, "20587": -0.081, "20590": -0.092, "20591": -0.341, "20629": -0.054, "20631": 0.12, "20637": -0.253, "20638": -0.113, "20639": 0.18, "20659": -0.197, "20661": 0.037, "20663": -0.074, "20679": -0.052, "20684": -0.046, "20685": 0.274, "20686": 0.247, "20687": -0.279, "20695": -0.127, "20700": -0.041, "20701": 0.043, "20702": -0.22, "20703": 0.032, "20739": 0.218, "20743": -0.338, "20747": -0.127, "20751": -0.187, "20771": -0.175, "20775": -0.184, "20779": -0.207, "20782": -0.115, "20783": -0.135, "20787": -0.305, "20789": -0.133, "20791": -0.02, "20807": -0.123, "20815": -0.088, "20838": 0.199, "20839": -0.344, "20843": -0.103, "20846": -0.044, "20847": -0.089, "20883": -0.149, "20887": -0.128, "20899": -0.177, "20901": 3.643, "20903": -0.297, "20915": 0.124, "20917": -0.326, "20919": -0.028, "20998": -0.23, "20999": -0.215, "21007": 0.044, "21021": 0.124, "21022": -0.056, "21023": 0.104, "21031": -0.059, "21035": 0.451, "21038": 0.125, "21039": 1.413, "21062": 0.474, "21063": 0.534, "21069": 0.363, "21070": -0.109, "21071": -0.092, "21079": -0.064, "21085": -0.298, "21086": -0.059, "21087": 0.16, "21095": -0.181, "21102": -0.025, "21103": -0.299, "21143": -0.031, "21188": -0.031, "21191": -0.05, "21197": -0.031, "21198": 0.092, "21199": 0.144, "21206": 0.08, "21207": 0.2, "21213": -0.184, "21214": 0.331, "21215": 0.159, "21291": -0.033, "21319": -0.045, "21359": -0.125, "21599": -0.052, "21655": -0.026, "21661": -0.058, "21663": 0.154, "21687": 0.028, "21711": 0.372, "21719": -0.092, "21727": -0.06, "21911": -0.047, "21925": 0.282, "21927": -0.025, "21943": -0.247, "22022": -0.053, "22023": -0.047, "22031": -0.046, "22047": -0.052, "22086": -0.036, "22087": -0.032, "22093": -0.115, "22095": 0.029, "22109": 0.655, "22110": -0.149, "22111": 0.379, "22175": 0.044, "22221": 1.011, "22223": -0.053, "22230": -0.164, "22231": -0.103, "22237": -0.165, "22238": -0.059, "22239": -0.071, "22531": -0.13, "22535": -0.047, "22543": -0.087, "22547": -0.063, "22551": -0.041, "22563": 0.087, "22567": 0.247, "22571": 0.087, "22574": 0.316, "22575": 1.134, "22579": -0.07, "22583": -0.103, "22787": 0.587, "22789": 0.338, "22791": 0.181, "22799": -0.031, "22821": 1.287, "22823": -0.181, "22830": -0.048, "22831": 0.031, "22835": 0.046, "22837": -0.205, "22839": -0.072, "22863": -0.092, "22886": -0.122, "22891": -0.216, "22895": -0.296, "22917": 0.102, "22919": -0.136, "22935": -0.159, "22947": -0.04, "22949": 1.519, "22951": -0.031, "22963": 0.124, "22965": -0.291, "22967": 0.107, "23119": -0.104, "23334": 0.463, "23335": 0.767, "23367": -0.03, "23403": -0.277, "23407": -0.321, "23735": -0.114, "23813": -0.054, "23845": -0.107, "23847": -0.059, "23859": 0.405, "23861": -0.327, "23863": 0.36, "23943": -0.03, "23959": -0.084, "23971": -0.084, "23973": 1.497, "23975": 0.236, "23987": -0.171, "23989": -0.242, "23991": -0.026, "24583": 0.335, "24587": -0.046, "24590": -0.341, "24591": -0.416, "24597": -0.083, "24599": 0.937, "24604": 0.105, "24605": 0.175, "24606": -0.133, "24607": -0.025, "24611": -0.3, "24615": -0.389, "24619": 0.149, "24622": 0.184, "24623": 0.739, "24627": -0.324, "24629": -0.142, "24631": 0.186, "24646": 0.533, "24647": -0.42, "24651": 0.219, "24654": -0.08, "24655": -0.028, "24662": -0.048, "24663": -0.046, "24668": 0.13, "24669": 0.388, "24670": 0.556, "24671": 0.356, "24675": -0.08, "24678": -0.193, "24679": -0.408, "24683": -0.249, "24686": -0.203, "24687": -0.323, "24727": -0.038, "24734": -0.181, "24735": -0.065, "24755": 0.103, "24757": 0.122, "24759": 0.207, "24773": -0.233, "24774": -0.044, "24775": -0.088, "24781": -0.155, "24782": -0.178, "24783": -0.425, "24797": -0.206, "24798": -0.217, "24799": -0.385, "24835": 0.378, "24839": -0.291, "24843": -0.182, "24846": -0.036, "24847": -0.331, "24851": 0.117, "24867": -0.11, "24875": -0.185, "24878": 0.081, "24879": -0.234, "24881": 0.249, "24883": 0.686, "24885": 0.308, "24887": 0.199, "24899": 0.089, "24910": 0.308, "24911": 0.314, "24934": -0.091, "24935": 0.147, "24939": 0.795, "24942": -0.039, "24943": 0.289, "24963": -0.056, "24965": -0.048, "24967": 0.172, "24995": -0.375, "24997": -0.125, "24999": -0.438, "25011": -0.108, "25013": -0.227, "25015": -0.271, "25094": 0.115, "25103": -0.176, "25119": -0.165, "25122": -0.031, "25127": -0.081, "25131": -0.092, "25134": -0.078, "25135": 0.397, "25158": 0.159, "25159": -0.106, "25166": -0.038, "25167": -0.186, "25175": -0.251, "25181": 0.255, "25182": 0.496, "25183": 0.138, "25187": -0.041, "25191": -0.181, "25195": -0.038, "25198": -0.09, "25199": -0.301, "25284": 0.385, "25286": -0.157, "25292": -0.052, "25293": -0.268, "25294": -0.049, "25295": -0.287, "25303": 0.897, "25309": -0.226, "25310": -0.049, "25311": -0.098, "25359": -0.084, "25383": -0.046, "25390": 0.031, "25391": -0.046, "25419": -0.04, "25423": -0.04, "25447": -0.036, "25451": -0.123, "25454": -0.031, "25455": -0.369, "25695": 0.108, "25757": -0.031, "25759": -0.079, "25779": -0.039, "25783": -0.045, "25799": 0.059, "25807": -0.282, "25821": 0.372, "25822": -0.123, "25823": -0.129, "25895": 0.029, "26007": -0.048, "26021": -0.121, "26023": -0.042, "26037": -0.172, "26039": -0.252, "26127": -0.049, "26182": -0.031, "26189": 0.378, "26191": -0.079, "26205": 1.285, "26206": 0.342, "26207": 0.259, "26269": -0.14, "26318": -0.049, "26319": -0.368, "26333": -0.125, "26334": -0.094, "26335": -0.142, "26627": -0.038, "26631": -0.048, "26639": -0.128, "26647": -0.025, "26659": -0.193, "26663": -0.079, "26667": 0.118, "26670": -0.177, "26671": 0.173, "26679": 0.213, "26735": -0.119, "26883": 2.091, "26891": -0.083, "26895": -0.173, "26919": -0.141, "26923": -0.225, "26926": 0.453, "26927": -0.408, "26931": -0.037, "26933": 0.053, "26935": 0.215, "26951": -0.039, "26959": -0.047, "26982": -0.081, "26987": -0.054, "26990": -0.076, "26991": -0.47, "27011": 0.106, "27015": -0.105, "27043": -0.131, "27045": -0.079, "27047": 0.176, "27059": -0.116, "27061": 0.109, "27063": 0.064, "27151": -0.048, "27179": 0.103, "27243": -0.039, "27247": 0.475, "27431": 0.198, "27438": 0.21, "27439": 0.125, "27499": -0.034, "27503": -0.188, "27687": -0.136, "27827": -0.289, "27831": -0.177, "27909": 0.24, "27927": -0.033, "27943": 0.686, "27955": 0.161, "27957": 2.259, "27959": 0.177, "28071": -0.147, "28083": -0.155, "28085": -0.216, "28087": -0.211, "32815": -0.107, "33063": -0.031, "33327": -0.039, "33503": -0.043, "36867": 1.287, "36870": 0.304, "36871": -0.172, "36878": -0.045, "36879": 0.153, "36887": -0.045, "36894": -0.055, "36895": -0.095, "36899": -0.052, "36903": -0.088, "36907": -0.055, "36911": -0.195, "36915": -0.049, "36919": -0.349, "36934": -0.031, "36935": -0.04, "36939": 0.549, "36942": 0.13, "36943": 0.583, "36957": -0.085, "36959": -0.266, "36963": -0.048, "36966": -0.132, "36967": -0.046, "36975": -0.041, "36999": -0.155, "37023": 0.118, "37063": -0.05, "37071": 0.208, "37087": -0.114, "37127": -0.098, "37131": -0.048, "37134": -0.118, "37135": 0.337, "37155": -0.342, "37159": 0.407, "37171": -0.29, "37173": -0.136, "37175": -0.409, "37191": -0.101, "37195": 0.824, "37199": 0.629, "37219": -0.182, "37222": 0.915, "37223": 0.528, "37230": 0.071, "37231": 1.25, "37271": -0.05, "37287": -0.053, "37301": -0.036, "37303": 0.369, "37391": -0.079, "37407": -0.128, "37423": -0.192, "37447": -0.065, "37454": -0.105, "37455": 0.204, "37469": -0.052, "37470": 0.21, "37471": -0.288, "37479": 0.114, "37575": -0.101, "37583": 0.189, "37597": 0.082, "37598": -0.043, "37599": 2.333, "37679": -0.042, "37707": -0.047, "37711": -0.14, "37735": 0.099, "37742": -0.039, "37743": -0.056, "38109": -0.086, "38111": -0.047, "38295": -0.045, "38325": -0.096, "38406": 0.604, "38479": 0.318, "38495": -0.179, "38607": 0.099, "38623": -0.148, "38947": -0.088, "38951": -0.05, "38955": -0.22, "38958": -0.043, "38959": -0.217, "38967": -0.053, "39203": -0.047, "39207": 0.101, "39215": -0.04, "39219": -0.022, "39221": -0.077, "39223": -0.343, "39267": -0.051, "39271": -0.181, "39279": -0.079, "39301": 0.469, "39303": -0.043, "39333": 0.42, "39335": -0.054, "39347": 0.154, "39349": -0.213, "39351": 1.173, "39435": 0.24, "39719": -0.072, "39779": -0.05, "39783": 0.599, "39790": -0.086, "40247": -0.302, "40375": -0.128, "40967": -0.083, "40974": -0.051, "40975": -0.151, "40983": -0.211, "40988": 0.098, "40989": -0.276, "40990": -0.211, "40991": -0.153, "40995": 0.067, "40999": -0.174, "41003": 0.303, "41006": 1.874, "41007": 2, "41011": -0.24, "41013": -0.177, "41015": -0.355, "41030": -0.132, "41031": 0.04, "41038": -0.34, "41039": -0.379, "41052": 0.112, "41053": -0.105, "41054": -0.101, "41055": -0.244, "41059": -0.098, "41062": -0.247, "41063": -0.378, "41067": -0.202, "41070": -0.121, "41071": -0.423, "41118": -0.041, "41119": 0.119, "41141": -0.027, "41143": -0.194, "41159": -0.212, "41165": -0.034, "41166": -0.038, "41175": -0.124, "41181": -0.366, "41182": 0.386, "41183": -0.289, "41219": 0.563, "41223": -0.23, "41227": -0.152, "41230": -0.186, "41231": -0.329, "41239": -0.041, "41251": -0.132, "41255": -0.437, "41259": -0.363, "41262": 0.08, "41263": -0.324, "41267": 0.391, "41269": -0.236, "41271": -0.296, "41283": 0.42, "41291": -0.14, "41294": 0.092, "41295": 0.675, "41318": 0.031, "41319": 0.534, "41323": 2.32, "41326": 0.371, "41327": 0.805, "41347": -0.039, "41349": 0.112, "41351": -0.073, "41367": -0.039, "41381": -0.09, "41383": 0.044, "41395": -0.163, "41397": -0.284, "41399": -0.241, "41479": -0.05, "41486": 0.369, "41487": 0.136, "41494": 0.107, "41503": -0.422, "41511": -0.037, "41515": 3.255, "41518": 1.242, "41519": 3.565, "41542": 0.122, "41543": 0.39, "41550": -0.045, "41551": -0.332, "41565": -0.032, "41566": 0.117, "41567": -0.371, "41571": -0.077, "41575": -0.353, "41579": -0.248, "41582": 0.022, "41583": 0.1, "41623": -0.061, "41668": 0.457, "41669": 0.34, "41670": 0.703, "41671": -0.2, "41677": -0.043, "41679": 0.598, "41686": 0.818, "41687": 0.252, "41693": 0.205, "41694": -0.258, "41695": 0.535, "41735": -0.091, "41743": -0.214, "41767": -0.245, "41775": 0.102, "41803": -0.178, "41807": -0.051, "41827": -0.082, "41830": 0.087, "41831": -0.143, "41835": -0.396, "41838": -0.35, "41839": -0.367, "42183": 0.337, "42191": -0.037, "42199": -0.03, "42205": -0.131, "42206": -0.044, "42207": -0.395, "42407": -0.04, "42419": -0.133, "42421": -0.042, "42423": -0.302, "42501": 0.463, "42503": 0.134, "42510": -0.085, "42511": 0.364, "42527": 0.183, "42567": -0.072, "42572": -0.174, "42575": -0.134, "42582": -0.042, "42589": 0.188, "42590": -0.076, "42591": 0.197, "42695": 0.145, "42701": 0.087, "42703": -0.16, "42710": -0.028, "42717": 0.109, "42718": 0.167, "42719": 0.119, "43015": -0.041, "43023": 0.099, "43043": -0.146, "43045": 0.219, "43047": 1.373, "43051": 0.997, "43054": 3.18, "43055": 3.193, "43059": -0.046, "43061": -0.1, "43063": -0.424, "43083": -0.084, "43086": -0.085, "43111": -0.302, "43115": 0.155, "43119": 0.022, "43159": -0.06, "43267": 1.564, "43269": 0.549, "43271": 0.321, "43275": -0.046, "43278": 0.105, "43279": -0.1, "43303": -0.291, "43307": -0.187, "43310": -0.175, "43311": 0.031, "43315": 0.098, "43317": -0.151, "43319": -0.195, "43342": -0.065, "43343": -0.221, "43366": -0.209, "43367": -0.035, "43371": -0.362, "43374": -0.432, "43375": -0.28, "43395": 0.806, "43397": 0.123, "43399": 0.027, "43429": -0.188, "43431": 0.708, "43443": 0.406, "43445": 0.181, "43447": 0.195, "43523": -0.076, "43535": 0.439, "43558": 0.437, "43563": 0.25, "43566": 0.067, "43567": 2.267, "43595": 0.101, "43599": 0.134, "43627": 0.59, "43631": 0.402, "43783": 0.499, "43815": 0.138, "43822": 0.261, "43823": 0.19, "43879": -0.038, "43883": 0.156, "43886": 0.264, "43887": 0.128, "44083": -0.043, "44087": 0.096, "44179": -0.04, "44215": -0.087, "44325": -0.084, "44339": -0.264, "44341": 0.788, "44343": 0.413, "44451": -0.046, "44455": -0.14, "44467": 0.042, "44471": 0.158, "65543": -0.097, "65550": -0.064, "65551": -0.125, "65557": -0.158, "65559": -0.264, "65565": -0.25, "65566": 0.392, "65567": -0.047, "65571": -0.098, "65575": -0.101, "65579": -0.106, "65583": -0.261, "65587": 0.434, "65589": -0.265, "65591": -0.115, "65607": -0.026, "65614": -0.039, "65615": 0.1, "65629": -0.165, "65630": 0.103, "65631": 0.021, "65639": -0.098, "65646": 0.248, "65647": -0.072, "65687": -0.221, "65694": -0.039, "65695": -0.07, "65715": -0.038, "65717": -0.17, "65719": -0.066, "65743": -0.265, "65751": -0.043, "65757": -0.044, "65758": 0.22, "65759": -0.083, "65795": 0.845, "65799": -0.178, "65831": 0.045, "65835": -0.067, "65843": -0.088, "65845": -0.074, "65847": -0.148, "65871": -0.044, "65903": 0.15, "65943": -0.037, "65957": -0.052, "65959": -0.037, "65973": -0.047, "65975": -0.125, "66125": -0.031, "66127": 0.239, "66141": -0.069, "66142": -0.184, "66143": 0.076, "66159": 0.195, "66253": 0.209, "66255": -0.422, "66263": 0.26, "66271": -0.049, "66414": -0.043, "66415": 0.196, "66711": -0.037, "66718": -0.035, "66719": 0.076, "66739": 0.194, "66741": -0.033, "66743": -0.266, "66782": 0.153, "66783": -0.029, "66967": -0.047, "66983": -0.123, "66995": 0.222, "66997": 0.253, "66999": 0.18, "67142": -0.031, "67149": -0.04, "67151": 0.059, "67167": -0.123, "67231": -0.075, "67277": -0.184, "67279": 0.497, "67286": -0.267, "67293": -0.044, "67295": -0.084, "67607": -0.038, "67847": -0.045, "67875": -0.03, "67879": -0.085, "67887": 0.171, "67891": -0.038, "67893": -0.075, "67895": 0.026, "67987": -0.046, "67991": 0.135, "68005": -0.088, "68023": 0.361, "68463": 0.422, "68759": -0.129, "68787": -0.03, "68791": 0.041, "68901": 0.056, "68903": -0.098, "68919": 0.062, "69015": 0.612, "69029": -0.139, "69031": 0.238, "69045": -0.156, "69047": -0.083, "69635": 0.048, "69639": -0.112, "69646": -0.24, "69647": -0.175, "69653": -0.086, "69655": 0.053, "69661": -0.244, "69662": -0.226, "69663": -0.24, "69667": -0.121, "69671": -0.237, "69675": -0.083, "69679": -0.153, "69683": -0.194, "69685": 0.054, "69687": 0.027, "69702": -0.047, "69703": -0.029, "69710": -0.112, "69711": 0.049, "69725": -0.214, "69727": 0.04, "69731": -0.049, "69735": -0.095, "69742": 0.13, "69743": -0.056, "69783": 0.057, "69789": -0.142, "69790": -0.087, "69791": -0.129, "69811": -0.074, "69813": -0.171, "69837": -0.084, "69839": -0.061, "69847": -0.073, "69854": -0.023, "69855": -0.111, "69891": 0.874, "69895": -0.187, "69923": -0.053, "69927": -0.274, "69931": -0.093, "69934": -0.058, "69935": -0.161, "69939": -0.039, "69941": 0.138, "69943": -0.094, "69967": -0.122, "69999": 0.51, "70055": -0.136, "70067": 0.529, "70069": -0.075, "70071": 0.046, "70159": -0.033, "70187": 0.11, "70191": 0.191, "70221": -0.031, "70223": -0.141, "70237": 0.077, "70238": 0.056, "70239": 0.21, "70255": -0.25, "70349": -0.161, "70351": 0.147, "70359": 0.101, "70365": -0.042, "70366": -0.072, "70367": -0.102, "70510": -0.058, "70511": 0.451, "70839": -0.036, "70863": -0.087, "70871": -0.046, "70879": -0.165, "71063": -0.099, "71079": -0.114, "71093": -0.093, "71095": 0.31, "71245": 0.228, "71247": 0.095, "71262": -0.034, "71263": -0.079, "71327": -0.079, "71373": -0.042, "71375": -0.2, "71382": -0.051, "71389": -0.092, "71390": -0.038, "71391": -0.099, "71727": 0.233, "71971": -0.03, "71975": -0.107, "71983": -0.207, "71989": 0.307, "71991": 0.076, "72011": -0.029, "72047": -0.279, "72101": -0.133, "72103": 0.241, "72117": -0.118, "72119": 0.032, "72559": 0.182, "72883": -0.03, "72885": -0.094, "72995": -0.079, "72997": -0.045, "72999": -0.142, "73015": 0.408, "73127": -0.085, "73143": 0.031, "73735": 0.027, "73743": -0.372, "73751": -0.093, "73757": -0.106, "73758": -0.161, "73759": -0.426, "73763": -0.065, "73767": -0.414, "73774": -0.206, "73775": -0.175, "73779": -0.191, "73781": -0.094, "73783": -0.415, "73799": -0.051, "73807": -0.202, "73822": 0.035, "73823": -0.028, "73827": -0.048, "73838": 0.198, "73839": -0.28, "73871": -0.038, "73886": -0.046, "73911": -0.19, "73933": -0.047, "73935": -0.085, "73950": -0.048, "73951": -0.321, "73987": 0.16, "73999": -0.044, "74023": -0.238, "74027": -0.094, "74030": -0.076, "74031": -0.305, "74035": -0.077, "74037": 0.13, "74039": -0.179, "74095": 0.038, "74149": -0.041, "74151": -0.038, "74167": -0.161, "74271": 0.23, "74283": -0.084, "74310": 0.312, "74318": -0.034, "74319": -0.16, "74333": -0.11, "74335": 0.503, "74351": -0.179, "74438": -0.087, "74445": -0.083, "74447": -0.081, "74463": -0.138, "74543": -0.053, "74607": -0.084, "74975": -0.048, "75171": -0.079, "75175": -0.048, "75191": -0.074, "75359": 0.189, "75471": 0.063, "75486": -0.042, "75487": -0.092, "75815": -0.044, "75822": -0.085, "75823": -0.278, "75831": -0.044, "76071": -0.15, "76079": -0.257, "76087": 0.08, "76142": -0.046, "76143": 0.127, "76197": -0.041, "76213": -0.045, "76215": -0.277, "76654": -0.14, "76983": -0.1, "77111": -0.263, "77223": -0.152, "77235": -0.066, "77239": -0.315, "81927": 0.351, "81935": 0.061, "81951": -0.1, "81959": 0.218, "81967": -0.038, "81971": 0.061, "81975": -0.221, "81999": -0.097, "82014": -0.031, "82015": -0.096, "82031": 0.195, "82071": -0.057, "82079": -0.039, "82143": -0.204, "82183": -0.041, "82215": -0.074, "82223": 0.555, "82231": -0.274, "82287": 0.179, "82311": -0.046, "82355": -0.068, "82359": 0.391, "82463": 0.092, "82511": 0.059, "82526": -0.086, "82527": 0.212, "82543": -0.08, "82655": 0.17, "82799": 0.042, "83167": -0.041, "83535": -0.088, "83607": -0.045, "84263": -0.153, "84271": 0.13, "84279": 0.25, "84335": 0.171, "84391": -0.064, "84407": -0.205, "84847": -0.103, "85175": 0.082, "86019": 0.24, "86023": -0.192, "86030": -0.041, "86039": -0.337, "86045": -0.113, "86046": 0.303, "86047": -0.129, "86051": 0.024, "86055": -0.314, "86063": -0.332, "86067": -0.074, "86069": -0.042, "86071": -0.18, "86095": -0.246, "86109": -0.048, "86111": 0.273, "86127": -0.053, "86173": -0.053, "86174": -0.078, "86175": 0.113, "86199": 0.161, "86223": -0.142, "86237": -0.14, "86239": -0.168, "86275": 0.058, "86279": -0.237, "86311": 0.224, "86319": 0.337, "86327": 0.086, "86383": -0.036, "86405": -0.108, "86439": 0.115, "86455": -0.115, "86535": -0.126, "86571": 0.21, "86575": 0.167, "86621": -0.044, "86622": -0.044, "86623": -0.125, "86639": -0.28, "86733": -0.208, "86735": 0.022, "86743": 0.054, "86750": -0.159, "86751": 0.088, "87198": 0.06, "87223": 0.045, "87247": 0.217, "87263": -0.127, "87447": 0.075, "87461": 0.105, "87463": 0.022, "87479": -0.102, "87645": -0.049, "87646": -0.034, "87647": -0.077, "87711": 0.196, "87757": -0.083, "87759": 0.259, "87774": -0.086, "87775": -0.155, "88111": 0.053, "88359": -0.136, "88367": -0.111, "88371": -0.066, "88373": -0.072, "88395": -0.042, "88431": -0.142, "88455": -0.048, "88487": -0.052, "88499": 0.18, "88503": 0.709, "88943": -0.065, "89239": -0.056, "89269": -0.049, "89379": -0.041, "89399": 0.043, "89509": -0.051, "89511": -0.203, "89527": -0.051, "90119": 0.933, "90126": 0.485, "90127": -0.268, "90135": 0.073, "90141": -0.167, "90142": -0.267, "90143": -0.131, "90151": -0.29, "90155": 0.104, "90159": 0.443, "90165": -0.258, "90167": 0.032, "90183": -0.177, "90191": -0.143, "90205": 0.689, "90206": 0.325, "90207": -0.243, "90215": -0.049, "90219": -0.176, "90222": -0.047, "90223": -0.211, "90263": -0.218, "90271": 0.122, "90291": -0.085, "90293": -0.083, "90295": -0.173, "90317": -0.089, "90318": -0.031, "90333": -0.039, "90335": -0.294, "90371": 0.897, "90375": -0.112, "90383": -0.054, "90407": -0.29, "90414": -0.071, "90415": -0.201, "90419": 0.357, "90421": 0.377, "90423": -0.143, "90479": -0.261, "90515": -0.038, "90535": -0.038, "90547": -0.216, "90549": -0.248, "90551": -0.127, "90655": -0.093, "90667": -0.072, "90671": 0.433, "90694": 0.093, "90703": -0.174, "90717": -0.139, "90718": 0.059, "90719": 0.055, "90727": -0.046, "90731": -0.086, "90734": 0.372, "90735": -0.305, "90822": -0.046, "90829": -0.088, "90831": -0.229, "90846": -0.04, "90847": -0.029, "90927": -0.047, "90991": -0.149, "91317": -0.055, "91359": -0.166, "91555": -0.041, "91573": 0.043, "91575": -0.099, "91741": 0.039, "91742": 0.085, "91743": 0.143, "91869": 0.122, "91870": -0.04, "91871": -0.167, "92199": -0.07, "92206": 0.039, "92207": -0.065, "92215": -0.083, "92311": -0.104, "92455": -0.082, "92459": 0.185, "92463": -0.363, "92469": -0.072, "92471": 0.459, "92527": 0.092, "92547": -0.044, "92581": -0.126, "92597": -0.09, "92599": -0.266, "92783": 0.111, "92971": 0.119, "93039": 0.149, "93475": -0.115, "93479": -0.08, "93493": 0.097, "93495": 0.474, "93607": -0.072, "93619": -0.269, "93621": -0.088, "93623": -0.284, "98607": -0.035, "99039": 0.469, "102403": 0.332, "102407": 0.526, "102414": -0.032, "102429": -0.039, "102431": -0.076, "102493": -0.113, "102559": -0.1, "102623": -0.047, "102711": -0.039, "102839": 0.052, "103006": -0.134, "103007": -0.089, "103023": -0.084, "103135": 0.035, "103607": -0.096, "104031": -0.056, "104157": -0.039, "104159": -0.258, "104451": -0.054, "104743": -0.106, "104755": -0.034, "104759": -0.173, "104887": 0.079, "105653": -0.091, "106503": -0.053, "106511": -0.084, "106519": -0.039, "106526": 0.101, "106531": -0.12, "106535": 0.092, "106539": -0.038, "106542": 0.111, "106543": 0.067, "106547": -0.204, "106549": -0.167, "106551": -0.32, "106567": -0.143, "106575": -0.088, "106583": -0.044, "106589": -0.042, "106591": 0.736, "106598": -0.046, "106599": -0.048, "106603": -0.044, "106606": -0.087, "106607": -0.3, "106647": -0.101, "106675": -0.049, "106677": -0.129, "106702": -0.03, "106717": -0.087, "106718": -0.297, "106719": -0.217, "106755": 0.834, "106759": 1.552, "106766": 0.116, "106767": -0.048, "106787": -0.087, "106791": -0.195, "106795": -0.143, "106798": -0.105, "106799": -0.162, "106803": -0.219, "106805": -0.113, "106807": -0.305, "106827": -0.042, "106859": -0.051, "106862": 0.246, "106863": 0.212, "106885": -0.124, "106931": -0.43, "106933": -0.038, "106935": -0.422, "107039": -0.111, "107051": 0.132, "107055": 2.45, "107087": -0.096, "107102": -0.05, "107103": -0.24, "107107": -0.145, "107119": -0.264, "107213": -0.175, "107229": -0.162, "107230": -0.12, "107231": 0.241, "107311": -0.077, "107371": -0.203, "107375": -0.159, "107669": -0.075, "107703": -0.036, "107741": 0.342, "107743": -0.306, "107957": -0.081, "107959": -0.231, "108127": 0.059, "108239": -0.049, "108253": 0.021, "108254": -0.219, "108255": -0.229, "108587": 0.292, "108590": 0.111, "108591": 2.197, "108599": -0.124, "108654": -0.089, "108807": -0.044, "108815": -0.087, "108839": 0.077, "108843": -0.091, "108847": -0.196, "108851": -0.033, "108853": -0.033, "108855": -0.209, "108907": -0.15, "108910": -0.045, "108911": -0.416, "108947": 0.251, "108965": -0.072, "108979": -0.213, "108981": 0.036, "108983": -0.178, "109350": -0.174, "109419": -0.107, "109422": -0.246, "109717": -0.245, "109861": 0.101, "109863": 0.047, "109879": 0.358, "109987": -0.073, "109989": -0.052, "109991": -0.053, "110003": -0.306, "110005": -0.166, "110007": -0.264 };
})(typeof window === "undefined" ? globalThis : window);

// versus.mjs
var import_ai_spin_planner = __toESM(require_ai_spin_planner(), 1);
var import_ai_tree_planner = __toESM(require_ai_tree_planner(), 1);

// repo/bench/browser/src/shim-vm.js
var HIDE = ["process", "require", "module", "exports", "window", "self", "document", "navigator", "location", "localStorage", "sessionStorage", "fetch", "importScripts", "postMessage", "Worker", "onmessage", "caches", "indexedDB", "__VOLFILES"];
function createContext(ctx) {
  if (!Object.prototype.hasOwnProperty.call(ctx, "Math")) ctx.Math = Object.create(Math);
  if (!Object.prototype.hasOwnProperty.call(ctx, "Date")) ctx.Date = class extends Date {
  };
  if (ctx.performance && !Object.prototype.hasOwnProperty.call(ctx, "URL")) {
    const real = ctx.performance, t0 = real.now();
    ctx.performance = { now: () => t0 + (real.now() - t0) / 20, timeOrigin: real.timeOrigin };
  }
  for (const k of Object.keys(ctx)) {
    const v = ctx[k];
    if (typeof v === "function" && v === globalThis[k] && !/^[A-Z]/.test(k)) ctx[k] = v.bind(globalThis);
  }
  for (const k of HIDE) if (!Object.prototype.hasOwnProperty.call(ctx, k)) ctx[k] = void 0;
  return ctx;
}
function runInContext(code, ctx) {
  return new Function("__vmctx", "with (__vmctx) {\n" + code + "\n}")(ctx);
}
var shim_vm_default = { createContext, runInContext };

// versus.mjs
if (process.env.TREEDBG2) globalThis.__treeDebug = 1;
var [tplPath, sideA = "butter", sideB = "butter", nGames = "4", seed0 = "1"] = process.argv.slice(2);
var tplFile = JSON.parse(shim_fs_default.readFileSync(tplPath, "utf8"));
var round0 = tplFile.replay.rounds ? tplFile.replay.rounds[0][0].replay : tplFile.replay;
var FPP = Math.round(60 / Number(process.env.PPS || 4));
var MAXF = Number(process.env.MAXF || 10800);
async function mkButter(name, opt = {}) {
  let defs = {};
  const ctx = { LocalExternalAI: { register: (d) => defs[d.id] = d }, WebAssembly, performance, console, atob, TextDecoder, TextEncoder, setTimeout, clearTimeout };
  ctx.globalThis = ctx;
  ctx.__BUTTER_OVR = opt.ovr || JSON.parse(process.env["TREE_" + name] || "{}");
  ctx.__ITERS = Number(process.env.ITERS || 400);
  shim_vm_default.createContext(ctx);
  shim_vm_default.runInContext(`(()=>{let a=${Number(seed0) >>> 0}||1;Math.random=()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};const n=${Number(seed0)};Date.now=()=>n})()`, ctx);
  shim_vm_default.runInContext(shim_fs_default.readFileSync(opt.js || process.env["BUTTER_JS_" + name] || process.env.BUTTER_JS, "utf8"), ctx);
  const bot = await defs[opt.js ? Object.keys(defs)[0] : process.env.BUTTER_ID || "va-tree-v3"].create({}, {});
  bot.decideSync = (board, current, hold, queue, b2b, combo, incoming, extra) => {
    const j = bot.begin({ board, current, hold, queue, b2b, combo, incoming, butter: "normal", ...extra || {} });
    while (!j.step(50)) ;
    return j.result();
  };
  return bot;
}
var BUT = { A: sideA === "butter" ? await mkButter("A") : null, B: sideB === "butter" ? await mkButter("B") : null };
var shapes = {};
for (const t of ["t", "s", "z", "l", "j", "i", "o"]) shapes[t] = tetrominoes[t].matrix.data.map((r) => r.map(([x, y]) => [x, y]));
var W = 10;
{
  const ks = kicks[round0.options.kickset || "SRS+"] || kicks["SRS+"], c = [[0, 0, 0, 3], [2, 0, 0, 1], [2, 2, 1, 2], [0, 2, 2, 3]];
  import_ai_spin_planner.default.setTables({ shapes, kicks: ks.kicks, ikicks: ks.i_kicks || ks.kicks, corner: [c, c, c, c] });
}
var T_STYLE = { wastedT: 30, tFull: [0, 10, 45, 90], tsdReady: 40, tstReady: 90, mini: [0, 0, 2, 4], tPotK: 6, atkOther: 0.3 };
var VA_BASE = { zeroSpin: -20, ...T_STYLE, cashout: 50 };
function makePlayer(name, side, seed, params) {
  let oppRef = null;
  const opp = () => oppRef;
  const options = { ...round0.options, seed };
  const o = resolveOptions({ options, events: (round0.events || []).filter((e2) => e2.type === "end") });
  o.seed = seed;
  const e = createEngine(o, new Date(tplFile.ts));
  if (process.env.REPLAY) try {
    e.__start = { falling: String(e.falling.symbol).toLowerCase(), queue: Array.from(e.queue).map((m) => String(m).toLowerCase()) };
  } catch {
  }
  e.__tk = { c: 0, t: 0 };
  try {
    e.events.on("garbage.cancel", (x) => e.__tk.c += x.amount || 0);
    e.events.on("garbage.tank", (x) => e.__tk.t += x.amount || 0);
  } catch {
  }
  const ks = kicks[o.kickset || "SRS+"] || kicks["SRS+"];
  const allow180 = o.allow180 !== false;
  const H = () => e.board.state.length;
  const rowsOf = () => {
    const h = H(), rows = new Array(h);
    for (let y = 0; y < h; y++) {
      let m = 0;
      const row = e.board.state[h - 1 - y];
      for (let x = 0; x < W; x++) if (row[x]) m |= 1 << x;
      rows[y] = m;
    }
    return rows;
  };
  const boardOf = () => {
    const h = H(), b = [];
    for (let y = 0; y < h; y++) b.push(e.board.state[h - 1 - y].map((c) => c ? "x" : null));
    return b;
  };
  const cellsAt = (t, x, y, r) => shapes[t][r].map(([cx, cy]) => [x + cx, y + cy]);
  const key = (c) => c.map(([x, y]) => x + "," + y).sort().join(";");
  const legal2 = (rows, t, x, y, r) => {
    for (const [cx, cy] of cellsAt(t, x, y, r)) {
      if (cx < 0 || cx >= W || cy >= rows.length) return false;
      if (cy >= 0 && rows[cy] >> cx & 1) return false;
    }
    return true;
  };
  const rot = (rows, t, x, y, r, d) => {
    if (t === "o") return null;
    const nr = r + d + 4 & 3;
    if (legal2(rows, t, x, y, nr)) return [x, y, nr];
    for (const [kx, ky] of (t === "i" ? ks.i_kicks || ks.kicks : ks.kicks)[String(r) + String(nr)] || []) if (legal2(rows, t, x + kx, y + ky, nr)) return [x + kx, y + ky, nr];
    return null;
  };
  function path(rows, t, sx, sy, sr, target) {
    const want = key(target), start = [sx, sy, sr], seen = /* @__PURE__ */ new Map([[start.join(), null]]), q = [start];
    const acts = ["moveLeft", "moveRight", "rotateCW", "rotateCCW", "rotate180", "softDrop"];
    for (let i = 0; i < q.length && i < 2e4; i++) {
      const [x, y, r] = q[i];
      let gy = y;
      while (legal2(rows, t, x, gy + 1, r)) gy++;
      if (key(cellsAt(t, x, gy, r)) === want) {
        const keys = [];
        let k = q[i].join();
        while (seen.get(k)) {
          const [p, a] = seen.get(k);
          keys.unshift(a);
          k = p;
        }
        return keys;
      }
      for (const a of acts) {
        let n = null;
        if (a === "moveLeft") n = legal2(rows, t, x - 1, y, r) ? [x - 1, y, r] : null;
        else if (a === "moveRight") n = legal2(rows, t, x + 1, y, r) ? [x + 1, y, r] : null;
        else if (a === "softDrop") n = gy !== y ? [x, gy, r] : null;
        else if (a === "rotate180" && !allow180) n = null;
        else n = rot(rows, t, x, y, r, a === "rotateCW" ? 1 : a === "rotateCCW" ? -1 : 2);
        if (!n) continue;
        const k = n.join();
        if (seen.has(k)) continue;
        seen.set(k, [q[i].join(), a]);
        q.push(n);
      }
    }
    return null;
  }
  const incoming = () => e.garbageQueue?.queue?.reduce?.((n, g) => n + (g.amount || 0), 0) ?? 0;
  const P = { ...VA_BASE, ...params, charging: !!o.b2bcharging, chargeAt: o.b2bcharge_at ?? 4, chargeBase: o.b2bcharge_base ?? 3, combo: true, allow180 };
  const st = { name, side, attack: 0, sent: 0, pieces: 0, cat: {}, tPieces: 0, tGood: 0, plainN: 0, topB2B: 0, miss: 0, think: 0 };
  function think() {
    {
      const bs = e.board.state;
      let h0 = 0;
      for (let y = bs.length - 1; y >= 0; y--) if (bs[y].some(Boolean)) {
        h0 = y + 1;
        break;
      }
      st.preH = h0;
      st.prePend = incoming();
    }
    const f = e.falling, t = String(f.symbol).toLowerCase(), hold = e.held ? String(e.held).toLowerCase() : null;
    const t0 = performance.now();
    let out = null;
    if (side === "butter") {
      const inc = (e.garbageQueue?.queue || []).map((g) => g.amount).filter((a) => a > 0);
      const cb = [];
      for (let y = 0; y < 40; y++) cb.push(Array.from({ length: 10 }, (_, x) => e.board.state[y]?.[x] ? "G" : null));
      const extra = side === "butter" && !process.env.NO_GAME_INPUT ? (() => {
        const oe = opp().e, ob = oe.board.state;
        let oh = 0;
        for (let y = ob.length - 1; y >= 0; y--) if (ob[y]?.some(Boolean)) {
          oh = y + 1;
          break;
        }
        const oinc = (oe.garbageQueue?.queue || []).reduce((n, g) => n + (g.amount > 0 ? g.amount : 0), 0);
        return {
          rules: { charging: !!o.b2bcharging, chargeAt: Number(o.b2bcharge_at ?? 4), chargeBase: Number(o.b2bcharge_base ?? 3), pcAttack: o.allclears === false ? 0 : Number(o.allclear_garbage ?? 5), pcB2B: o.allclears === false ? 0 : Number(o.allclear_b2b ?? 1) },
          opponent: { height: Math.min(40, oh), incoming: Math.round(oinc), b2b: Math.max(0, (oe.stats.b2b ?? -1) + 1), combo: Math.max(0, (oe.stats.combo ?? -1) + 1) },
          visibleHeight: 20,
          gravity: 0
        };
      })() : void 0;
      const cp = BUT[name].decideSync(cb, t, hold, e.queue.slice(0, Number(process.env.CC1Q || 13)).map((q) => String(q).toLowerCase()), Math.max(0, (e.stats.b2b ?? -1) + 1), Math.max(0, (e.stats.combo ?? -1) + 1), inc, extra);
      if (!cp) st.noMove = (st.noMove || 0) + 1;
      if (cp) {
        const h = H();
        out = { hold: cp.usedHold, cells: cp.cells.map(([x, yb]) => [x, h - 1 - yb]) };
        if (process.env.DUMP) shim_fs_default.appendFileSync(process.env.DUMP, JSON.stringify({ rows: rowsOf(), cur: t, hold, queue: e.queue.slice(0, 5).map((q) => String(q).toLowerCase()), b2b: Math.max(0, (e.stats.b2b ?? -1) + 1), combo: Math.max(0, (e.stats.combo ?? -1) + 1), incoming: incoming(), held: !!cp.usedHold, cells: out.cells }) + "\n");
      }
    } else if (side === "tree") {
      const b = boardOf(), inc = incoming(), tp = { ...JSON.parse(process.env.TREE || "{}"), ...JSON.parse(process.env["TREE_" + name] || "{}"), ...params };
      const gRows = e.board.state.filter((row) => row.some((c) => c && c.mino === "gb")).length;
      const plan = import_ai_tree_planner.default.plan(
        null,
        { board: b, falling: t, hold, queue: e.queue.slice(0, Number(process.env.TQ || 5)).map((q) => String(q).toLowerCase()), holdAllowed: true, b2b: Math.max(0, (e.stats.b2b ?? -1) + 1), combo: Math.max(0, (e.stats.combo ?? -1) + 1) },
        { allow180, incoming: inc, gRows, pcAttack: o.allclear_garbage ?? 5, pcB2B: o.allclear_b2b ?? 1, charging: !!o.b2bcharging, chargeAt: o.b2bcharge_at ?? 4, chargeBase: o.b2bcharge_base ?? 3, seed: seed * 1e3 + st.pieces, ...tp }
      );
      if (process.env.OPENDUMP && name === "A" && (st.pieces === 7 || st.pieces === 14)) shim_fs_default.appendFileSync(process.env.OPENDUMP, JSON.stringify({ n: st.pieces, rows: rowsOf() }) + "\n");
      if (plan) out = { hold: !!plan.hold, cells: cellsAt(plan.type, plan.x, plan.y, plan.r) };
      if (plan && process.env.TREEDBG) {
        st.dbg ??= { n: 0, nodes: 0, iters: 0, depth: 0 };
        st.dbg.n++;
        st.dbg.nodes += plan.nodes;
        st.dbg.iters += plan.iters;
        st.dbg.depth += plan.depth;
        if (st.dbg.n % 50 === 0) console.error(JSON.stringify({ nodes: st.dbg.nodes / st.dbg.n | 0, iters: st.dbg.iters / st.dbg.n | 0, depth: +(st.dbg.depth / st.dbg.n).toFixed(1) }));
      }
    } else {
      const b = boardOf();
      let peak = 0;
      for (let y = 0; y < b.length; y++) if (b[y].some(Boolean)) {
        peak = b.length - y;
        break;
      }
      const inc = incoming(), margin = 20 - (peak + inc);
      if (process.env.INCDBG && name === "A") console.error("inc", inc, peak);
      let hc = {};
      if (process.env.HANDICAP && name === "A") {
        const h = st.h ??= { s: 0.6 };
        const me = st.attack, them = opp().st.attack, target = them * Number(process.env.HANDICAP) + 2;
        h.s = Math.max(0, Math.min(1, h.s + (me > target + 2 ? -0.05 : me < target ? 0.06 : 0)));
        hc = { width: Math.max(4, Math.round(4 + 20 * h.s)), maxDepth: 1 + Math.round(6 * h.s) };
      }
      if (process.env.THREAT && name === "A") {
        const o2 = opp(), b2 = Math.max(0, o2.e.stats.b2b || 0), surge = b2 > 4 ? b2 - 4 + 3 : 0, ob = o2.e.board.state;
        let oh = 0;
        for (let y = ob.length - 1; y >= 0; y--) if (ob[y].some(Boolean)) {
          oh = y + 1;
          break;
        }
        hc.threat = Math.min(16, surge + (b2 >= 1 ? 4 : 2) + (oh < 8 && b2 >= 4 ? 2 : 0));
      }
      if ((process.env.THREAT === "2" || process.env.THREAT === "3") && name === "A") {
        const o2 = opp(), os = o2.sideState(0), of = o2.e.falling;
        const pr = import_ai_spin_planner.default.predictAttack(null, { board: os.board, falling: String(of.symbol).toLowerCase(), hold: o2.e.held ? String(o2.e.held).toLowerCase() : null, queue: o2.e.queue.slice(0, 5).map((q) => String(q).toLowerCase()), holdAllowed: true, b2b: os.b2b, combo: os.combo, incoming: os.incoming }, P, Number(process.env.PRED_N || 3));
        const pt = pr ? Math.min(16, Math.round(pr.soon)) : 0;
        hc.threat = process.env.THREAT === "2" ? pt : Math.max(hc.threat || 0, pt);
        if (process.env.PREDDBG) {
          st.pred2 = st.pred2 || [];
          st.pred2.push(pt);
        }
      }
      if (process.env.HOLES && name === "A" && inc > 0) {
        const gq = e.garbageQueue, m = gq.options.messiness, fr = e.frame ?? 0;
        hc.garbageHoles = import_ai_spin_planner.default.predictHoles({
          seed: gq.rng.seed,
          lastColumn: gq.lastColumn,
          changed: gq.hasChangedColumn,
          inner: m.within,
          change: m.change,
          timeout: !!(m.timeout && fr >= gq.lastTankTime + m.timeout),
          nosame: m.nosame,
          center: m.center,
          width: gq.options.boardWidth - (gq.options.garbage.holeSize - 1),
          items: gq.queue.slice().sort((a, b2) => a.frame - b2.frame).map((g) => ({ amt: g.amount }))
        });
        if (process.env.HOLEDBG) st.pred = { holes: hc.garbageHoles.slice(), n: inc };
      }
      hc.gRows = e.board.state.filter((row) => row.some((c) => c && c.mino === "gb")).length + inc;
      const plan = import_ai_spin_planner.default.plan(
        null,
        { board: b, falling: t, hold, queue: e.queue.slice(0, 5).map((q) => String(q).toLowerCase()), holdAllowed: true, b2b: Math.max(0, (e.stats.b2b ?? -1) + 1), combo: Math.max(0, (e.stats.combo ?? -1) + 1) },
        { ...P, ...hc, incoming: inc, cancelW: P.takeMax || !inc ? 0 : margin < 4 ? 4 + 0.5 * peak : margin < 8 ? 1.5 : 0 }
      );
      if (plan) out = { hold: !!plan.hold, cells: cellsAt(plan.type, plan.x, plan.y, plan.r) };
    }
    st.think += performance.now() - t0;
    return out;
  }
  const sideState = (frame) => {
    const h = H(), b = [];
    for (let y = 0; y < h; y++) b.push(e.board.state[h - 1 - y].map((c) => c ? "x" : null));
    return { board: b, incoming: incoming(), b2b: Math.max(0, e.stats.b2b || 0), combo: Math.max(0, e.stats.combo || 0), apm: st.attack / Math.max(600, frame) * 3600 };
  };
  return { e, st, seed, think, path, rowsOf, H, ks, sideState, setOpp: (o2) => oppRef = o2 };
}
function playGame(seed, specA, specB) {
  const A = makePlayer("A", specA.side, seed, specA.params), B = makePlayer("B", specB.side, seed, specB.params);
  const players = [A, B];
  A.opp = B;
  B.opp = A;
  A.setOpp(B);
  B.setOpp(A);
  for (const p of players) {
    p.pending = [];
    p.queue = [];
    p.nextAt = 60;
    p.inbox = [];
    p.iid = 0;
    p.dead = false;
    p.stage = 0;
  }
  let frame = 1, winner = null;
  const snaps = [];
  const tick = (p, evs) => {
    const fe = evs.map((x) => ({ ...x, frame }));
    p.e.tick(fe);
    if (REPLAY) p.rev.push(...fe);
  };
  if (REPLAY) for (const p of players) p.rev = [];
  for (; frame < MAXF && !winner; frame++) {
    if (process.env.GARB_EVERY && frame % Number(process.env.GARB_EVERY) === 0) A.inbox.push({ at: frame + 1, amt: Number(process.env.GARB_AMT || 4) });
    for (const p of players) {
      const evs = [];
      for (const g of p.inbox.filter((g2) => g2.at <= frame)) {
        const iid = ++p.iid;
        evs.push({ type: "ige", data: { id: "vs-" + iid, type: "interaction", data: { type: "garbage", gameid: 2, iid, ackiid: iid, amt: g.amt, x: 4.5, y: 30, size: 1 } } });
        evs.push({ type: "ige", data: { type: "interaction_confirm", data: { type: "garbage", iid, gameid: 2 } } });
      }
      p.inbox = p.inbox.filter((g) => g.at > frame);
      let locking = false;
      if (!p.queue.length && frame >= p.nextAt) {
        p.nextAt = frame + FPP;
        const plan = p.think();
        p.st.pieces++;
        if (!plan) p.queue.push(["hardDrop"]);
        else {
          if (plan.hold) p.queue.push(["hold"]);
          p.queue.push(["route", plan]);
        }
      }
      if (p.queue.length) {
        const [k, plan] = p.queue.shift();
        if (k === "route") {
          const g = p.e.falling, gt = String(g.symbol).toLowerCase(), rows = p.rowsOf(), h = rows.length;
          const keys = p.path(rows, gt, g.location[0], h - 1 - Math.floor(g.location[1]), g.rotation, plan.cells);
          if (!keys) p.st.miss++;
          const q = [];
          for (const kk of keys || []) {
            if (kk === "softDrop") {
              q.push(["sdDown"]);
              q.push(["sdUp"]);
            } else q.push([kk]);
          }
          q.push(["hardDrop"]);
          p.queue.unshift(...q);
          const [k2] = p.queue.shift();
          evs.push(...evOf(k2));
          locking = k2 === "hardDrop";
        } else {
          evs.push(...evOf(k));
          locking = k === "hardDrop";
        }
      }
      let lock = null;
      const on = (r) => {
        lock = r;
      };
      if (locking) p.e.events.on("falling.lock", on);
      tick(p, evs);
      if (locking) p.e.events.off?.("falling.lock", on);
      if (lock) record(p, lock, frame);
      if (lock?.topout || p.e.toppedOut) {
        p.dead = true;
        if (process.env.DBG) console.log(p.st.name, frame, lock?.topout, p.e.toppedOut, JSON.stringify(p.e.board.state.slice(0, 24).map((r) => r.map((c) => c ? "#" : ".").join("")).reverse()));
      }
    }
    if (A.dead || B.dead) winner = A.dead && B.dead ? "draw" : A.dead ? "B" : "A";
  }
  if (REPLAY) console.log("#TTRM " + JSON.stringify(toTtrm(seed, A, B, winner, frame)));
  if (process.env.SNAP && (winner === "A" || winner === "B")) shim_fs_default.appendFileSync(process.env.SNAP, JSON.stringify({ win: winner === "A" ? 1 : 0, end: frame, snaps }) + "\n");
  return { seed, winner: winner || "time", frames: frame, A: summary(A, frame), B: summary(B, frame) };
}
var REPLAY = false;
var BOTNAME = { butter: "BUTTER" };
var zeroed = (o) => {
  const r = {};
  for (const [k, v] of Object.entries(o || {})) r[k] = typeof v === "number" ? 0 : v && typeof v === "object" && !Array.isArray(v) ? zeroed(v) : v;
  return r;
};
function engStats(p) {
  const s = p.e.stats || {}, o = {};
  for (const k of Object.keys(s)) {
    const v = s[k];
    if (v === null || typeof v !== "object" || Array.isArray(v) || Object.getPrototypeOf(v) === Object.prototype) o[k] = v;
  }
  try {
    return JSON.parse(JSON.stringify(o));
  } catch {
    return {};
  }
}
function toTtrm(seed, A, B, winner, frames) {
  const tr = tplFile.replay.rounds[0], tu = tplFile.users || [], ps = [A, B];
  const names = ps.map((p, i) => (BOTNAME[p.st.side] || String(p.st.side).toUpperCase()) + (ps[0].st.side === ps[1].st.side ? "-" + "AB"[i] : ""));
  const ids = ps.map((p, i) => "bot" + "ab"[i] + String(seed).padStart(21, "0").slice(-21));
  const gid = tr.map((x) => x.replay.options.gameid);
  const round = ps.map((p, i) => {
    const t = { ...tr[i], replay: { ...tr[0].replay } }, o = { ...tr[0].replay.options, gameid: gid[i] }, won = winner === "AB"[i];
    const head = t.replay.events.filter((e) => e.frame === 0 && (e.type === "start" || e.type === "full" || e.type === "ige" && (e.data.type === "target" || e.data.type === "allow_targeting")));
    const head1 = head.map((h) => {
      if (h.type === "ige" && h.data.type === "target") return { ...h, data: { ...h.data, data: { ...h.data.data, targets: [gid[1 - i]] } } };
      if (h.type !== "full" || !p.e.__start) return h;
      const g = h.data.game, n = (g.bag || []).length || 7;
      return { ...h, data: { ...h.data, game: { ...g, bag: [p.e.__start.falling, ...p.e.__start.queue].slice(0, n) } } };
    });
    let nid = head1.filter((e) => e.type === "ige").length;
    const ack = (f) => (p.sends || []).reduce((a, [sf, n]) => a + (sf <= f ? n : 0), 0);
    const sentIg = {};
    for (const e of p.rev) if (e.type === "ige" && e.data.type === "interaction") sentIg[e.data.data.iid] = { ...e.data.data, frame: e.frame, ackiid: ack(e.frame) };
    const evs = p.rev.map((e) => {
      if (e.type !== "ige") return e;
      const g = sentIg[e.data.data.iid] || e.data.data;
      return { frame: e.frame, type: "ige", data: {
        id: nid++,
        frame: g.frame,
        type: e.data.type,
        data: { type: "garbage", amt: g.amt, gameid: gid[1 - i], frame: g.frame, cid: g.iid, iid: g.iid, ackiid: g.ackiid, x: g.x, y: g.y, size: g.size }
      } };
    });
    const end = t.replay.events.find((e) => e.type === "end");
    const opts = { ...o, seed, username: names[i] }, eopts = { ...end && end.data.options || o, seed, username: names[i], gameid: gid[i] };
    return {
      ...t,
      id: ids[i],
      username: names[i],
      alive: won,
      lifetime: Math.round(frames / 60 * 1e3),
      replay: { ...t.replay, frames, options: opts, results: { ...t.replay.results, stats: { ...zeroed((t.replay.results || {}).stats), ...engStats(p), piecesplaced: p.st.locks || 0, lines: p.st.linesN || 0 } }, events: [...head1, ...evs, { frame: frames, type: "end", data: { ...end ? end.data : {}, successful: false, gameoverreason: won ? "winner" : "topout", options: eopts } }] }
    };
  });
  const lb = (tplFile.replay.leaderboard || []).map((x, i) => ({ ...x, id: ids[i], username: names[i], wins: winner === "AB"[i] ? 1 : 0, active: true }));
  let out = JSON.stringify({
    ...tplFile,
    id: "bot" + seed,
    ts: (/* @__PURE__ */ new Date()).toISOString(),
    users: ps.map((p, i) => ({ ...tu[i] || {}, id: ids[i], username: names[i], avatar_revision: null, banner_revision: null, country: null })),
    replay: { leaderboard: lb, rounds: [round] }
  });
  tu.forEach((u, i) => {
    out = out.split(u.id).join(ids[i]).split(u.username).join(names[i]);
  });
  return JSON.parse(out);
}
function evOf(k) {
  if (k === "sdDown") return [{ type: "keydown", data: { key: "softDrop", subframe: 0 } }];
  if (k === "sdUp") return [{ type: "keyup", data: { key: "softDrop", subframe: 0 } }];
  return [{ type: "keydown", data: { key: k, subframe: 0 } }, { type: "keyup", data: { key: k, subframe: 0.5 } }];
}
function record(p, lock, frame) {
  const st = p.st, sp = lock.spin || "none", lines = lock.lines || 0;
  const a = (lock.rawGarbage || []).reduce((x, y) => x + y, 0);
  st.attack += a;
  const sent = (lock.garbage || []).reduce((x, y) => x + y, 0);
  st.sent += sent;
  if (sent > 0 && !process.env.NOGARB) p.opp.inbox.push({ at: frame + 1, amt: sent });
  if (REPLAY) (p.sends ||= []).push([frame, (lock.garbage || []).filter((x) => x > 0).length]);
  const mino = String(lock.mino).toLowerCase();
  if (process.env.HOLEDBG && st.pred && !lines) {
    const bs = p.e.board.state, rows = [];
    for (let y = 0; y < 8; y++) {
      const r = bs[y];
      if (!r) break;
      const h = r.map((c, x) => c ? -1 : x).filter((x) => x >= 0);
      rows.push(h.length === 1 ? h[0] : "-");
    }
    console.error("PRED", JSON.stringify(st.pred.holes.slice(0, 8)), "BOTTOM(up)", JSON.stringify(rows));
  }
  st.pred = null;
  const cat = lines === 0 ? null : sp !== "none" ? mino === "t" ? sp === "mini" ? "tmini" : "tfull" : "other" : lines === 4 ? "quad" : "plain";
  if (cat) st.cat[cat] = (st.cat[cat] || 0) + a;
  if (cat === "plain") st.plainN++;
  if (mino === "t") {
    st.tPieces++;
    if (sp === "normal" && lines >= 2) st.tGood++;
  }
  st.topB2B = Math.max(st.topB2B, p.e.stats.b2b || 0);
  {
    const now = p.e.stats.b2b || 0, was = st.lastB2B || 0;
    if (lines > 0 && was >= 1 && now <= 0) {
      const bs = p.e.board.state;
      let h = 0;
      for (let y = bs.length - 1; y >= 0; y--) if (bs[y].some(Boolean)) {
        h = y + 1;
        break;
      }
      (st.breaks ||= []).push({ lvl: was, cat, lines, h, hPre: st.preH ?? null, pend: st.prePend ?? null, inc: (p.inbox || []).reduce((x, y) => x + (y.amt || 0), 0) });
    }
    st.lastB2B = now;
  }
  if (process.env.LOCKLOG) {
    const r = p.rowsOf(), rows = new Array(Math.max(0, 40 - r.length)).fill(0).concat(r.slice(-40));
    const g = p.e.board.state.filter((row) => row.some((c) => c && c.mino === "gb")).length;
    shim_fs_default.appendFileSync(process.env.LOCKLOG, JSON.stringify({ rows, g, mino, spin: sp, lines, b2b: p.e.stats.b2b ?? -1, atk: a, frame, file: "s" + p.seed, round: 0, who: st.name }) + "\n");
  }
  {
    const bs = p.e.board.state;
    let h = 0;
    for (let y = bs.length - 1; y >= 0; y--) if (bs[y].some(Boolean)) {
      h = y + 1;
      break;
    }
    st.peakSum = (st.peakSum || 0) + h;
    st.locks = (st.locks || 0) + 1;
    st.linesN = (st.linesN || 0) + lines;
  }
}
function summary(p, frames) {
  const st = p.st;
  return { side: st.side, tank: p.e.__tk, pieces: st.pieces, app: +(st.attack / Math.max(1, st.pieces)).toFixed(3), apm: +(st.attack / frames * 3600).toFixed(1), tShare: +((st.cat.tfull || 0) / Math.max(1, st.attack)).toFixed(3), tGood: st.tGood + "/" + st.tPieces, plainN: st.plainN, topB2B: st.topB2B, breaks: st.breaks || [], miss: st.miss, noMove: st.noMove || 0, avgPeak: +((st.peakSum || 0) / Math.max(1, st.locks || 0)).toFixed(1), msPerPiece: +(st.think / Math.max(1, st.pieces)).toFixed(1), cat: st.cat };
}
function runMatch(specA, specB, games, s0) {
  const out = [];
  for (let i = 0; i < games; i++) out.push(playGame(s0 + i, specA, specB));
  return out;
}
if (process.argv[1] && !process.env.VS_LIB) {
  const pa = JSON.parse(process.env.PARAMS || "{}"), pb = JSON.parse(process.env.PARAMS_B || "{}");
  const res = runMatch({ side: sideA, params: pa }, { side: sideB, params: pb }, Number(nGames), Number(seed0));
  for (const r of res) console.log(JSON.stringify(r));
  const w = { A: 0, B: 0, draw: 0, time: 0 };
  for (const r of res) w[r.winner]++;
  const avg = (s, k) => +(res.reduce((a, r) => a + r[s][k], 0) / res.length).toFixed(3);
  console.log(JSON.stringify({ SUMMARY: true, wins: w, A: { app: avg("A", "app"), tShare: avg("A", "tShare"), apm: avg("A", "apm") }, B: { app: avg("B", "app"), tShare: avg("B", "tShare"), apm: avg("B", "apm") } }));
}
export {
  VA_BASE,
  runMatch
};

/* triangle.js (@haelp/teto) - MIT License
Copyright (c) 2025 halp

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

*/
