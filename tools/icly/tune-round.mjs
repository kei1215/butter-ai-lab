// ICLY Butter self-tuning rounds (2026-12-18, user: こっちに聞かず自分で思案して成長していくようにして).
// Round 1 (12-13) showed that weights fitted to ICLY's placements lose at 2 PPS, while ICLY's habits (keep B2B, take
// garbage, fewer RENs) were 43.5% at 4 PPS / 56.1% at 2 PPS over 200 games. So each round here moves the habit knobs
// around the current champion, plays every candidate against Butter vβ (main) at 4 PPS and 2 PPS, confirms the best one
// with 200 games per speed, and keeps it as champion when its worse speed beats the champion's.
// Usage: node tools/icly/tune-round.mjs gen <round> <stateDir|-> | pick <round> <screenDir> | decide <round> <screenDir> <confirmDir> <stateDir|->
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const VB = require("../butter/vbeta-weights.json");
const [cmd, roundS, a, b, c] = process.argv.slice(2), round = Number(roundS);
const N_CAND = 6, RUN = Number(process.env.GITHUB_RUN_NUMBER || 1);
// knobs: [name, min, max, step]. Directions from ICLY's replays (icly/README.md): takes garbage at mid height more
// (tankMin down), REN less (comboW / renSwitch), breaks B2B with plain clears less (b2bBreak, cashAt), cancels with
// singles less (clear1 more negative), keeps the middle columns lower (centerTilt: bonus for a well in columns 3-6).
const KNOBS = [["tankMin", 1, 7, 1], ["comboW", 0, 160, 25], ["renSwitch", 10, 120, 20], ["b2bBreak", 200, 1200, 150],
  ["clear1", -600, -100, 60], ["centerTilt", -40, 160, 30], ["breakSafe", 14, 22, 1.5]];
const START = { tankMin: 3, comboW: 64, renSwitch: VB.renSwitch, b2bBreak: VB.b2bBreak, clear1: VB.clear[1], centerTilt: 0, breakSafe: VB.breakSafe };
// knob values -> TREE_A overrides on Butter vβ (cashAt 999 always: the owner's B2B rule, TASKS.md 0)
const toTree = (k) => ({ cashAt: 999, tankMin: k.tankMin, comboW: k.comboW, renSwitch: k.renSwitch, b2bBreak: k.b2bBreak, breakSafe: k.breakSafe,
  clear: VB.clear.map((v, i) => (i === 1 ? k.clear1 : v)), wellColumn: VB.wellColumn.map((v, i) => (i >= 3 && i <= 6 ? v + k.centerTilt : v)) });
