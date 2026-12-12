// 2026-12-12 (user: Butter の対戦を .ttrm で見たい — Mosaic などのリプレイ分析ツールに読み込ませるため)
// Plays one Butter vs Butter game with bench/vs.mjs and writes it as a TETR.IO replay file (.ttrm).
// vs.mjs already has the writer (toTtrm) but it is switched off (REPLAY = false) and needs a real
// TETRA LEAGUE .ttrm as its template. This script switches it on in a temporary copy (vs.mjs itself is
// not changed, so bench/match.mjs runs exactly as before) and builds the template from bench/room.json,
// with the frame-0 events (start / full / target / allow_targeting) in the same shape as a .ttrm that
// Mosaic (mosaicfusion.dev) opened (user, 2026-12-12).
//
// Usage: node bench/ttrm.mjs [seed=1] [out=butter-<seed>.ttrm]
//   BUTTER_ID_A / BUTTER_ID_B: which Butter of the package plays each side
//     (default va-tree-v3 vs va-tree-vbeta: the same Butter on both sides plays a mirror game).
//   BUTTER_JS_A / BUTTER_JS_B: the build (default bench/baseline.js). ITERS (default 1000, the game's
//   search), PPS (default 4), MAXF (default 108000) and TREE_A / TREE_B work as in vs.mjs.
//   NAME_A / NAME_B: the names shown in the replay (default from the Butter id, e.g. BUTTER-V3).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const [seed = "1", outArg] = process.argv.slice(2);
const out = path.resolve(outArg || `butter-${seed}.ttrm`);
const ID = { A: process.env.BUTTER_ID_A || "va-tree-v3", B: process.env.BUTTER_ID_B || "va-tree-vbeta" };
const nameOf = (id) => ("BUTTER-" + id.replace(/^va-tree-?/, "").replace("vbeta", "VB")).toUpperCase().replace(/-$/, "");
const NAME = { A: process.env.NAME_A || nameOf(ID.A), B: process.env.NAME_B || nameOf(ID.B) };
if (NAME.A === NAME.B) { NAME.A += "-A"; NAME.B += "-B"; }

// --- template: room.json's TETRA LEAGUE options + the frame-0 events of a TETR.IO multiplayer replay ---
const room = JSON.parse(fs.readFileSync(path.join(HERE, "room.json"), "utf8"));
const opts = room.replay.options, endEv = room.replay.events.find((e) => e.type === "end");
const GID = [1281, 1282];
const zero = (o) => JSON.parse(JSON.stringify(o, (k, v) => (typeof v === "number" ? 0 : v)));
const STATS = { lines: 0, level_lines: 0, level_lines_needed: 1, inputs: 0, holds: 0, score: 0, zenlevel: 1, zenprogress: 0, level: 1, combo: 0, topcombo: 0, combopower: 0, btb: 0, topbtb: 0, btbpower: 0, tspins: 0, piecesplaced: 0,
  clears: { singles: 0, doubles: 0, triples: 0, quads: 0, pentas: 0, realtspins: 0, minitspins: 0, minitspinsingles: 0, tspinsingles: 0, minitspindoubles: 0, tspindoubles: 0, minitspintriples: 0, tspintriples: 0, minitspinquads: 0, tspinquads: 0, tspinpentas: 0, allclear: 0 },
  garbage: { sent: 0, sent_nomult: 0, maxspike: 0, maxspike_nomult: 0, received: 0, attack: 0, cleared: 0 }, kills: 0, finesse: { combo: 0, faults: 0, perfectpieces: 0 },
  zenith: { altitude: 0, rank: 1, peakrank: 1, avgrankpts: 0, floor: 0, targetingfactor: 3, targetinggrace: 0, totalbonus: 0, revives: 0, revivesTotal: 0, revivesMaxOfBoth: 0, speedrun: false, speedrun_seen: false, splits: [0, 0, 0, 0, 0, 0, 0, 0, 0] } };
