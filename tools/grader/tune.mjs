// 2026-12-12 (user: 採点ツールの結果でButterを直させる)
// Uses the grader's output (tools/grader/grade.mjs) to tune Butter's weights: Butter at the game's search size (the
// "student", default 400 rounds) plays every graded position, and each pick is scored with the deeper search's values
// of that position (the "teacher"): regret = teacher's best value - teacher's value of the student's pick.
// A weight change is kept when it lowers the student's average regret on the training positions and on the held-out
// positions. The result is a set of weight overrides (the same JSON as
// TREE_A in bench/match.mjs) that must then win the bench (100 seeds, > 55%) before it goes into Butter.
//
// Usage: node tools/grader/tune.mjs [--iters 400] [--id va-tree-v3] [--js dist/butter.js] [--n 1400] [--keys a,b,clear.4]
//          [--rounds 2] [--step 0.3] [--start '{"bump":-30}'] [--out tune-result.json] graded.jsonl [more.jsonl ...]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { makeButter, cellKey, ROOT } from "./lib.mjs";

const SELF = fileURLToPath(import.meta.url);
const CAP = 3000;   // one disaster must not outweigh many small gains (the values of a lost board are huge)

// the weights v3 plays with: the search's defaults, the standard player data, then the v2 / v3 values in package-entry.js
export function baseWeights(id = "va-tree-v3") {
  const req = createRequire(import.meta.url), TP = req(path.join(ROOT, "tools/patch/ai-src/engine/ai-tree-planner.js"));
  const STD = JSON.parse(fs.readFileSync(path.join(ROOT, "tools/butter/standard-data.json"), "utf8"));
  const src = fs.readFileSync(path.join(ROOT, "tools/butter/package-entry.js"), "utf8");
  const lit = (name) => { const m = src.match(new RegExp(`^const ${name} = (\\{.*\\});`, "m")); return m ? Function(`return (${m[1].replace(/\.\.\.\w+,?/g, "")})`)() : {}; };
  const w = { ...TP.DEFAULTS, ...STD.options };
  if (id === "va-tree-v2" || id === "va-tree-v3") Object.assign(w, lit("V2"));
  if (id === "va-tree-v3") Object.assign(w, lit("V3"));
  return w;
}
// "clear.4" -> the 5th value of the clear table; returns the override object for one value
const getW = (w, k) => { const [a, i] = k.split("."); return i == null ? w[a] : w[a][Number(i)]; };
const setW = (ovr, base, k, v) => { const [a, i] = k.split("."); const o = { ...ovr };
  if (i == null) o[a] = v; else { const arr = [...(o[a] || base[a])]; arr[Number(i)] = v; o[a] = arr; } return o; };

const KEYS = ["height", "bump", "bumpSq", "rowTrans", "topHalf", "topQuarter", "cavity", "overhang", "covered", "wellDepth",
  "backToBack", "b2bStep", "b2bClear", "allSpin", "spinKeep", "wastedT", "digW", "b2bBreak", "coverGarb", "comboW",
  "clear.1", "clear.2", "clear.3", "clear.4", "tspin.1", "tspin.2", "tspin.3"];

