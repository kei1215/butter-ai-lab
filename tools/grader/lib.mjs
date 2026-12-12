// 2026-12-12 (user: Butterの悪手を自分で採点するツール — Mosaic の評価は規約で自動では使えないので、自前で採点する)
// Shared parts of the grader: replay a .ttrm with the bench's rules engine (bench/vs.mjs), rebuild what Butter saw
// before each piece, and run a Butter build on one position.
// The replay uses only what is in the file (options, key events, garbage events), like the bench's own games.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.join(HERE, "..", "..");

// vs.mjs as a library: no bots ("none" sides), its main switched off (VS_LIB), engine helpers exported.
// A temporary copy is used so vs.mjs itself (and bench/match.mjs) stays exactly as it is.
let LIB = null;
export async function vsLib(ttrmPath) {
  if (LIB) return LIB;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "butter-grader-"));
  fs.writeFileSync(path.join(tmp, "vs-lib.mjs"), fs.readFileSync(path.join(ROOT, "bench/vs.mjs"), "utf8") +
    "\nexport { createEngine as __createEngine, resolveOptions as __resolveOptions };\n");
  const argv = process.argv, env = process.env.VS_LIB;
  process.env.VS_LIB = "1";
  process.argv = [argv[0], path.join(tmp, "vs-lib.mjs"), ttrmPath, "none", "none", "1", "1"];
  LIB = await import(pathToFileURL(path.join(tmp, "vs-lib.mjs")).href);
  process.argv = argv;
  if (env === undefined) delete process.env.VS_LIB; else process.env.VS_LIB = env;
  fs.rmSync(tmp, { recursive: true, force: true });
  return LIB;
}

const heightOf = (state) => { for (let y = state.length - 1; y >= 0; y--) if (state[y].some(Boolean)) return y + 1; return 0; };
const pendingOf = (e) => (e.garbageQueue?.queue || []).reduce((n, g) => n + (g.amount > 0 ? g.amount : 0), 0);

// Every piece of every player in the file: the input Butter would get before the piece (same fields as bench/vs.mjs
// passes to decideSync) and the move that was played (cells in the engine's board coordinates, bottom row = 0).
export async function replayPositions(ttrmPath) {
  const lib = await vsLib(ttrmPath);
  const json = JSON.parse(fs.readFileSync(ttrmPath, "utf8"));
  const out = [];
  for (const [ri, round] of json.replay.rounds.entries()) {
    const P = round.map((pl, pi) => {
      const rep = pl.replay, o = lib.__resolveOptions(rep), e = lib.__createEngine(o, new Date(json.ts));
      const by = new Map();
      for (const ev of rep.events) if (ev.type === "keydown" || ev.type === "keyup" || ev.type === "ige" && /^interaction/.test(ev.data.type)) {
        if (!by.has(ev.frame)) by.set(ev.frame, []);
        by.get(ev.frame).push(ev);
      }
      const p = { pi, name: pl.username, rep, o, e, by, wait: true, cur: null, held: false, placed: null, dead: false, list: [] };
      // the cells of the piece being locked (the engine adds them to the board just before it clears lines)
      const add = e.board.add.bind(e.board);
      e.board.add = (...cells) => { p.placed = cells.map(([, x, y]) => [x, y]); return add(...cells); };
      e.events.on("falling.lock", (r) => {
        if (p.cur) { p.cur.played = { hold: p.held, cells: p.placed, lines: r.lines || 0, spin: r.spin || "none" }; p.list.push(p.cur); }
        p.cur = null; p.wait = true; p.held = false;
        if (r.topout) p.dead = true;
      });
      return p;
    });
    const frames = Math.max(...P.map((p) => p.rep.frames));
    for (let f = 0; f <= frames; f++) {
      for (const p of P) {
        if (p.dead) continue;
        const evs = p.by.get(f) || [], e = p.e;
        if (p.wait && evs.some((x) => x.type === "keydown")) {
          // what Butter sees when it starts thinking about this piece (bench/vs.mjs think())
          const oe = P[1 - p.pi]?.e, o = p.o;
          const board = [];
          for (let y = 0; y < 40; y++) board.push(Array.from({ length: 10 }, (_, x) => e.board.state[y]?.[x] ? "G" : null));
          p.cur = { round: ri, player: p.pi, name: p.name, n: p.list.length, frame: f,
            input: { board, current: String(e.falling.symbol).toLowerCase(), hold: e.held ? String(e.held).toLowerCase() : null,
              queue: e.queue.slice(0, 13).map((q) => String(q).toLowerCase()), b2b: Math.max(0, (e.stats.b2b ?? -1) + 1),
              combo: Math.max(0, (e.stats.combo ?? -1) + 1), incoming: (e.garbageQueue?.queue || []).map((g) => g.amount).filter((a) => a > 0),
              extra: {
                rules: { charging: !!o.b2bcharging, chargeAt: Number(o.b2bcharge_at ?? 4), chargeBase: Number(o.b2bcharge_base ?? 3),
                  pcAttack: o.allclears === false ? 0 : Number(o.allclear_garbage ?? 5), pcB2B: o.allclears === false ? 0 : Number(o.allclear_b2b ?? 1) },
                opponent: oe ? { height: Math.min(40, heightOf(oe.board.state)), incoming: Math.round(pendingOf(oe)), b2b: Math.max(0, (oe.stats.b2b ?? -1) + 1), combo: Math.max(0, (oe.stats.combo ?? -1) + 1) } : undefined,
                visibleHeight: 20, gravity: 0 } },
            height: heightOf(e.board.state), pending: pendingOf(e) };
          p.wait = false;
        }
        if (evs.some((x) => x.type === "keydown" && x.data.key === "hold")) p.held = true;
        e.tick(evs);
        if (e.toppedOut) p.dead = true;
      }
    }
    for (const p of P) out.push(...p.list);
  }
  return out;
}

// A Butter build in its own context, as bench/vs.mjs loads it (same seeded Math.random / Date.now).
export async function makeButter({ js = path.join(ROOT, "dist/butter.js"), id = "va-tree-v3", iters = 400, ovr = {}, seed = 1 } = {}) {
  const defs = {};
  const ctx = { LocalExternalAI: { register: (d) => (defs[d.id] = d) }, WebAssembly, performance, console, atob, TextDecoder, TextEncoder, setTimeout, clearTimeout };
  ctx.globalThis = ctx;
  ctx.__BUTTER_OVR = ovr;
  ctx.__ITERS = Number(iters);
  vm.createContext(ctx);
  vm.runInContext(`(()=>{let a=${seed >>> 0}||1;Math.random=()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296};const n=${seed};Date.now=()=>n})()`, ctx);
  vm.runInContext(fs.readFileSync(js, "utf8"), ctx);
  if (!defs[id]) throw new Error(`no Butter "${id}" in ${js}`);
  const bot = await defs[id].create({}, {});
  // one position: the move and (when the search chose it) every root move with its value
  bot.decide = (inp) => {
    const j = bot.begin({ ...inp, ...(inp.extra || {}), extra: undefined, butter: "normal" });
    while (!j.step(50));
    return { move: j.result(), roots: j.roots ? j.roots() : null };
  };
  return bot;
}

// cells -> one key, so a move can be found among the root moves whatever its x / rotation (same cells = same move)
export const cellKey = (cells) => cells.map(([x, y]) => x + "," + y).sort().join(";");
