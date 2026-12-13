// Time one search of T-spin Keeper on boards from a LOCKLOG file (bench/vs.mjs LOCKLOG=...).
// Usage: node tools/tspin-bot/speed.mjs <lock.jsonl> [opts JSON]
import fs from "node:fs"; import vm from "node:vm";
const [log, o = "{}"] = process.argv.slice(2);
const defs = {}, ctx = { LocalExternalAI: { register: (d) => (defs[d.id] = d) }, performance, console, __BUTTER_OVR: JSON.parse(o) };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync("dist/tspin-keeper.js", "utf8"), ctx);
const bot = await defs["tspin-keeper"].create({});
const L = fs.readFileSync(log, "utf8").trim().split("\n").map(JSON.parse).filter((l) => l.who === "A");
const Q = "tszljio".split("");
let tot = 0, n = 0;
for (const i of [20, 40, 60, 80]) { const l = L[i]; if (!l) continue;
  const board = []; for (let y = 39; y >= 0; y--) board.push(Array.from({ length: 10 }, (_, x) => (l.rows[y] >> x & 1 ? "G" : null)));
  const t0 = performance.now(); const j = bot.begin({ board, current: "t", hold: "i", queue: Q.concat(Q).slice(1, 13), b2b: 3, combo: 0, incoming: [] });
  while (!j.step(50)); const r = j.result(); const ms = performance.now() - t0; tot += ms; n++;
  console.log(i, Math.round(ms) + "ms", JSON.stringify(r.info)); }
console.log("avg", Math.round(tot / n) + "ms");
