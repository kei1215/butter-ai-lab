// Quick solo games of T-spin Keeper without the TETR.IO engine (7-bag, hold, the queue it is given; the spins are the bot's
// own reading of its moves, so check the result with the real engine: bench/vs.mjs NOGARB=1 LOCKLOG=...).
// Usage: node tools/tspin-bot/solo.mjs [pieces=300] [seed=1] [opts JSON] [queueLen=13]
import fs from "node:fs"; import vm from "node:vm";
const [N = "300", seed = "1", o = "{}", QL = "13"] = process.argv.slice(2);
let a = Number(seed) >>> 0 || 1; const rnd = () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const defs = {}, ctx = { LocalExternalAI: { register: (d) => (defs[d.id] = d) }, performance, console, __BUTTER_OVR: JSON.parse(o), Math: { ...Object.fromEntries(Object.getOwnPropertyNames(Math).map((k) => [k, Math[k]])), random: rnd } };
ctx.globalThis = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync("dist/tspin-keeper.js", "utf8"), ctx);
const bot = await defs["tspin-keeper"].create({});
const seq = []; const more = () => { const b = "ijlostz".split(""); for (let i = 6; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } seq.push(...b); };
const board = Array.from({ length: 40 }, () => Array(10).fill(null));   // bottom first
let hold = null, qi = 0, b2b = 0, maxB2B = 0, ms = 0; const clears = {}; let peak = 0, dead = false;
while (seq.length < Number(N) + 40) more();
let cur = seq[qi++];
for (let n = 0; n < Number(N); n++) {
  const t0 = performance.now();
  const j = bot.begin({ board, current: cur, hold, queue: seq.slice(qi, qi + Number(QL)), b2b, combo: 0, incoming: [] });
  while (!j.step(50)); const r = j.result(); ms += performance.now() - t0;
  if (!r) { dead = true; break; }
  if (r.tpl && r.tpl.startsWith("途中")) globalThis.__mid = (globalThis.__mid || 0) + 1;
  if (r.usedHold) { if (hold) { const h = hold; hold = cur; cur = h; } else { hold = cur; cur = seq[qi++]; } }
  const tBad = r.piece === "t";   // checked after the clear below: a T that is not a TSD / TST is out (user rule)
  for (const [x, y] of r.cells) { if (y > 39 || board[y][x]) { dead = true; } else board[y][x] = r.piece; }
  if (dead) break;
  let lines = 0; for (let y = 39; y >= 0; y--) if (board[y].every(Boolean)) { board.splice(y, 1); board.push(Array(10).fill(null)); lines++; }
  if (lines) { const k = r.piece === "t" && r.spin === 2 ? (lines === 2 ? "TSD" : lines === 3 ? "TST" : "TSS") : lines === 4 ? "Quad" : r.spin ? r.piece.toUpperCase() + "-spin " + lines : "plain " + lines;
    clears[k] = (clears[k] || 0) + 1; if (!/^(TSD|TST)$/.test(k) && globalThis.__firstOff == null) globalThis.__firstOff = n + 1; if (/^(TSD|TST|TSS|Quad)$/.test(k) || r.spin) b2b++; else b2b = 0; maxB2B = Math.max(maxB2B, b2b); }
  if (tBad && !(r.spin === 2 && lines >= 2) && globalThis.__wasteT == null) globalThis.__wasteT = n + 1;
  let h = 0; for (let y = 39; y >= 0; y--) if (board[y].some(Boolean)) { h = y + 1; break; } peak = Math.max(peak, h);
  if (h > 21) { dead = true; break; }
  if (process.env.SOLO_PRINT && (n + 1) % Number(process.env.SOLO_PRINT) === 0) { console.log(n + 1, "h", h, "b2b", b2b, JSON.stringify(clears)); if (process.env.SOLO_BOARD) for (let y = h - 1; y >= 0; y--) console.log("  " + board[y].map((c) => c || ".").join("")); }
  if (process.env.SOLO_DUMP) fs.appendFileSync(process.env.SOLO_DUMP, JSON.stringify(board.map((r) => r.reduce((m, c, x) => m | (c ? 1 << x : 0), 0))) + "\n");
  cur = seq[qi++];
  globalThis.__last = { n: n + 1, h };
}
let h = 0; for (let y = 39; y >= 0; y--) if (board[y].some(Boolean)) { h = y + 1; break; }
console.log(JSON.stringify({ seed: Number(seed), firstOff: globalThis.__firstOff ?? null, firstWasteT: globalThis.__wasteT ?? null, pieces: globalThis.__last?.n || 0, dead, height: h, peak, b2b, maxB2B, clears, mid: globalThis.__mid || 0, msPerPiece: Math.round(ms / Math.max(1, globalThis.__last?.n || 1)) }));
