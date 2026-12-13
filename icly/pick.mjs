// ICLY Butter auto-tune (2026-12-13, user: 自動学習システムでたまに様子見): count the raw games of each candidate at each
// speed (same win-rate math as bench/match.mjs) and either pick what to confirm or write the report.
// Usage: node icly/pick.mjs screen <rawDir>            -> prints the confirm matrix (JSON) on stdout
//        node icly/pick.mjs report <screenDir> [confirmDir] -> icly-report.md + icly-report.json
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
const [mode, dirS, dirC] = process.argv.slice(2);
function count(dir) {
  const out = {}; if (!dir || !existsSync(dir)) return out;
  for (const f of readdirSync(dir)) { const m = /^raw-(.+)-p(\d)-(\d+)\.json$/.exec(f); if (!m) continue;
    const k = m[1] + "|" + m[2], o = (out[k] ??= { cand: m[1], pps: +m[2], games: 0, decided: 0, win: 0 });
    for (const g of JSON.parse(readFileSync(path.join(dir, f), "utf8"))) { o.games++; if (g.winner === "A" || g.winner === "B") { o.decided++; if ((g.winner === "A") === g.candIsA) o.win++; } } }
  for (const o of Object.values(out)) o.rate = o.decided ? +(o.win / o.decided).toFixed(3) : null;
  return out;
}
const S = count(dirS), byCand = {};
for (const o of Object.values(S)) (byCand[o.cand] ??= {})[o.pps] = o.rate;
// keep rule for the screen (40 games per speed): at least 50% at BOTH 4 PPS and 2 PPS; the best two by their worse speed
const ranked = Object.entries(byCand).map(([c, r]) => ({ c, p4: r[4] ?? 0, p2: r[2] ?? 0, low: Math.min(r[4] ?? 0, r[2] ?? 0) }))
  .filter((x) => x.c !== "cash-only").sort((a, b) => b.low - a.low || b.p4 + b.p2 - a.p4 - a.p2);
const chosen = ranked.filter((x) => x.low >= 0.5).slice(0, 2).map((x) => x.c);
if (mode === "screen") {
  const m = []; for (const c of chosen) for (const pps of [4, 2]) for (let s = 0; s < 5; s++) m.push({ cand: c, pps, first: 1 + 20 * s, shard: s });
  console.log(JSON.stringify(m.length ? m : [{ cand: "none", pps: 0, first: 0, shard: 0 }]));
} else {
  const C = count(dirC), row = (o) => o ? `${(o.rate * 100).toFixed(1)}% (${o.win}-${o.decided - o.win}, ${o.games}局)` : "-";
  let md = "## ICLY Butter 自動調整の結果\n\n相手: Butter vβ (main)。ITERS 400。ふるい = シード 101-120 (各速さ 40 局)、確認 = シード 1-100 (各速さ 200 局)。\n\n| 案 | ふるい 4 PPS | ふるい 2 PPS | 確認 4 PPS | 確認 2 PPS |\n|---|---|---|---|---|\n";
  for (const c of Object.keys(byCand)) md += `| ${c} | ${row(S[c + "|4"])} | ${row(S[c + "|2"])} | ${row(C[c + "|4"])} | ${row(C[c + "|2"])} |\n`;
  md += `\n確認に進んだ案: ${chosen.join(", ") || "なし (両方の速さで 50% 以上の案がなかった)"}\n採用の基準: 確認の 200 局で 4 PPS と 2 PPS の両方が 55% を超えること。\n`;
  writeFileSync("icly-report.md", md); writeFileSync("icly-report.json", JSON.stringify({ screen: S, confirm: C, chosen }, null, 1)); console.log(md);
}
