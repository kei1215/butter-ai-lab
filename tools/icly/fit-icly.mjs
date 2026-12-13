// ICLY Butter (2026-12-13, user: ICLYの特徴をメインにしたbutterも作ってほしい): fit Butter's evaluation weights toward
// ICLY's own placements (softmax ranking over every placement of the piece, like tools/butter/learn-core.mjs in
// tetrio-hub-src), starting from Butter vβ's weights with an L2 pull back to them.
// Usage: node fit-icly.mjs <placements.jsonl (xr.mjs output)> <player> <out.json> [lambda=2] [epochs=150]
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire("/home/user/butter-ai-lab/tools/butter/x.js");
const SP = require("../patch/ai-src/engine/ai-spin-planner.js"), TP = require("../patch/ai-src/engine/ai-tree-planner.js");
const SH = require("./shapes.json"), KS = require("./kicks-srsplus.json"), VB = require("./vbeta-weights.json");
const [inp, player, out, lam = "2", eps = "150"] = process.argv.slice(2);
const shapes = {}; for (const t of Object.keys(SH)) shapes[t] = SH[t].map((r) => r.map(([x, y]) => [x, y]));
const c = [[0, 0, 0, 3], [2, 0, 0, 1], [2, 2, 1, 2], [0, 2, 2, 3]];
SP.setTables({ shapes, kicks: KS.kicks, ikicks: KS.i_kicks || KS.kicks, corner: [c, c, c, c] });
SP.useRules({ allow180: true });
const K = [...TP.FIT_KEYS, "gWellOpen", "gWellCov"], NK = K.length, KI = new Map(K.map((k, i) => [k, i]));
const V2 = { b2bRoom: 3, digOnlySpecial: true, b2bBreak: 600, breakSafe: 15, breakRen: 4, renSwitch: 60, tankMin: 3, tankNeed: true, cancelSpin: 60, digSpecial: 40, surgeKeep: 1, b2bCap: 1e9, spinLink: 200, tssNoDig: -60, tMiniAny: -300, spinSlot: [0, 120, 180, 220], tStack: -100, wastedI: -200, tMini2: true, renT: 150, renTPlain: -100, renHoldT: -200, coverGarb: -300 };
const P0 = { ...V2, tplW: 30, tplDone: 300, tplMin: 0.7, ...VB };   // Butter vβ = V3 + vbeta-weights.json
const w0 = { ...TP.weightsOf(P0), gWellOpen: P0.gWellOpen, gWellCov: P0.gWellCov };
const base = Float64Array.from(K.map((k) => w0[k] || 0));
const key = (cells) => cells.map(([x, y]) => x + "," + y).sort().join(";");
const sparse = (F) => { const i = [], v = []; for (const k in F) { const j = KI.get(k); if (j !== undefined && F[k]) { i.push(j); v.push(F[k]); } } return { i, v }; };
const dot = (w, f) => { let s = 0; for (let q = 0; q < f.i.length; q++) s += w[f.i[q]] * f.v[q]; return s; };
// read the player's placements; the last 8 pieces of a round the player lost are left out (dying moves)
const lines = fs.readFileSync(inp, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const byRound = new Map(); for (const d of lines) { const k = d.file + "#" + d.round + "#" + d.user; if (!byRound.has(k)) byRound.set(k, []); byRound.get(k).push(d); }
const data = []; let skipped = 0, used = 0;
for (const [k, list] of byRound) {
  if (!k.endsWith("#" + player)) continue;
  // who lost the round: the one whose list is the shorter in frames is unknown here; drop the last 8 of every round (safe)
  const keep = list.slice(0, Math.max(0, list.length - 8));
  for (const d of keep) {
    const type = String(d.sym || d.cur).toLowerCase(); if (!shapes[type]) { skipped++; continue; }
    const H = 40, rows = new Array(H - d.b.length).fill(0).concat(d.b.map((s) => { let m = 0; for (let x = 0; x < 10; x++) if (s[x] !== ".") m |= 1 << x; return m; }));
    const g = d.b.filter((s) => s.includes("G")).length;
    const want = key(d.cells.map(([x, y]) => [x, H - 1 - y]));
    const cands = SP.placements(rows, type, 4, 19, 3);
    const S = SP.__shapes()[type];
    const ci = cands.findIndex((q) => key(S[q.r].map(([cx, cy]) => [q.x + cx, q.y + cy])) === want);
    if (ci < 0 || cands.length < 2) { skipped++; continue; }
    const sp = d.spin === "normal" ? 2 : d.spin === "mini" ? 1 : 0; cands[ci] = { ...cands[ci], spin: sp };
    const hold = d.sym !== d.cur ? String(d.cur).toLowerCase() : d.hold ? String(d.hold).toLowerCase() : null;
    const ctx = { b2b: Math.max(0, (d.b2b ?? -1) + 1), combo: Math.max(0, (d.combo ?? -1) + 1), g, hold, tAhead: String(d.q || "").slice(0, 5).includes("t") };
    const feats = cands.map((q) => { const m = TP.moveFeatures(rows, type, q, ctx, P0); return sparse(m.F); });
    data.push({ feats, ci, val: (d.file.charCodeAt(d.file.length - 6) + d.round) % 5 === 0 }); used++;
  }
}
const train = data.filter((d) => !d.val), valid = data.filter((d) => d.val);
const sd = new Float64Array(NK); { let n = 0; for (const d of train) for (const f of d.feats) { n++; for (let j = 0; j < f.i.length; j++) sd[f.i[j]] += f.v[j] * f.v[j]; } for (let i = 0; i < NK; i++) sd[i] = Math.sqrt(sd[i] / n) || 1; }
const stats = (w, beta, set) => { let ll = 0, top = 0; for (const d of set) { const s = d.feats.map((f) => beta * dot(w, f)), m = Math.max(...s); let z = 0; for (const v of s) z += Math.exp(v - m); ll += s[d.ci] - m - Math.log(z); if (s[d.ci] === m) top++; } return { ll: +(ll / set.length).toFixed(4), top: +(top / set.length).toFixed(4) }; };
let beta = 0.01; { let best = -Infinity; for (const b of [0.0005, 0.001, 0.002, 0.004, 0.007, 0.01, 0.015, 0.02, 0.03, 0.05]) { const r = stats(base, b, train).ll; if (r > best) { best = r; beta = b; } } }
const lambda = Number(lam), epochs = Number(eps);
const delta = new Float64Array(NK), m = new Float64Array(NK), v = new Float64Array(NK), w = Float64Array.from(base), N = train.length;
for (let ep = 1; ep <= epochs; ep++) {
  const grad = new Float64Array(NK);
  for (const d of train) { const s = d.feats.map((f) => beta * dot(w, f)), mx = Math.max(...s); let z = 0; const e = s.map((x) => { const t = Math.exp(x - mx); z += t; return t; });
    for (let j = 0; j < d.feats.length; j++) { const cc = (j === d.ci ? 1 : 0) - e[j] / z; if (!cc) continue; const f = d.feats[j]; for (let q = 0; q < f.i.length; q++) grad[f.i[q]] += cc * beta * f.v[q] / sd[f.i[q]]; } }
  for (let i = 0; i < NK; i++) { const gi = grad[i] / N - (2 * lambda / N) * delta[i] / 100; m[i] = 0.9 * m[i] + 0.1 * gi; v[i] = 0.999 * v[i] + 0.001 * gi * gi;
    delta[i] += 20 * (m[i] / (1 - 0.9 ** ep)) / (Math.sqrt(v[i] / (1 - 0.999 ** ep)) + 1e-8); w[i] = base[i] + delta[i] / sd[i]; }
  if (ep % 25 === 0) console.error("epoch", ep, "train", JSON.stringify(stats(w, beta, train)), "valid", JSON.stringify(stats(w, beta, valid)));
}
const fitted = {}, vb = {}; K.forEach((k, i) => { fitted[k] = Math.round(w[i] * 10) / 10; vb[k] = Math.round(base[i] * 10) / 10; });
const res = { player, positions: data.length, train: train.length, valid: valid.length, skipped, beta, lambda, epochs,
  agreeVbeta: { train: stats(base, beta, train), valid: stats(base, beta, valid) }, agreeFitted: { train: stats(w, beta, train), valid: stats(w, beta, valid) }, vbeta: vb, fitted };
fs.writeFileSync(out, JSON.stringify(res, null, 1));
console.log(JSON.stringify({ positions: data.length, skipped, beta, agreeVbeta: res.agreeVbeta, agreeFitted: res.agreeFitted }));
