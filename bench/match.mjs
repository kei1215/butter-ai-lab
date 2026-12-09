// Butter (dist/butter.js) vs the baseline Butter (bench/baseline.js), N seeds, each seed played twice with the sides
// swapped so the pieces are fair. Prints the win rate and the B2B numbers the owner cares about.
// Usage: node bench/match.mjs [seeds=20] [parallel=CPU count] [firstSeed=1]
//   ITERS (search per move, default 400), PPS (default 4), TREE_A / TREE_B weight overrides (JSON) for the
//   candidate / baseline. CAND / BASE: other Butter builds to compare.
//   MATCH_RAW (2026-12-09, GitHub Actions bench): if set to a file path, the per-game results
//   ({seed, candIsA, winner, A, B} for every game) are also written there as JSON, so sharded
//   runs can be re-aggregated from raw games (bench/aggregate.mjs) instead of averaging the
//   per-shard percentages. Unset (default): no file is written and stdout is unchanged.
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..");
const [seeds = "20", par = String(os.cpus().length), first = "1"] = process.argv.slice(2);
const CAND = path.resolve(process.env.CAND || path.join(ROOT, "dist/butter.js")), BASE = path.resolve(process.env.BASE || path.join(HERE, "baseline.js"));
const jobs = [];
for (let s = 0; s < Number(seeds); s++) for (const candIsA of [true, false]) jobs.push({ seed: Number(first) + s, candIsA });
function run(j) {
  return new Promise((ok) => {
    const tc = process.env.TREE_A || "{}", tb = process.env.TREE_B || "{}";
    const env = { ...process.env, ITERS: process.env.ITERS || "400", PPS: process.env.PPS || "4", MAXF: process.env.MAXF || "108000",
      BUTTER_JS_A: j.candIsA ? CAND : BASE, BUTTER_JS_B: j.candIsA ? BASE : CAND, TREE_A: j.candIsA ? tc : tb, TREE_B: j.candIsA ? tb : tc };
    const ch = spawn(process.execPath, [path.join(HERE, "vs.mjs"), path.join(HERE, "room.json"), "butter", "butter", "1", String(j.seed)], { env, stdio: ["ignore", "pipe", "inherit"] });
    let o = ""; ch.stdout.on("data", (d) => (o += d));
    ch.on("close", () => { const line = o.split("\n").find((l) => l.startsWith('{"seed"')); ok(line ? { ...j, r: JSON.parse(line) } : null); });
  });
}
const res = []; let next = 0, done = 0;
await Promise.all(Array.from({ length: Number(par) }, async () => { while (next < jobs.length) { const j = jobs[next++]; const r = await run(j); if (r) res.push(r);
  process.stderr.write(`\r${++done}/${jobs.length} games`); } }));
process.stderr.write("\n");
const side = { cand: [], base: [] }; let win = 0, n = 0;
for (const { candIsA, r } of res) { const c = candIsA ? r.A : r.B, b = candIsA ? r.B : r.A; side.cand.push(c); side.base.push(b);
  if (r.winner === "A" || r.winner === "B") { n++; if ((r.winner === "A") === candIsA) win++; } }
const avg = (a, f) => a.length ? a.reduce((x, y) => x + f(y), 0) / a.length : 0;
function b2b(list) {
  const br = list.flatMap((s) => s.breaks || []);
  const pct = (f) => br.length ? Math.round(100 * br.filter(f).length / br.length) + "%" : "-";
  return { app: +avg(list, (s) => s.app).toFixed(3), apm: +avg(list, (s) => s.apm).toFixed(1), topB2B: +avg(list, (s) => s.topB2B).toFixed(1),
    breaksPerGame: +(br.length / Math.max(1, list.length)).toFixed(1), breakAvgLevel: +avg(br, (x) => x.lvl).toFixed(1),
    breakAtLevel1to3: pct((x) => x.lvl <= 3), breakBySingle: pct((x) => x.lines === 1), breakWithLowStack: pct((x) => x.h <= 6) };
}
if (process.env.MATCH_RAW) writeFileSync(process.env.MATCH_RAW, JSON.stringify(res.map(({ seed, candIsA, r }) => ({ seed, candIsA, winner: r.winner ?? null, A: r.A, B: r.B })), null, 1) + "\n");
console.log(JSON.stringify({ games: res.length, decided: n, candidateWinRate: n ? +(win / n).toFixed(3) : null, candidate: b2b(side.cand), baseline: b2b(side.base) }, null, 1));