const full = { frame: 0, type: "full", data: { game: {
  board: Array.from({ length: (opts.boardheight || 20) + (opts.boardbuffer ?? 20) }, () => new Array(opts.boardwidth || 10).fill(null)),
  bag: ["s", "z", "o", "t", "l", "j", "i"], // vs.mjs replaces this with the game's first pieces
  hold: { piece: null, locked: false }, g: opts.g ?? 0.02,
  controlling: { lShift: { held: false, arr: 0, das: 0, dir: -1 }, rShift: { held: false, arr: 0, das: 0, dir: 1 }, lastshift: -1, inputSoftdrop: false },
  falling: { type: "i", x: 0, y: 0, r: 0, hy: 0, irs: 0, kick: 0, keys: 0, flags: 0, safelock: 0, locking: 0, lockresets: 0, rotresets: 0, skip: [] },
  handling: { ...opts.handling }, playing: true }, stats: STATS, diyusi: 0 } };
const tplUsers = ["__TPL_A__", "__TPL_B__"];
const lbStat = { apm: 0, pps: 0, vsscore: 0, garbagesent: 0, garbagereceived: 0, kills: 0, altitude: 0, rank: 1, targetingfactor: 3, targetinggrace: 0, btb: 0, revives: 0 };
const base = (i) => ({ id: tplUsers[i].toLowerCase(), username: tplUsers[i], active: true, naturalorder: i, shadows: [], shadowedBy: [null, null] });
const tpl = { id: "tpl", gamemode: "league", ts: room.ts, version: 1,
  users: [0, 1].map((i) => ({ id: tplUsers[i].toLowerCase(), username: tplUsers[i], avatar_revision: null, banner_revision: null, flags: 0, country: null })),
  replay: { leaderboard: [0, 1].map((i) => ({ ...base(i), wins: 0, stats: lbStat })),
    rounds: [[0, 1].map((i) => ({ ...base(i), alive: false, lifetime: 0, stats: lbStat, replay: { frames: 0, options: { ...opts, gameid: GID[i] },
      results: { aggregatestats: { apm: 0, pps: 0, vsscore: 0 }, stats: zero(STATS), gameoverreason: null },
      events: [{ frame: 0, type: "start", data: {} }, full,
        { frame: 0, type: "ige", data: { id: 0, frame: 0, type: "target", data: { targets: [GID[1 - i]] } } },
        { frame: 0, type: "ige", data: { id: 1, frame: 0, type: "allow_targeting", data: { value: false } } },
        { ...endEv, data: { ...endEv.data, options: { ...endEv.data.options, gameid: GID[i] } } }] } }))] } };

// --- a copy of vs.mjs with the replay writer on and one Butter id per side ---
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "butter-ttrm-"));
let src = fs.readFileSync(path.join(HERE, "vs.mjs"), "utf8");
const swap = (a, b) => { if (!src.includes(a)) throw Error("vs.mjs changed: " + a); src = src.replace(a, b); };
swap("var REPLAY = false;", "var REPLAY = true;");
swap('process.env.BUTTER_ID || "va-tree-v3"', '(process.env["BUTTER_ID_" + name] || process.env.BUTTER_ID || "va-tree-v3")');
// The end event of a TETR.IO replay also holds the final game (board, next pieces, hold). Take it from the engine
// at the end; the board is written top row first, as in the frame-0 "full" event.
swap('gameoverreason: won ? "winner" : "topout", options: eopts }', 'gameoverreason: won ? "winner" : "topout", options: eopts, __fin: { board: p.e.board.state.slice().reverse().map((r) => r.map((c) => c ? String(c.mino).toLowerCase() : null)), bag: Array.from(p.e.queue).slice(0, 15).map((m) => String(m).toLowerCase()), hold: p.e.held ? String(p.e.held).toLowerCase() : null, falling: String(p.e.falling?.symbol || "").toLowerCase() } }');
fs.writeFileSync(path.join(tmp, "vs-replay.mjs"), src);
fs.writeFileSync(path.join(tmp, "template.json"), JSON.stringify(tpl));
const baseline = path.join(HERE, "baseline.js");
const env = { ...process.env, REPLAY: "1", ITERS: process.env.ITERS || "1000", PPS: process.env.PPS || "4", MAXF: process.env.MAXF || "108000",
  BUTTER_JS_A: process.env.BUTTER_JS_A || baseline, BUTTER_JS_B: process.env.BUTTER_JS_B || baseline, BUTTER_ID_A: ID.A, BUTTER_ID_B: ID.B };