if (isMainThread) {
  const args = process.argv.slice(2), opt = { iters: 400, id: "va-tree-v3", js: path.join(ROOT, "dist/butter.js"), n: 1400, rounds: 2, step: 0.3,
    keys: KEYS.join(","), start: "{}", out: "tune-result.json", workers: os.cpus().length, seed: 1 };
  const files = [];
  for (let i = 0; i < args.length; i++) { if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i]; else files.push(path.resolve(args[i])); }
  if (!files.length) { console.error("usage: node tools/grader/tune.mjs graded.jsonl ..."); process.exit(1); }

  // positions with a grade; every other one is held out, the rest are sampled for training (half where the played
  // move was not the teacher's best, so the student sees the hard ones)
  const all = files.flatMap((f) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)))
    .filter((p) => !p.book && p.roots && p.roots.length > 1);
  let r = Number(opt.seed) >>> 0 || 1; const rnd = () => ((r = Math.imul(r ^ (r >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
  const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pick = (list, n) => { const bad = shuffle(list.filter((p) => p.rank !== 1)), ok = shuffle(list.filter((p) => p.rank === 1));
    const b = bad.slice(0, Math.ceil(n / 2)); return b.concat(ok.slice(0, n - b.length)).sort((x, y) => x.file.localeCompare(y.file) || x.player - y.player || x.n - y.n); };
  const train = pick(all.filter((_, i) => i % 2 === 0), Number(opt.n)), valid = pick(all.filter((_, i) => i % 2 === 1), Number(opt.n));
  const slim = (p) => ({ input: p.input, roots: p.roots });
  const sets = { train: train.map(slim), valid: valid.map(slim) };

  // one score = the student's average (capped) regret over a set, the positions split across worker threads
  const W = Math.max(1, Number(opt.workers));
  async function score(set, ovr) {
    const list = sets[set], parts = Array.from({ length: W }, (_, i) => list.filter((_, j) => j % W === i));
    const res = await Promise.all(parts.map((part) => new Promise((ok, bad) => {
      const w = new Worker(SELF, { workerData: { part, ovr, opt } });
      w.on("message", ok); w.on("error", bad);
    })));
    const sum = res.reduce((a, x) => a + x.sum, 0), best = res.reduce((a, x) => a + x.best, 0);
    return { regret: +(sum / list.length).toFixed(1), teacherBest: +(best / list.length).toFixed(3) };
  }

  const base = baseWeights(opt.id), keys = opt.keys.split(",").filter(Boolean);
  let ovr = JSON.parse(opt.start);
  const log = [];
  const t0 = Date.now();
  let cur = await score("train", ovr);
  const start = { train: cur, valid: await score("valid", ovr) };
  let curValid = start.valid;
  console.error(`start: train ${JSON.stringify(start.train)} valid ${JSON.stringify(start.valid)} (${sets.train.length} + ${sets.valid.length} positions)`);
  let step = Number(opt.step);
  for (let round = 1; round <= Number(opt.rounds); round++, step /= 2) {
    for (const k of keys) {
      const v0 = getW({ ...base, ...ovr }, k);
      if (typeof v0 !== "number") continue;
      for (const f of [1 - step, 1 + step]) {
        const v = Math.abs(v0) < 1 ? v0 + (f > 1 ? 10 : -10) * step : Math.round(v0 * f * 100) / 100;
        const cand = setW(ovr, base, k, v), s = await score("train", cand);
        // 1% better at least on the training positions, and better on the held-out ones too: the first run (2026-12-12,
        // 600 + 600 positions from 3 games) kept 5 changes on training alone, the held-out regret went up 7% and the
        // bench gave 50.5% (200 games), so a change that only helps the positions it was tried on is noise
        let sv = null, keep = s.regret < cur.regret * 0.99;
        if (keep) { sv = await score("valid", cand); keep = sv.regret < curValid.regret; }
        log.push({ round, key: k, from: v0, to: v, regret: s.regret, valid: sv && sv.regret, keep });
        console.error(`round ${round} ${k} ${v0} -> ${v}: ${s.regret}${sv ? " valid " + sv.regret : ""} ${keep ? "KEEP" : ""} (${((Date.now() - t0) / 60000).toFixed(1)} min)`);
        if (keep) { ovr = cand; cur = s; curValid = sv; break; }
      }
    }
  }
  const end = { train: cur, valid: curValid };
  const result = { overrides: ovr, start, end, positions: { train: sets.train.length, valid: sets.valid.length }, options: opt, files: files.map((f) => path.basename(f)), log };
  fs.writeFileSync(path.resolve(opt.out), JSON.stringify(result, null, 1) + "\n");
  console.error(`end: train ${JSON.stringify(end.train)} valid ${JSON.stringify(end.valid)}`);
  console.log(JSON.stringify(ovr));
} else {
  const { part, ovr, opt } = workerData;
  const bot = await makeButter({ js: opt.js, id: opt.id, iters: Number(opt.iters), ovr, seed: Number(opt.seed) });
  let sum = 0, best = 0;
  for (const p of part) {
    const { move } = bot.decide(p.input), top = p.roots[0].v, worst = p.roots[p.roots.length - 1].v;
    const m = move ? p.roots.find((x) => x.k === cellKey(move.cells) && x.h === !!move.usedHold) || p.roots.find((x) => x.k === cellKey(move.cells)) : null;
    sum += Math.min(CAP, top - (m ? m.v : worst));
    if (m && m.v === top) best++;
  }
  parentPort.postMessage({ sum, best });
}
