// T-spin Keeper (dist/tspin-keeper.js) vs Butter (bench/baseline.js, Butter vβ by default), N seeds, each seed played twice
// with the sides swapped. Prints wins and how each bot cleared lines (T-spin Keeper should clear with TSD / TST, garbage
// Quads, and never break B2B).
// Usage: node bench/match-tspin.mjs [seeds=10] [parallel=CPU count] [firstSeed=1]
//   PPS (game speed, default 2), ITERS (Butter's search per move, default 400), BUTTER (Butter id, default va-tree-vbeta),
//   TSPIN (T-spin Keeper options JSON, default {"widths":[24,64]}), MATCH_RAW=file: every game's result as JSON.
import { spawn } from "node:child_process";
import { writeFileSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.join(HERE, "..");
const [seeds = "10", par = String(os.cpus().length), first = "1"] = process.argv.slice(2);
const TS = path.join(ROOT, "dist/tspin-keeper.js"), BASE = path.resolve(process.env.BASE || path.join(HERE, "baseline.js"));
const BID = process.env.BUTTER || "va-tree-vbeta", TOPT = process.env.TSPIN || '{"widths":[24,64]}';
const jobs = [];
for (let s = 0; s < Number(seeds); s++) for (const tsIsA of [true, false]) jobs.push({ seed: Number(first) + s, tsIsA });
function run(j) {
  return new Promise((ok) => {
    const log = path.join(os.tmpdir(), `tspin-lock-${process.pid}-${j.seed}-${j.tsIsA ? "a" : "b"}.jsonl`); rmSync(log, { force: true });
    const env = { ...process.env, ITERS: process.env.ITERS || "400", PPS: process.env.PPS || "2", MAXF: process.env.MAXF || "108000", LOCKLOG: log,
      BUTTER_JS_A: j.tsIsA ? TS : BASE, BUTTER_JS_B: j.tsIsA ? BASE : TS, BUTTER_ID_A: j.tsIsA ? "tspin-keeper" : BID, BUTTER_ID_B: j.tsIsA ? BID : "tspin-keeper",
      TREE_A: j.tsIsA ? TOPT : "{}", TREE_B: j.tsIsA ? "{}" : TOPT };
    const ch = spawn(process.execPath, [path.join(HERE, "vs.mjs"), path.join(HERE, "room.json"), "butter", "butter", "1", String(j.seed)], { env, stdio: ["ignore", "pipe", "inherit"] });
    let o = ""; ch.stdout.on("data", (d) => (o += d));
    ch.on("close", () => {
      const line = o.split("\n").find((l) => l.startsWith('{"seed"')); if (!line) return ok(null);
      const r = JSON.parse(line), me = j.tsIsA ? "A" : "B", clears = {};
      let locks = []; try { locks = readFileSync(log, "utf8").trim().split("\n").map(JSON.parse).filter((l) => l.who === me); } catch {}
      let breaks = 0, prev = -1, wasteT = 0;   // wasteT: a T that is not a TSD / TST (the user's rule: out)
      for (const l of locks) { if (l.lines) { const k = l.mino === "t" && l.spin === "normal" && l.lines >= 2 ? (l.lines === 3 ? "TST" : "TSD") : l.lines === 4 ? "Quad" : l.spin !== "none" ? "other spin" : "plain " + l.lines; clears[k] = (clears[k] || 0) + 1; }
        if (l.mino === "t" && !(l.spin === "normal" && l.lines >= 2)) wasteT++;
        if (prev >= 1 && l.b2b < 0) breaks++; prev = l.b2b; }
      rmSync(log, { force: true });
      ok({ ...j, winner: r.winner, ts: r[me], butter: r[me === "A" ? "B" : "A"], clears, breaks, wasteT, maxB2B: Math.max(0, ...locks.map((l) => l.b2b + 1)) });
    });
  });
}
const res = []; let next = 0, done = 0;
await Promise.all(Array.from({ length: Number(par) }, async () => { while (next < jobs.length) { const j = jobs[next++]; const r = await run(j); if (r) res.push(r);
  process.stderr.write(`\r${++done}/${jobs.length} games`); } }));
process.stderr.write("\n");
let win = 0, lose = 0, other = 0; const clears = {};
for (const r of res) { const me = r.tsIsA ? "A" : "B"; if (r.winner === me) win++; else if (r.winner === "A" || r.winner === "B") lose++; else other++;
  for (const [k, v] of Object.entries(r.clears)) clears[k] = (clears[k] || 0) + v; }
const avg = (f) => +(res.reduce((a, r) => a + f(r), 0) / Math.max(1, res.length)).toFixed(3);
if (process.env.MATCH_RAW) writeFileSync(process.env.MATCH_RAW, JSON.stringify(res, null, 1) + "\n");
console.log(JSON.stringify({ pps: Number(process.env.PPS || 2), butter: BID, games: res.length, tspinWins: win, butterWins: lose, undecided: other,
  tspinWinRate: win + lose ? +(win / (win + lose)).toFixed(3) : null, tspinClears: clears, b2bBreaks: res.reduce((a, r) => a + r.breaks, 0), wastedT: res.reduce((a, r) => a + r.wasteT, 0), gamesWithWastedT: res.filter((r) => r.wasteT).length,
  tspin: { app: avg((r) => r.ts.app), apm: avg((r) => r.ts.apm), pieces: avg((r) => r.ts.pieces), maxB2B: avg((r) => r.maxB2B), msPerPiece: avg((r) => r.ts.msPerPiece) },
  butterStats: { app: avg((r) => r.butter.app), apm: avg((r) => r.butter.apm), pieces: avg((r) => r.butter.pieces) } }, null, 1));
