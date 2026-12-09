// Template-layer stats runner: plays games exactly like bench/match.mjs
// (same vs.mjs children, same env swapping) but also collects the
// candidate bundle's TSTAT lines (cfg.tstat) from each child's stdout,
// which match.mjs discards. Usage:
//   CAND=<bundle> TREE_A='{"openers":1,"tstat":1}' \
//     node new-engine/test/tstat-run.mjs [seeds=20] [parallel=4] [firstSeed=1]
// Prints the match aggregate plus template stats (picked / completed /
// abort reasons / holes / spins) over the candidate's games.
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BENCH = path.join(HERE, "..", "..", "bench");
const [seeds = "20", par = "4", first = "1"] = process.argv.slice(2);
const CAND = path.resolve(process.env.CAND || path.join(HERE, "..", "dist", "new-engine.js"));
const BASE = path.join(BENCH, "baseline.js");
const jobs = [];
for (let s = 0; s < Number(seeds); s++) for (const candIsA of [true, false]) jobs.push({ seed: Number(first) + s, candIsA });

function run(j) {
  return new Promise((ok) => {
    const tc = process.env.TREE_A || "{}", tb = process.env.TREE_B || "{}";
    const env = {
      ...process.env, ITERS: process.env.ITERS || "400", PPS: process.env.PPS || "4", MAXF: process.env.MAXF || "108000",
      BUTTER_JS_A: j.candIsA ? CAND : BASE, BUTTER_JS_B: j.candIsA ? BASE : CAND,
      TREE_A: j.candIsA ? tc : tb, TREE_B: j.candIsA ? tb : tc,
    };
    const ch = spawn(process.execPath, [path.join(BENCH, "vs.mjs"), path.join(BENCH, "room.json"), "butter", "butter", "1", String(j.seed)], { env, stdio: ["ignore", "pipe", "inherit"] });
    let o = "";
    ch.stdout.on("data", (d) => (o += d));
    ch.on("close", () => {
      const line = o.split("\n").find((l) => l.startsWith('{"seed"'));
      const tstat = o.split("\n").filter((l) => l.startsWith("TSTAT ")).map((l) => { try { return JSON.parse(l.slice(6)); } catch { return null; } }).filter(Boolean);
      ok({ ...j, r: line ? JSON.parse(line) : null, tstat });
    });
  });
}
const res = [];
let next = 0, done = 0;
await Promise.all(Array.from({ length: Number(par) }, async () => {
  while (next < jobs.length) { const j = jobs[next++]; const r = await run(j); if (r.r) res.push(r); process.stderr.write(`\r${++done}/${jobs.length} games`); }
}));
process.stderr.write("\n");
let win = 0, n = 0, candMiss = 0;
const stats = [];
for (const { candIsA, r, tstat } of res) {
  const c = candIsA ? r.A : r.B;
  candMiss += c.miss || 0;
  if (r.winner === "A" || r.winner === "B") { n++; if ((r.winner === "A") === candIsA) win++; }
  if (tstat.length) stats.push(tstat[tstat.length - 1]);
}
const aborts = {};
let picked = 0, completed = 0, holesBook = [], holesFire = [], spins = 0;
for (const s of stats) {
  if (s.name) picked++;
  if (s.completed) completed++;
  if (s.abort) aborts[s.abort] = (aborts[s.abort] || 0) + 1;
  if (s.holesAtComplete !== null && s.holesAtComplete !== undefined) holesBook.push(s.holesAtComplete);
  if (s.holesAfterFire !== null && s.holesAfterFire !== undefined) holesFire.push(s.holesAfterFire);
  spins += s.spinsFired || 0;
}
const avg = (a) => a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : null;
console.log(JSON.stringify({
  games: res.length, decided: n, candidateWinRate: n ? +(win / n).toFixed(3) : null, candidateMiss: candMiss,
  template: {
    gamesWithStat: stats.length, picked, completed,
    completionRate: picked ? +(completed / picked).toFixed(3) : null,
    aborts, avgHolesAtBookComplete: avg(holesBook), avgHolesAfterFire: avg(holesFire),
    totalSpinsFired: spins,
  },
}, null, 1));