const readState = (dir) => { const f = dir && dir !== "-" ? path.join(dir, "state.json") : null;
  if (f && fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  // a later run starts from the champion committed in icly/state.json (copied from the last run's state artifact)
  if (fs.existsSync("icly/state.json")) return JSON.parse(fs.readFileSync("icly/state.json", "utf8"));
  return { champ: START, champLow: 0.435, champRates: { 4: 0.435, 2: 0.561 }, history: [] }; };
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) ^ Math.imul(s ^ (s >>> 13), 3266489909)) >>> 0) / 4294967296; }
function count(dir) {
  const out = {}; if (!dir || !fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir)) { const m = /^raw-(.+)-p(\d)-(\d+)\.json$/.exec(f); if (!m) continue;
    const o = ((out[m[1]] ??= {})[m[2]] ??= { win: 0, decided: 0, games: 0 });
    for (const g of JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"))) { o.games++; if (g.winner === "A" || g.winner === "B") { o.decided++; if ((g.winner === "A") === g.candIsA) o.win++; } } }
  for (const r of Object.values(out)) for (const o of Object.values(r)) o.rate = o.decided ? o.win / o.decided : 0;
  return out;
}
const low = (r) => Math.min(r?.[4]?.rate ?? 0, r?.[2]?.rate ?? 0);
if (cmd === "gen") {
  const st = readState(a), R = rng(round * 7919 + Number(process.env.GITHUB_RUN_NUMBER || 0) * 104729), cands = {};
  for (let i = 0; i < N_CAND; i++) { const k = { ...st.champ };
    const picks = new Set(); while (picks.size < 2) picks.add(Math.floor(R() * KNOBS.length));
    for (const j of picks) { const [n, lo, hi, step] = KNOBS[j]; k[n] = Math.max(lo, Math.min(hi, +(k[n] + (R() < 0.5 ? -1 : 1) * step * (1 + Math.floor(R() * 2))).toFixed(2))); }
    cands[`r${round}c${i}`] = { knobs: k, tree: toTree(k) }; }
  // 2026-12-24: a run that starts from a carried champion (icly/state.json) plays the champion again on fresh seeds first,
  // because run 1 picked it on the same 200 confirm games 8 times (its 53.5% / 60.1% is likely a little high)
  if (round === 1 && st.history.length) cands.r1champ = { knobs: st.champ, tree: toTree(st.champ) };
  fs.writeFileSync("cands.json", JSON.stringify(cands, null, 1));
  const m = []; for (const n of Object.keys(cands)) for (const pps of [4, 2]) m.push({ cand: n, pps, first: 101 + 20 * ((round - 1) % 40) + 1000 * (RUN - 1), shard: 0 });
  console.log(JSON.stringify(m));
} else if (cmd === "pick") {
  const S = count(a), best = Object.entries(S).filter(([n]) => n !== "r1champ").sort((x, y) => low(y[1]) - low(x[1]))[0];
  // confirm games: seeds 1-100 in run 1; from run 2 a fresh 100 per run (501-600, 1501-1600, ...)
  const cf = (s) => (RUN === 1 ? 1 : 1000 * (RUN - 1) + 501) + 20 * s, names = [];
  if (best && low(best[1]) >= 0.525) names.push(best[0]); if (S.r1champ) names.push("r1champ");
  const m = []; for (const n of names) for (const pps of [4, 2]) for (let s = 0; s < 5; s++) m.push({ cand: n, pps, first: cf(s), shard: s });
  console.log(JSON.stringify(m.length ? m : [{ cand: "none", pps: 0, first: 0, shard: 0 }]));
} else if (cmd === "decide") {
  const st = readState(c), S = count(a), C = count(b), cands = JSON.parse(fs.readFileSync("cands.json", "utf8"));
  let md0 = "";
  const pct = (o) => (o ? (100 * o.rate).toFixed(1) + "%" : "-");
  if (C.r1champ) { const r = C.r1champ; st.champLow = low(r); st.champRates = { 4: r[4].rate, 2: r[2].rate };
    md0 = `チャンピオンを新しいシードで確かめ直し (200局ずつ): 4 PPS ${pct(r[4])}, 2 PPS ${pct(r[2])}\n\n`; delete C.r1champ; }
  const conf = Object.entries(C)[0], line = { round, screen: Object.fromEntries(Object.entries(S).map(([n, r]) => [n, { 4: r[4]?.rate, 2: r[2]?.rate, knobs: cands[n].knobs }])) };
  let md = `### Round ${round}\n\n${md0}| 案 | 4 PPS (40局) | 2 PPS (40局) | 変えた値 |\n|---|---|---|---|\n`;
  for (const [n, r] of Object.entries(S)) md += `| ${n} | ${pct(r[4])} | ${pct(r[2])} | ${Object.entries(cands[n].knobs).filter(([k, v]) => v !== st.champ[k]).map(([k, v]) => k + " " + v).join(", ")} |\n`;
  if (conf) { const [n, r] = conf; line.confirm = { cand: n, 4: r[4]?.rate, 2: r[2]?.rate, games: (r[4]?.games || 0) + (r[2]?.games || 0) };
    md += `\n確認 (200局ずつ): ${n} 4 PPS ${pct(r[4])} (${r[4]?.win}-${(r[4]?.decided || 0) - (r[4]?.win || 0)}), 2 PPS ${pct(r[2])} (${r[2]?.win}-${(r[2]?.decided || 0) - (r[2]?.win || 0)})\n`;
    if (low(r) > st.champLow) { st.champ = cands[n].knobs; st.champLow = low(r); st.champRates = { 4: r[4].rate, 2: r[2].rate }; line.newChamp = n; md += `→ 新しいチャンピオン (遅い方の勝率 ${(100 * st.champLow).toFixed(1)}%)${st.champLow > 0.55 ? " **両方の速さで 55% 超え: 採用候補**" : ""}\n`; }
    else md += `→ チャンピオンのまま (遅い方 ${(100 * st.champLow).toFixed(1)}%)\n`; }
  else md += "\n確認なし (両方の速さで 52.5% 以上の案がなかった)\n";
  st.history.push(line); md += `\nチャンピオン: ${JSON.stringify(st.champ)} / 4 PPS ${(100 * st.champRates[4]).toFixed(1)}%, 2 PPS ${(100 * st.champRates[2]).toFixed(1)}%\n`;
  fs.mkdirSync("state", { recursive: true }); fs.writeFileSync("state/state.json", JSON.stringify(st, null, 1));
  fs.writeFileSync("state/champion-tree.json", JSON.stringify(toTree(st.champ))); fs.writeFileSync("state/round.md", md); console.log(md);
}
