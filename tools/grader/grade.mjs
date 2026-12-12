// 2026-12-12 (user: Butterの悪手を自分で採点するツール)
// Grades every move in .ttrm files: each position is searched again by a deeper Butter (the "teacher", default 4000
// search rounds instead of the game's 400-1000), and the played move is scored by how much the teacher values it
// below the teacher's best move. No outside service is used (Mosaic's grades may not be collected automatically).
//
// Usage: node tools/grader/grade.mjs [--iters 4000] [--id va-tree-v3] [--js dist/butter.js] [--out graded.jsonl]
//          [--workers N] [--every K] file.ttrm [more.ttrm ...]
//   Each line of the output is one move: the position (what Butter saw), the played move, the teacher's best move,
//   every root move's value (for tools/grader/tune.mjs) and the loss (teacher's best value - played move's value).
//   Moves from an opener / template book are kept with book: true and no grade.
//   Then: node tools/grader/report.mjs graded.jsonl
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { fileURLToPath } from "node:url";
import { replayPositions, makeButter, cellKey, ROOT } from "./lib.mjs";

const SELF = fileURLToPath(import.meta.url);

if (isMainThread) {
  const args = process.argv.slice(2), opt = { iters: 4000, id: "va-tree-v3", js: path.join(ROOT, "dist/butter.js"), out: "graded.jsonl", workers: os.cpus().length, every: 1 };
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i];
    else files.push(path.resolve(args[i]));
  }
  if (!files.length) { console.error("usage: node tools/grader/grade.mjs [--iters 4000] [--out graded.jsonl] file.ttrm ..."); process.exit(1); }
  // one job per player per file: a player's moves are searched in order by one Butter, as in the game
  // (Butter keeps some things from move to move: the reused tree, the template it builds)
  const jobs = [];
  for (const f of files) {
    const pos = await replayPositions(f);
    for (const pl of [...new Set(pos.map((p) => p.round + ":" + p.player))])
      jobs.push({ file: f, list: pos.filter((p) => p.round + ":" + p.player === pl) });
  }
  const total = jobs.reduce((n, j) => n + Math.ceil(j.list.length / Number(opt.every)), 0);
  const out = fs.createWriteStream(path.resolve(opt.out));
  let done = 0, next = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(Number(opt.workers), jobs.length) }, async () => {
    while (next < jobs.length) {
      const job = jobs[next++];
      await new Promise((ok, bad) => {
        const w = new Worker(SELF, { workerData: { job, opt } });
        w.on("message", (m) => { out.write(JSON.stringify(m) + "\n"); if (++done % 100 === 0 || done === total) process.stderr.write(`${done}/${total} moves graded\n`); });
        w.on("error", bad); w.on("exit", ok);
      });
    }
  }));
  out.end();
  process.stderr.write(`\n${done} moves in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${opt.out}\n`);
} else {
  const { job, opt } = workerData;
  const bot = await makeButter({ js: opt.js, id: opt.id, iters: Number(opt.iters) });
  for (const [i, p] of job.list.entries()) {
    const r = bot.decide(p.input);   // every position is searched, so Butter's memory between moves stays as in the game
    if (i % Number(opt.every)) continue;
    const base = { file: path.basename(job.file), round: p.round, player: p.player, name: p.name, n: p.n, frame: p.frame,
      height: p.height, pending: p.pending, b2b: p.input.b2b, input: p.input, played: p.played };
    if (!r.roots || !r.roots.length) { parentPort.postMessage({ ...base, book: true }); continue; }
    const roots = r.roots.filter((m) => !m.dead).map((m) => ({ k: cellKey(m.cells), h: !!m.usedHold, v: Math.round(m.value * 10) / 10 }));
    if (!roots.length) { parentPort.postMessage({ ...base, book: true }); continue; }
    roots.sort((a, b) => b.v - a.v);
    const best = r.move ? roots.find((m) => m.k === cellKey(r.move.cells) && m.h === !!r.move.usedHold) || roots[0] : roots[0];
    const pk = cellKey(p.played.cells), pm = roots.find((m) => m.k === pk && m.h === p.played.hold) || roots.find((m) => m.k === pk);
    const played = pm ? { value: pm.v, rank: roots.indexOf(pm) + 1 } : { value: null, rank: null };   // not a root move: a dead or missed move
    parentPort.postMessage({ ...base, best: { k: best.k, hold: best.h, value: best.v }, playedValue: played.value, rank: played.rank,
      loss: played.value == null ? null : Math.max(0, Math.round((best.v - played.value) * 10) / 10), roots });
  }
}
