// Combine sharded bench runs from their PER-GAME RAW data (2026-12-09, GitHub Actions bench).
// Plain Node, no deps. Usage: node bench/aggregate.mjs [rawDir=.] [outJson=bench-combined.json] [outMd=bench-summary.md]
//
// Why raw data: averaging the per-shard aggregate percentages (candidateWinRate, breakAtLevel1to3,
// breakBySingle, ...) distorts the combined result, because shards play different numbers of games
// and breaks. So each shard runs bench/match.mjs with MATCH_RAW=<path> set, which dumps every game
// as {seed, candIsA, winner, A, B} (A/B are that side's stats, including its breaks array).
// This script reads every bench-raw-*.json in rawDir, concatenates the games, and recounts
// EVERYTHING from them, using exactly the same math as match.mjs itself (the b2b() below mirrors
// match.mjs), so aggregating one shard's raw file reproduces that run's printed JSON.
//
// A shard raw file that is missing or unparseable is reported by name; if no raw games are found
// at all, the script exits non-zero instead of printing a misleading empty result.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const [dir = ".", outJson = "bench-combined.json", outMd = "bench-summary.md"] = process.argv.slice(2);
const files = readdirSync(dir).filter((f) => /^bench-raw-.*\.json$/.test(f)).sort();
if (!files.length) {
  console.error(`error: no bench-raw-*.json files in ${dir} — every shard must run match.mjs with MATCH_RAW=bench-raw-<shard>.json and upload that file`);
  process.exit(1);
}
const games = [];
const problems = [];
for (const f of files) {
  try {
    const arr = JSON.parse(readFileSync(path.join(dir, f), "utf8"));
    if (!Array.isArray(arr)) { problems.push(`${f}: not a JSON array`); continue; }
    for (const g of arr) games.push(g);
  } catch (e) { problems.push(`${f}: ${e.message}`); }
}
for (const p of problems) console.error(`warning: skipped raw file — ${p}`);
if (!games.length) { console.error(`error: no games found in ${files.length} raw file(s) in ${dir}`); process.exit(1); }

// Recount from raw games, mirroring bench/match.mjs.
const side = { cand: [], base: [] }; let win = 0, n = 0;
for (const g of games) {
  const c = g.candIsA ? g.A : g.B, b = g.candIsA ? g.B : g.A;
  side.cand.push(c); side.base.push(b);
  if (g.winner === "A" || g.winner === "B") { n++; if ((g.winner === "A") === g.candIsA) win++; }
}
const avg = (a, f) => a.length ? a.reduce((x, y) => x + f(y), 0) / a.length : 0;
function b2b(list) {
  const br = list.flatMap((s) => s.breaks || []);
  const pct = (f) => br.length ? Math.round(100 * br.filter(f).length / br.length) + "%" : "-";
  return { app: +avg(list, (s) => s.app).toFixed(3), apm: +avg(list, (s) => s.apm).toFixed(1), topB2B: +avg(list, (s) => s.topB2B).toFixed(1),
    breaksPerGame: +(br.length / Math.max(1, list.length)).toFixed(1), breakAvgLevel: +avg(br, (x) => x.lvl).toFixed(1),
    breakAtLevel1to3: pct((x) => x.lvl <= 3), breakBySingle: pct((x) => x.lines === 1), breakWithLowStack: pct((x) => x.h <= 6) };
}
const combined = { games: games.length, decided: n, candidateWinRate: n ? +(win / n).toFixed(3) : null, candidate: b2b(side.cand), baseline: b2b(side.base) };
writeFileSync(outJson, JSON.stringify(combined, null, 1) + "\n");

const row = (label, f) => `| ${label} | ${f(combined.candidate)} | ${f(combined.baseline)} |`;
const md = [
  `## Bench results (recounted from raw games: ${files.length} raw file(s), ${games.length} games, ${n} decided)`,
  "",
  `Candidate win rate (decided games only): **${combined.candidateWinRate == null ? "-" : combined.candidateWinRate}**`,
  "",
  "| Metric | Candidate | Baseline |",
  "|---|---|---|",
  row("APP", (s) => s.app),
  row("APM", (s) => s.apm),
  row("Top B2B", (s) => s.topB2B),
  row("Breaks / game", (s) => s.breaksPerGame),
  row("Break avg level", (s) => s.breakAvgLevel),
  row("Breaks at level 1-3", (s) => s.breakAtLevel1to3),
  row("Breaks by single", (s) => s.breakBySingle),
  row("Breaks with low stack (<=6)", (s) => s.breakWithLowStack),
  ...(problems.length ? ["", `Warning: ${problems.length} raw file(s) were skipped: ${problems.join("; ")}`] : []),
  "",
].join("\n");
writeFileSync(outMd, md);
console.log(JSON.stringify(combined, null, 1));
