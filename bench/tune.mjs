// Weight tuner that runs on GitHub Actions by itself (bench.yml, input tune_rounds > 0).
// 2026-12-13 (user: 自動学習システムでたまに様子見でいいのでは / トークンの使用量減らせるものは減らしてみてほしい):
// each round proposes K changes to the current best weights of one Butter variant (two weights scaled by 0.6x to 1.6x),
// benches every change against the current best with this branch's own build on both sides (bench.yml base_self) at
// PPS 4 and at PPS 2 (user: 早い設定のみで回さないでね), SEEDS seeds = 2 x SEEDS games each, and keeps a change only
// when it wins over 55% of the decided games at BOTH speeds. Nothing is committed: the result is the run summary and
// tune-log.md / tune-log.json (artifact), and a kept change still has to be written into package-entry.js by hand.
// Not tuned: B2B rules the owner set (cashAt stays 999, b2bCap, b2bRoom, surgeKeep, breakRen) and allSpin / spinKeep
// (user: allspinやtssを多めにして欲しいわけではない), templates (tplMin, offsetN).
import { readFileSync, writeFileSync, appendFileSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const { GH_TOKEN, REPO, REF } = process.env;
const ROUNDS = Number(process.env.ROUNDS || 1), K = Number(process.env.K || 4), SEEDS = Number(process.env.SEEDS || 100);
const ITERS = String(process.env.ITERS || 400), BUTTER_ID = process.env.BUTTER_ID || "va-tree-vbeta", PASS = 0.55;
const W = JSON.parse(readFileSync(new URL("../tools/butter/vbeta-weights.json", import.meta.url)));
const SKIP = new Set(["b2bRoom", "b2bCap", "surgeKeep", "breakRen", "tplMin", "offsetN", "allSpin", "spinKeep", "tplW", "tplDone"]);
const KEYS = Object.keys(W).filter((k) => typeof W[k] === "number" && W[k] !== 0 && !SKIP.has(k));
let best = JSON.parse(process.env.START || "{}");
const log = [];
const api = async (path, opt = {}) => {
  const r = await fetch(`https://api.github.com/repos/${REPO}${path}`, { ...opt, headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json", ...(opt.headers || {}) } });
  if (!r.ok && r.status !== 204) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : r;
};
const sleep = (ms) => new Promise((f) => setTimeout(f, ms));
const rnd = (a, b) => a + Math.random() * (b - a);
// 2026-12-18: 16 rounds of two small changes found nothing that held at both speeds, so half the proposals now move one
// weight a long way (x0.4, x0.6, x1.7 or x2.5) to find which weights matter at all
function propose() {
  const d = {}, single = Math.random() < 0.5, ks = [...KEYS].sort(() => Math.random() - 0.5).slice(0, single ? 1 : 2);
  for (const k of ks) { const cur = best[k] ?? W[k]; d[k] = +(cur * (single ? [0.4, 0.6, 1.7, 2.5][Math.random() * 4 | 0] : rnd(0.6, 1.6))).toFixed(3); }
  return d;
}
async function bench(treeA, treeB, pps, tag, offset = 0) {
  await api("/actions/workflows/bench.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: REF, inputs: {
    tree_a: JSON.stringify(treeA), tree_b: JSON.stringify(treeB), seeds: String(SEEDS), shards: "10", iters: ITERS, pps: String(pps),
    base_self: "true", butter_id: BUTTER_ID, tag, seed_offset: String(offset) } }) });
  let run = null;
  for (let i = 0; i < 60 && !run; i++) {
    await sleep(15000);
    const j = await (await api(`/actions/workflows/bench.yml/runs?event=workflow_dispatch&branch=${encodeURIComponent(REF)}&per_page=50`)).json();
    run = j.workflow_runs.find((r) => r.display_title === tag) || null;
  }
  if (!run) throw new Error(`run ${tag} not found`);
  for (;;) {
    const r = await (await api(`/actions/runs/${run.id}`)).json();
    if (r.status === "completed") break;
    await sleep(60000);
  }
  const arts = await (await api(`/actions/runs/${run.id}/artifacts`)).json();
  const a = arts.artifacts.find((x) => x.name === "bench-combined");
  if (!a) return { rate: null, games: 0, url: run.html_url };
  const zip = Buffer.from(await (await api(`/actions/artifacts/${a.id}/zip`)).arrayBuffer());
  mkdirSync("tmp-art", { recursive: true }); writeFileSync("tmp-art/a.zip", zip);
  const c = JSON.parse(execFileSync("unzip", ["-p", "tmp-art/a.zip", "bench-combined.json"]).toString());
  return { rate: c.candidateWinRate, games: c.games, decided: c.decided, app: c.candidate?.app, appBase: c.baseline?.app, url: run.html_url };
}
function save() {
  writeFileSync("tune-log.json", JSON.stringify({ best, log }, null, 1) + "\n");
  const md = ["| round | change | PPS 4 | PPS 2 | recheck 4 / 2 | kept |", "|---|---|---|---|---|---|",
    ...log.map((l) => `| ${l.round} | \`${JSON.stringify(l.delta)}\` | ${l.r4?.rate ?? "-"} (${l.r4?.decided ?? 0}) | ${l.r2?.rate ?? "-"} (${l.r2?.decided ?? 0}) | ${l.v4 ? `${l.v4.rate} / ${l.v2.rate}` : ""} | ${l.kept ? "yes" : ""} |`),
    "", `best so far: \`${JSON.stringify(best)}\``, ""].join("\n");
  writeFileSync("tune-log.md", md);
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, `## Tune (${BUTTER_ID}, ITERS ${ITERS}, ${SEEDS * 2} games per speed)\n\n` + md);
}
const id = Date.now().toString(36);
for (let round = 1; round <= ROUNDS; round++) {
  const cands = Array.from({ length: K }, propose);
  // all changes of a round and both speeds run at the same time (each is its own workflow run, 10 shards)
  const res = await Promise.all(cands.map(async (d, i) => {
    const A = { ...best, ...d };
    const [r4, r2] = await Promise.all([4, 2].map((pps) => bench(A, best, pps, `tune ${id} r${round} c${i} pps${pps}`).catch((e) => ({ rate: null, err: String(e) }))));
    return { round, delta: d, r4, r2 };
  }));
  // keep the change with the best worse-speed rate, if it passed at both speeds
  const ok = res.filter((r) => r.r4.rate > PASS && r.r2.rate > PASS).sort((a, b) => Math.min(b.r4.rate, b.r2.rate) - Math.min(a.r4.rate, a.r2.rate));
  // 2026-12-18: the pick is the best of several, so it is benched again on new seeds (1001+, 100 more per round) and kept
  // only if it still wins over 55% at both speeds there
  if (ok.length) {
    const c = ok[0], A = { ...best, ...c.delta }, off = 1000 + round * 100;
    const [v4, v2] = await Promise.all([4, 2].map((pps) => bench(A, best, pps, `tune ${id} r${round} recheck pps${pps}`, off).catch((e) => ({ rate: null, err: String(e) }))));
    c.v4 = v4; c.v2 = v2;
    if (v4.rate > PASS && v2.rate > PASS) { c.kept = true; best = A; }
  }
  log.push(...res); save();
  console.log(`round ${round}: ${res.map((r) => `${JSON.stringify(r.delta)} ${r.r4.rate}/${r.r2.rate}${r.v4 ? ` recheck ${r.v4.rate}/${r.v2.rate}` : ""}`).join(" | ")} -> best ${JSON.stringify(best)}`);
}
save();
// 2026-12-18 (user: こっちに聞かず自分で思案して成長していくようにして): start the next tune run from this run's best
const CHAIN = Number(process.env.CHAIN || 0);
if (CHAIN > 0) {
  await api("/actions/workflows/bench.yml/dispatches", { method: "POST", body: JSON.stringify({ ref: REF, inputs: {
    tune_rounds: String(ROUNDS), chain: String(CHAIN - 1), tree_a: JSON.stringify(best), butter_id: BUTTER_ID, seeds: String(SEEDS), iters: ITERS,
    tag: `tune-chain ${CHAIN - 1} left` } }) });
  console.log(`started the next tune run (${CHAIN - 1} more after it) from ${JSON.stringify(best)}`);
}