const run = spawnSync(process.execPath, [path.join(tmp, "vs-replay.mjs"), path.join(tmp, "template.json"), "butter", "butter", "1", String(seed)],
  { env, encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "inherit"] });
fs.rmSync(tmp, { recursive: true, force: true });
const lines = (run.stdout || "").split("\n");
const ttrmLine = lines.find((l) => l.startsWith("#TTRM ")), resLine = lines.find((l) => l.startsWith('{"seed"'));
if (!ttrmLine || !resLine) { console.error("no replay from vs.mjs (exit " + run.status + ")"); process.exit(1); }
const ttrm = JSON.parse(ttrmLine.slice(6)), res = JSON.parse(resLine);

// --- names and stats: the template's numbers are zeros, so fill them from the game ---
let txt = JSON.stringify(ttrm);
const auto = ttrm.users.map((u) => u.username);
["A", "B"].forEach((s, i) => { txt = txt.split(`"${auto[i]}"`).join(`"${NAME[s]}"`); });
const file = JSON.parse(txt);
const round = file.replay.rounds[0], secs = res.frames / 60;
const recv = round.map((p) => p.replay.events.filter((e) => e.type === "ige" && e.data.type === "interaction").reduce((a, e) => a + (e.data.data.amt || 0), 0));
round.forEach((p, i) => {
  const s = i ? res.B : res.A, st = p.replay.results.stats, eng = st.garbage || {};
  const attack = Math.round(s.apm * res.frames / 3600), cleared = eng.cleared || 0, won = res.winner === "AB"[i];
  const placed = st.piecesplaced || 0; // toTtrm: pieces locked / lines cleared, counted at each lock
  const agg = { apm: attack / secs * 60, pps: placed / secs, vsscore: 100 * (attack + cleared) / secs };
  p.replay.results = { aggregatestats: agg, stats: { ...zero(STATS), lines: st.lines || 0, piecesplaced: placed, topbtb: s.topB2B, btb: s.topB2B, kills: won ? 1 : 0,
    garbage: { sent: recv[1 - i], sent_nomult: recv[1 - i], maxspike: 0, maxspike_nomult: 0, received: recv[i], attack, cleared }, finaltime: Math.round(secs * 1000) }, gameoverreason: won ? "winner" : "topout" };
  // end event: the same fields as a TETR.IO end event (killer, aggregatestats, game, stats, diyusi)
  const endE = p.replay.events[p.replay.events.length - 1], fin = endE.data.__fin;
  delete endE.data.__fin;
  endE.data = { ...endE.data, killer: { gameid: won ? 0 : GID[1 - i], type: "sizzle" }, aggregatestats: agg,
    game: { ...full.data.game, board: fin.board, bag: fin.bag, hold: { piece: fin.hold, locked: false }, falling: { ...full.data.game.falling, type: fin.falling || "i" }, playing: false },
    stats: { ...STATS, lines: st.lines || 0, piecesplaced: placed, btb: s.topB2B, topbtb: s.topB2B, kills: won ? 1 : 0,
      garbage: { ...STATS.garbage, sent: recv[1 - i], sent_nomult: recv[1 - i], received: recv[i], attack, cleared } }, diyusi: 0 };
  p.stats = { ...lbStat, apm: agg.apm, pps: agg.pps, vsscore: agg.vsscore, garbagesent: recv[1 - i], garbagereceived: recv[i], kills: won ? 1 : 0, btb: s.topB2B };
});
file.replay.leaderboard.forEach((l) => { const p = round.find((x) => x.id === l.id); l.stats = { ...p.stats }; });
file.replay.leaderboard.sort((a, b) => b.wins - a.wins);
fs.writeFileSync(out, JSON.stringify(file));
console.log(JSON.stringify({ out, seed: Number(seed), winner: res.winner === "A" || res.winner === "B" ? NAME[res.winner] : res.winner, frames: res.frames,
  A: { name: NAME.A, id: ID.A, pieces: res.A.pieces, apm: res.A.apm, topB2B: res.A.topB2B }, B: { name: NAME.B, id: ID.B, pieces: res.B.pieces, apm: res.B.apm, topB2B: res.B.topB2B } }));
