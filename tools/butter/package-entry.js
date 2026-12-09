// vA 外部AI: Butter (= vA Tree, 新しい探索, 2026-11-16)。名前は「vATree」が自動変換で「butter」になったことから。 CC1 型の木探索 + CC1 の盤面評価 + B2B・掘り・TSM の調整。
// 自前のコードだけ (外部AIのコードは入っていない)。SRS+ の形・キックは同梱。
import SP from "../patch/ai-src/engine/ai-spin-planner.js";
import TP from "../patch/ai-src/engine/ai-tree-planner.js";
import SH from "./shapes.json";
import KS from "./kicks-srsplus.json";
import MIDS0 from "./mids.json";
// all mid-game templates (user 2026-11-28: 途中テンプレも全て覚えさせて): the Japanese wiki list plus the Hard Drop wiki
// boards that show a T-spin (P cells = the T, gray = what is already there)
import HDMIDS from "./hd-mids.json";
// Butter v3 openers (user 2026-11-28: 開幕を乱数で選んで組めるか判断して、組めない場合組めるやつが出るまで繰り返す /
// 同じテンプレは判断せずに): at an empty board one template is picked at random from the library (both ways round),
// checked against the pieces Butter can see (the quiz builder: real SRS+ moves, hold), and the next untried one is
// taken until one can be built; Butter then builds only that one (its book) and fires its T-spins
import QUIZ from "../ai-coach/quiz/quiz-core.js";
import OPLIB from "./opener-lib.json";
import { solvePC, plan40PC } from "./pc-solver.js";
// WASM core (v5.29, user 2026-11-29: 10ppsで置けるなら置いてほしい / 思考の速度の上昇のと同じ動き): the tree search in Rust
// (tools/butter/wasm), the same moves as the JS planner, ~3x faster. Built into butter-wasm-bytes.js by build.sh.
import { BUTTER_WASM } from "./butter-wasm-bytes.js";
async function loadWasm() {
  if (globalThis.__butterWasm || globalThis.__noButterWasm || typeof WebAssembly !== "object" || !BUTTER_WASM) return;
  try { const bin = atob(BUTTER_WASM), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const { instance } = await WebAssembly.instantiate(bytes, {}); globalThis.__butterWasm = instance.exports; } catch (e) { globalThis.__butterWasmError = String(e && e.message || e); }
}
// which templates Butter uses (user 2026-11-29: オーバーフューチャーみたいな実戦向きでないものやgodspinのようなふざけたものは採用しない /
// TSTTSDをしてるか PCとってるか とかを考えてほしい): a template either fires TSD / TST (kind "t") or takes a perfect clear (kind
// "pc"); anything else, and joke or impractical setups (one-in-N draws, gimmick spins), is not used, as an opener or mid-game
const BAN = /ゴッドスピン|godspin|overfuture|オーバーフューチャー|11分の1|compromise cannon|5% cannon|claw machine|number one|upside down table|swanboat/i;
const kindOf = (o) => { const txt = (o.name || "") + " " + (o.en || ""); if (BAN.test(txt)) return null;
  if (/PC|パフェ|perfect clear/i.test(txt)) return "pc";   // DPC = TSD then a PC
  return (o.then || []).some((k) => k === "tspin2" || k === "tspin3") ? "t" : null; };
const MIDS = MIDS0.concat(HDMIDS);
// the standard Butter plays from the user's own vAR play (user 2026-11-28: これを標準butterにしてほしい): coach1-3,
// only pieces the user placed or corrected by hand. A player's own Butter (EMBED / data file) still wins.
import VB from "./vbeta-weights.json"; // Butter vβ: self-play tuned weights (v5.46)
import STD from "./standard-data.json"; // mid-game templates (from docs/counter/tetrio-spin-counter.js), Butter v3
const shapes = {}; for (const t of Object.keys(SH)) shapes[t] = SH[t].map((r) => r.map(([x, y]) => [x, y]));
const c = [[0, 0, 0, 3], [2, 0, 0, 1], [2, 2, 1, 2], [0, 2, 2, 3]];
const TABLES = { shapes, kicks: KS.kicks, ikicks: KS.i_kicks || KS.kicks, corner: [c, c, c, c] };
const W = 10;
// Player data (user: 複数インストールできて、選んだプレーヤーのデータを参考に動かして):
//  - a per-player package (made by vA-tree-player) carries its data in __VA_TREE_EMBED__ and
//    registers under its own id, so several players can be installed side by side;
//  - or player data .json files installed with this .js: the first one is used.
// input.human (CC 盤面修正, user: プレーヤーがしそうな手で一番いいもの・無理のない最適解): at most two
// keys after the piece lands (no long tuck / spin chains), so every fix is a move a player makes.
// The package never learns during play (user: 他の外部AIは学習しないように).
const EMBED = typeof __VA_TREE_EMBED__ !== "undefined" ? __VA_TREE_EMBED__ : null;
const dataOf = (files) => {
  if (EMBED && EMBED.data) return EMBED.data;
  for (const name of Object.keys(files || {})) if (/\.json$/i.test(name)) {
    try { const d = JSON.parse(new TextDecoder().decode(files[name])); if (d && d.kind === "va-tree-player" && d.options) return d; } catch {}
  }
  return EMBED ? null : STD;
};
// Three standard Butters side by side (user 2026-11-27: 別のバター v1 b2 v3):
//  v1 (va-tree) = as before; v2 (va-tree-v2) = B2B kept and all-spins as links to the T-spins (B2B 強化);
//  v3 (va-tree-v3) = v2 + mid-game T-spin templates. A player's own Butter (EMBED) is one, with its data.
// Node vs CC2 (400 rounds, 24 games): v1 4/40, v2 5-7/24, v3 4-6/24 (2026-11-27).
// B2B up to 30 (user 2026-11-28: B2B30まではためられるように): the chain keeps its value up to 30, cashed there
// take or cancel (user 2026-11-28): take what the board survives only when a burst is coming; 1-2 lines are cancelled
// (best with an all-spin); taken garbage is dug with Quads / spins
// B2B is broken only to survive or for a real REN; a T-spin that beats the REN's last hit ends the REN (user 2026-11-28)
// build on top of garbage while a B2B chain is on: height alarms 3 rows later, plain digs pay no digW (2026-11-28)
const V2 = { b2bRoom: 3, digOnlySpecial: true, b2bBreak: 600, breakSafe: 15, breakRen: 4, renSwitch: 60, tankMin: 3, tankNeed: true, cancelSpin: 60, digSpecial: 40, surgeKeep: 1, b2bCap: 1e9, spinLink: 200, tssNoDig: -60, tMiniAny: -300, spinSlot: [0, 120, 180, 220], tStack: -100, wastedI: -200, tMini2: true, renT: 150, renTPlain: -100, renHoldT: -200, coverGarb: -300 };
// tplMin .7 (user 2026-11-29 TTRM 7-3, rounds 3/6/7 lost to odd placements): with .5 the mid-game target switched every few
// pieces (Number One -> Suspension Bridge -> Albatross -> MDF -> Trinity) and left half-built shapes. Node, 4 seeds x 200 moves:
// holes 8.1 -> 6.9, TSD 16.3 -> 17.0, lines 82 -> 91
const V3 = { ...V2, tplW: 30, tplDone: 300, tplMin: 0.7 };
// roles (user 2026-11-28: v3がテンプレ v2がB2BTSD強化 v1が特になし): only v3 (and a player's own Butter) uses templates
// (openers and mid-game templates); v1 / v2 play without them
// v5.35 (user 2026-11-30: Butter vBlitz PC / Butter vBlitz wabisabi: PCをメインにやるのと B2B(tetrisとTspinのみ)):
// BLITZ_PC plays PC loops (the PC finder with the pieces in sight from a low board, a flat 4-row stack between PCs, no
// T-spin / template play); BLITZ_WS keeps B2B with Tetrises and T-spins only (other clears cost a lot)
const BLITZ_PC = { pcLoop: true, tspin: [0, -200, -200, -200], tslot: [0, 0, 0, 0], allSpin: -200, spinSlot: null, tplW: 0, tplDone: 0, b2bClear: 0, b2bBreak: 0, comboW: 0, renQuad: 0,
  height: -120, topHalf: -400, cavity: -600, overhang: -200, covered: -60, wellDepth: 0, maxWell: 0, wellColumn: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], clear: [0, -60, -40, -20, 0], clear1: 0, clear2: 0, clear3: 0, wastedT: 0, tMiniSolo: 0 };
// v5.35 (user: Ispinはする意味がない / LSTとかどうかな): no I/L/J/S/Z spins (allSpin < 0); LST stacking is its only template (midRe)
const BLITZ_WS = { ...V3, midRe: "LST", noPC: true, allSpin: -200, clear: [0, -700, -600, -500, 450], clear1: -300, clear2: -250, clear3: -200, tspin: [0, 200, 520, 700], b2bBreak: 2000, comboW: 0, renQuad: 0, tMiniSolo: -400 };
// v5.46 (user 2026-12-07: Butter vbetaとしてもう入れて公開していいや): Butter vβ = v3 with the evaluation weights tuned
// by self-play (~/Downloads/Butter-selfplay, round 89: SPSA vs the original Butter, CC1, MisaMino and Hoiko as opponents
// only; check at 1000 iters with the game's input: orig Butter 73.8%, CC1 84.4%, MisaMino 84.4%, Hoiko 87.5%; non-T spin
// + T-mini attack share kept at ~0.10). vbeta-weights.json = that run's data/best.json (also sets the danger-phase knobs).
// Same as v3 + __BUTTER_OVR = the weights (checked move for move in the tuner's harness).
// v5.47 (user 2026-12-08: 新しいチャンピオンパッチに入れておいて / ベータを上書き): vbeta-weights.json = round 103 (the champion,
// data/champ.json; it beat round 89 68.0%; check avg 72.3%: orig Butter 79.7, CC1 65.6, MisaMino 90.6, rush 57.8). Adds gWellOpen/gWellCov/offsetN.
const VBETA = { ...V3, ...VB };
const VARIANTS = EMBED ? [[EMBED.id, EMBED.label, {}, true]] : [["va-tree", "Butter v1", {}, false], ["va-tree-v2", "Butter v2", V2, false], ["va-tree-v3", "Butter v3", V3, true], ["va-tree-vbeta", "Butter vβ", VBETA, true], ["va-tree-40l", "Butter 40L", {}, false], ["va-tree-40l-pc", "Butter 40L 10PC", { pc40: true }, false], ["va-tree-blitz-pc", "Butter vBlitz PC", BLITZ_PC, true], ["va-tree-blitz-ws", "Butter vBlitz wabisabi", BLITZ_WS, true]];
if (TP.setTemplates) TP.setTemplates(MIDS.filter((m) => !BAN.test(m[0])));
// v5.31 (user 2026-11-29 coach TTR: 見えて組めるんだったら最後まで組んでほしい): mid-game templates as piece books. The tree
// only aimed at them (a bonus per cell) and switched target nearly every move, so they were never finished. Each template
// (and its mirror) becomes {h, groups: the pieces by letter (4 cells each), base: # / X cells, slot: T cells, free: cells
// that must stay open, lines}; templates whose letters can not be cut into single pieces are left out.
// v5.31 (user 2026-11-30: 40Lのみで63積みを使ってほしい): 40 LINES only, a 6-3 stack: the well in the 7th column (6 left,
// 3 right), Tetrises only (Node 6 games: 10 Tetrises a game, 108 pieces to 40 lines), no T-spins / templates / openers / perfect clears (they cost pieces and time there)
const SPRINT = { maxTail: 0, wellColumn: [-400, -400, -400, -400, -400, -400, 400, -400, -400, -400], clear: [0, -800, -700, -600, 900], height: -40, wellDepth: 180, topHalf: 0, cavity: -1000, cavitySq: -50, overhang: -400, covered: -100, tspin: [0, -300, -300, -300], tslot: [0, 0, 0, 0],
  allSpin: 0, spinSlot: null, tplW: 0, tplDone: 0, openers: null, openLive: false, b2bClear: 0, backToBack: 0, b2bStep: 0, comboW: 0, renQuad: 0, spinLink: 0, renT: 0, cancelSpin: 0, digSpecial: 0, tStack: 0, wastedT: 0, wastedI: 0, tMiniAny: 0 };
// v5.35 (user 2026-11-30: 40Lなんだから最後残り3行とかでわざわざquad組みに行かなくていい / 最後の動きが結局I頼り): with 1-4 lines left any clear
// that finishes is fine, the well column is free (input.linesLeft is set only in a real 40 LINES game). Also once the stack
// is as tall as the lines left (TTR 2026-11-30 11:46: 8 left, no I, it stacked to 19 rows; 127 pieces): pieces = cells, so
// every cell above the last line cleared is waste, clear with any piece
const SPRINT_END = { clear: [0, 900, 950, 1000, 1000], wellColumn: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], wellDepth: 0 };
const MIDBOOKS = (() => { const out = [];
  for (const [name, s] of MIDS) { if (BAN.test(name)) continue; const r0 = String(s).split("/"); if (r0.some((r) => r.length !== 10)) continue;
    for (const rr of [r0, r0.map((r) => r.split("").reverse().join(""))]) { const mir = rr !== r0, h = rr.length, ch = (x, y) => (y >= 0 && y < h && x >= 0 && x < 10 ? rr[h - 1 - y][x] : "#");
      const PMIR = { L: "J", J: "L", S: "Z", Z: "S" }, kind = (c) => (mir ? PMIR[c] || c : c);
      const slot = [], base = [], seen = new Set(), groups = []; let bad = false;
      for (let y = 0; y < h && !bad; y++) for (let x = 0; x < 10; x++) { const c = ch(x, y);
        if (c === "T") slot.push([x, y]); else if (c === "#" || c === "X") base.push([x, y]);
        else if ("IJLOSZ".includes(c) && !seen.has(x + "," + y)) { const g = [], st = [[x, y]]; seen.add(x + "," + y);
          while (st.length) { const [a, b] = st.pop(); g.push([a, b]); for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (a + dx) + "," + (b + dy); if (!seen.has(k) && ch(a + dx, b + dy) === c) { seen.add(k); st.push([a + dx, b + dy]); } } }
          if (g.length !== 4) { bad = true; break; } groups.push({ t: kind(c).toLowerCase(), c: g }); } }
      if (bad || !slot.length) continue;
      const free = new Set(); for (const [x, y] of slot) free.add(x + "," + y);
      for (const [x, y] of slot) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (ch(x + dx, y + dy) === ".") free.add((x + dx) + "," + (y + dy));
      let lines = 0; for (const y of new Set(slot.map((c) => c[1]))) { let full = true; for (let x = 0; x < 10; x++) if (ch(x, y) === ".") full = false; if (full) lines++; }
      if (lines / Math.max(1, Math.round(slot.length / 4)) < 2) continue;
      out.push({ name: name + (mir ? " (反転)" : ""), h, groups, base, slot, free: [...free].map((k) => k.split(",").map(Number)), lines }); } }
  return out; })();
for (const [ID, LABEL, EXTRA, TPLS] of VARIANTS) LocalExternalAI.register({
  id: ID, label: LABEL,
  async create(files) {
    await loadWasm();
    // a player's own Butter has no level (user: butterにレベル設定はなくしてほしい); the standard one has 4 (2026-11-23,
    // user: BUTTERの通常盤…は強さを選べるようにしてほしい): the search per move, Node per-move time on this Mac (avg / max):
    // EASY 200 (33 / 58 ms), NORMAL 400 (68 / 110 ms, vs CC1 14-9), HARD 1000 (170 / 265 ms, 20-4), MAX = until the PPS
    // time (up to 1500). Every level stops at the PPS time. The level comes with each move (input.butter).
    // search size (user 2026-11-23: CC1 に勝てるように): the game stops the search at the PPS clock and takes the best line
    // so far, so in play Butter searches up to 1500 rounds (Node vs CC1 at 4 PPS: 200 -> 9-19, 600 -> 12-10);
    // CC 盤面修正 (input.human, no clock) keeps 200
    const LEVEL = { easy: 200, normal: 400, hard: 1000, max: 1500 }, itersOf = (input) => +(globalThis.__ITERS || (!EMBED && LEVEL[input.butter]) || 1500), itersHuman = 200;
    const data = dataOf(files), opts = { ...(data ? data.options : {}), ...EXTRA, ...(globalThis.__BUTTER_OVR || {}) }; // __BUTTER_OVR: Node tests only
    // a learned dislike of dig Quads (players' data without much garbage) is dropped: digging a TL well with a Quad is right
    if (opts.kindBias && opts.kindBias.digQuad < 0) opts.kindBias = { ...opts.kindBias, digQuad: 0 };
    if (!TPLS) { delete opts.tplW; delete opts.tplDone; delete opts.tplOnly; }
    else if (!EMBED) delete opts.tplOnly;   // standard v3 aims at every template, not only the ones a player built
    // the player's own Butter plays like the player (user: 開幕テンプレが全く違う・動きが効率的すぎる): their opening
    // shapes and their spread of choices (not in CC 盤面修正, which wants the best plausible move).
    // Misdrops are not copied (user: ミスに関してはオフ状態だからいい).
    // a setup the player built both ways is offered mirrored too (user: PCOみたいに左右反転あり)
    const rev = (m) => { let r = 0; for (let x = 0; x < W; x++) if (m >> x & 1) r |= 1 << (W - 1 - x); return r; };
    const PM = { l: "j", j: "l", s: "z", z: "s" }, revBook = (b) => b && b.map((q) => ({ t: PM[q.t] || q.t, c: q.c.map(([x, k]) => [W - 1 - x, k]) }));
    const openers = TPLS && data && data.openers ? data.openers.flatMap((o) => (o.mirror ? [o, { ...o, rows: o.rows.map(rev), empty: (o.empty || []).map(rev), book: revBook(o.book) }] : [o])) : null;
    const like = data ? { openers, pickBeta: data.beta || 0, misdrop: 0 } : {};
    // opener only from an empty board until the first line clear or garbage (cells drop, or jump by more than a piece);
    // the 9-cell rows of a DT cannon must not be taken for garbage here
    let midKeep = null, midKeepOy = 0, live = false, lastCells = -1, ready = null, follow = null, keepTpl = null, v3open = null, fireLeft = 0, v3moves = null, pcChase = false, pcMoves = null, pc40Moves = null, pcFrom = null, badOpen = new Set();
    // user 2026-11-29 (開幕butterが作った穴だらけがひどい): setups drawn on top of a first-bag leftover (Dragon Special,
    // Flamingo, Dodo...) leave 4+ covered holes in the bottom row when built from an empty board; not picked as openers
    const bottomHoles = (o) => { const R = o.rows, E = o.empty || []; let h = 0; for (let x = 0; x < 10; x++) { if (R[0] >> x & 1 || (E[0] || 0) >> x & 1) continue; for (let k = 1; k < R.length; k++) if (R[k] >> x & 1) { h++; break; } } return h; };
    // DPC stays (user 2026-11-29: DPCはネタテンプレじゃないよ): TTRM 7-4 lost its 4 rounds with DPC Setups Condensed because its
    // Z tuck under the L was not matched by the game (fixed in matchCells, 8 keys), not because of the setup
    const V3LIB = TPLS && !EMBED ? OPLIB.filter((o) => bottomHoles(o) < 4 && kindOf(o)).flatMap((o) => [{ ...o, mirror: false }, { ...o, name: o.name + " (反転)", mirror: false, rows: o.rows.map(rev), empty: (o.empty || []).map(rev), book: revBook(o.book) }]) : null;
    // against an opponent only openers that fire by ~piece 10 (user 2026-11-29 TTRM: 13-piece cannons were still building with
    // 12 lines coming; rush test 4 of 30 dead after a 13-piece opener). Long ones stay for solo play / when none fits.
    const pickOpener = (input) => { const seq = [input.current, ...(input.queue || [])].filter(Boolean), tried = new Set(), all = V3LIB.filter((o) => (!opts.pcLoop || kindOf(o) === "pc") && (!opts.midRe || new RegExp(opts.midRe).test(o.name))).sort(() => Math.random() - 0.5);
      // v5.42 (user 12-01: TD系テンプレを使っていない): the TD family (TSD + TST cannons: DT砲, Loyal TD, マジックTD …, 12-13 pieces)
      // was always behind the short ones against an opponent; it goes with them now (still dropped when garbage comes, tplDanger)
      const tdLike = (o) => /TD|DT/.test(o.name) && (o.then || []).includes("tspin3");
      // the 5 rounds of the test after that still picked no TD (one in ~6 of the short list, often not buildable from the queue):
      // in about 6 of 10 games the TD family is tried first
      // v5.42 (user 12-01: 耐えるのが下手すぎる): templates are left at stack + garbage on the way >= 6 (was 8) / with the opponent's
      // threat >= 10 (was 12), the danger T-spin at 6 rows from the top (was 4). TL Butter vs Butter FT11: 11-7 against v5.41
      const td = input.opponent && Math.random() < (Number(globalThis.__TDFIRST) || 0.6) ? all.filter(tdLike) : [];
      const short = input.opponent ? all.filter((o) => (o.book || []).length <= 9 || tdLike(o)) : [], order = td.concat(short, all);
      // first one that goes in whole with the pieces in sight; if none does, one that is not stuck before they run out
      for (const strict of [true, false]) { tried.clear(); for (const o of order) { if (tried.has(o.name) || badOpen.has(o.name)) continue; tried.add(o.name); try { if (QUIZ.canBuild(o, seq, input.hold, strict)) return { rows: o.rows, empty: o.empty, book: o.book, then: o.then, then2: {}, n: 1, name: o.name, pc: kindOf(o) === "pc" }; } catch {} } }
      return null; };
    const openersNow = () => (V3LIB ? (v3open ? [v3open] : null) : like.openers);
    return {
      begin(input) {
        // v5.35 (user: butter v40Lとして保存してもいいかも): Butter 40L always plays the 40 LINES 6-3 stack (hard drops only)
        if ((ID === "va-tree-40l" || ID === "va-tree-40l-pc") && input && input.mode !== "40l") input = { ...input, mode: "40l" };
        if (/^va-tree-blitz-/.test(ID) && input && input.mode !== "blitz") input = { ...input, mode: "blitz" };
        SP.setTables(TABLES);
        const H = Math.max(40, (input.board || []).length);
        const BW = Math.max(2, Math.min(30, Number(input.width) || 10)); // v5.19: any board width
        const board = []; for (let y = 0; y < H; y++) { const row = input.board[H - 1 - y] || []; board.push(Array.from({ length: BW }, (_, x) => (row[x] ? "x" : null))); }
        // full rows at the bottom can never clear (QP fatigue after 8:00 adds them; user 2026-11-28: 2段上がっただけで動きがだいぶ崩れた):
        // the search would count them as cleared on every move, so they are taken out and the result moved back up
        let solid = 0; while (solid < H - 1 && board[H - 1].every(Boolean)) { board.pop(); board.unshift(Array(BW).fill(null)); solid++; }
        // ゴミ行の目安: 下から続く「1マスだけ空き」の行
        let g = 0; for (let y = H - 1; y >= 0; y--) { const n = board[y].filter(Boolean).length; if (n === BW - 1) g++; else break; }
        const inc = (input.incoming || []).reduce((a, n) => a + (Number(n) || 0), 0);
        // after a setup (user: 2回以上組んでる場合はどういう打ちをするか理解して塞いでいいとこを考えて): when the board
        // has one of the player's setups complete and the first clear comes, Butter goes on the way the player did
        // (opener.then, e.g. TSD then TST) and does not cover the setup's slots until those clears are done.
        { const cells = board.reduce((a, r) => a + r.filter(Boolean).length, 0), rowsB = board.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0)).reverse();
          if (!cells) { if (V3LIB && lastCells !== 0 && input.mode !== "40l") { v3open = pickOpener(input); v3moves = null; fireLeft = 0; } live = true; follow = null; ready = null; }
          else if (lastCells < 0 || cells - lastCells > 4) { live = false; follow = null; }
          else if (cells < lastCells) { const lines = Math.max(1, Math.round((lastCells + 4 - cells) / 10));
            // only the first attack from a setup is fixed (user: DT砲で確定で打つのは1回目のみ、2回目は J・Z スピンで B2B にする時もある);
            // until the second clear the kinds the player made second get a share-sized bonus (opener.then2)
            follow = !follow && live && ready && ready.then2 && Object.keys(ready.then2).length ? { bias: ready.then2 } : null;
            live = false; }
          if (live && openersNow()) ready = openersNow().find((o) => o.rows.every((m, k) => (m & ~(rowsB[k] || 0)) === 0) && (o.empty || []).every((m, k) => (m & (rowsB[k] || 0)) === 0)) || ready;
          lastCells = cells; }
        const fol = follow ? { followBias: follow.bias } : {};
        // the T-spins of a setup like a DT cannon need several turns after the drop (maxTail 5 while they are due: the rest of play keeps 3 keys after landing, user 2026-11-23: 3回まで操作許容; with 3 the DT cannon TSD is never reached, Node 2/24)
        const fol0 = live && ready && ready.then && ready.then.length ? { followKind: ready.then[0], protect: ready.empty || null } : {};
        // all the pieces the app gives (≤13) like CC1 (2026-11-23, user: CC1と同じようにしていいよ; was the 5 a player sees)
        // v3: while its opener is on, the quiz builder gives the move (the template's own pieces with real moves, then its
        // T-spins); if the board went another way, the normal search takes over
        // user 2026-11-29 (ひどい負け方した試合が複数): v3 kept building its opener with 12 lines coming (TTRM rounds 9 / 11:
        // 0 lines, dead after 18 pieces). With garbage on the way that would push the stack too high, the opener is
        // dropped and the normal search (which sees the incoming lines) plays; T-spins already due are still fired.
        // the same goes for mid-game templates (rush test: after the opener was dropped, Suspension Bridge / BT Cannon / MDF were
        // built on with 12 lines coming and 0 sent, 3 deaths of 30): no template targets on that move, only the plain search
        // v5.31 (user 2026-11-29: 相手の火力の状態を見て組むか考えてほしい): what the opponent can send soon counts with the
        // garbage already on the way: their B2B charge (released when they break it: b2b - chargeAt + chargeBase) or their
        // REN, whichever is bigger. Templates (opener, mid-game, committed ones) are left when stack + garbage on the way >= 8, or
        // stack + garbage on the way + that threat >= 12 (it may not come, so it gets more room).
        const R0 = input.rules || {}, OP = input.opponent || null;
        const oppThreat = !OP ? 0 : Math.max(R0.charging && (OP.b2b | 0) > (R0.chargeAt ?? 4) ? (OP.b2b | 0) - (R0.chargeAt ?? 4) + (R0.chargeBase ?? 3) : 0, (OP.combo | 0) >= 2 ? OP.combo | 0 : 0);
        let tplDanger = false;
        // template offset (user 2026-12-07: 開幕の相殺も視野に入れてもいいと思う / テンプレでの相殺ね): a template whose T-spin is at
        // most offsetN moves away is kept when its attack (TSS 2 / TSD 4 / TST 6) would cancel enough of the garbage on the way:
        // that attack is taken off the waiting garbage in the drop test below. Off unless offsetN is set
        let incT = inc;
        if (opts.offsetN > 0 && v3open && v3moves && v3moves.length) { const fi = v3moves.findIndex((m) => m.spin);
          if (fi >= 0 && fi < opts.offsetN) incT = Math.max(0, inc - ({ tspin1: 2, tspin2: 4, tspin3: 6 }[(v3open.then || [])[0]] || 0)); }
        if ((V3LIB || TPLS) && incT + oppThreat > 0) { let top = 0; for (let y = 0; y < H; y++) if (board[y].some(Boolean)) { top = H - y; break; }
          if (top + incT >= (Number(globalThis.__V3TH) || 6) || top + incT + oppThreat >= (Number(globalThis.__V3TH2) || 10)) { midKeep = null; tplDanger = true; if (v3open) { if (globalThis.__V3DBG) console.log("v3 opener dropped for garbage", v3open.name, top, inc); v3open = null; v3moves = null; } } }
        let fixed = null;
        // v5.37 (user: 裏DUOで PPS出してる時でも相手が死にそうなら火力を送るの止める、180で回転して耐える、quad打てる状態でも耐える):
        // reverse DUO with the partner in danger (input.holdFire, set by the game): no line clear at all while Butter's own stack is
        // not high; the piece goes where it leaves the board lowest, flattest and without holes (all SRS+ moves, 180 turns too)
        if (input.holdFire) { const bb = board.map((r) => r.map(Boolean)).reverse(), BWd = (board[0] || []).length || 10; let top = 0; for (let y = 0; y < bb.length; y++) if (bb[y].some(Boolean)) top = y + 1;
          if (top + inc < (Number(input.holdFireMax) || 14)) { try { SP.setTables(TABLES); SP.useRules({ allow180: true, slam: Number(input.gravity) >= (Number(globalThis.__SLAMG) || 0.5) }); } catch {}
            const rowsT = board.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0)), HH = rowsT.length; let best = null, bs = -1e9;
            const cur = String(input.current || "").toLowerCase(), hp = input.hold ? String(input.hold).toLowerCase() : (input.queue || [])[0] ? String(input.queue[0]).toLowerCase() : null;
            const opts2 = [[cur, false]]; if (hp && hp !== cur) opts2.push([hp, true]);
            for (const [t, uh] of opts2) { if (!t) continue; for (const p of SP.placements(rowsT, t, 4, 19, 8)) {
              const cs = TABLES.shapes[t][p.r].map(([cx, cy]) => [p.x + cx, HH - 1 - (p.y + cy)]); const nb = bb.map((r) => r.slice()); let bad = false;
              for (const [x, y] of cs) { if (!nb[y] || nb[y][x]) { bad = true; break; } nb[y][x] = true; } if (bad) continue;
              if (cs.some(([, y]) => nb[y].filter(Boolean).length >= BWd)) continue;   // it would clear a line: no attack goes out
              let holes = 0, bump = 0, mx = 0, sum = 0; const hs = []; for (let x = 0; x < BWd; x++) { let h = 0; for (let y = nb.length - 1; y >= 0; y--) if (nb[y][x]) { h = y + 1; break; } hs.push(h); mx = Math.max(mx, h); sum += h; for (let y = 0; y < h; y++) if (!nb[y][x]) holes++; }
              for (let x = 0; x < BWd - 1; x++) bump += Math.abs(hs[x] - hs[x + 1]);
              const sc = -holes * 60 - mx * 12 - sum * 2 - bump * 5; if (sc > bs) { bs = sc; best = { t, uh, cs }; } } }
            if (best) fixed = { piece: best.t, usedHold: best.uh, cells: best.cs.map(([x, y]) => [x, y + solid]), tpl: "裏DUO: 送らず耐える" }; } }
        // v5.41 (user: 相手から攻撃が来る可能性がある場合は…別の手も考えておく(tspinがあるならtspinを打つなど) / 死にそうな場合のみね): when
        // the stack + the garbage on its way + what the opponent can still send (their B2B charge / REN) reaches the danger line,
        // a T-spin the current or hold piece can do now is fired at once (it cancels the garbage and lowers the stack) instead
        // of building on; the biggest one (TST > TSD > TSS), then the lowest board after it
        if (!fixed && !input.human && !input.holdFire && input.mode !== "40l" && input.mode !== "blitz") { const bb = board.map((r) => r.map(Boolean)).reverse(), BWd = (board[0] || []).length || 10;
          let top = 0; for (let y = 0; y < bb.length; y++) if (bb[y].some(Boolean)) top = y + 1;
          const limit = Number(input.visibleHeight) || 20;
          if (top + inc + oppThreat >= limit - (Number(globalThis.__DIEMARGIN) || 6)) { try { SP.setTables(TABLES); SP.useRules({ allow180: true, slam: Number(input.gravity) >= (Number(globalThis.__SLAMG) || 0.5) }); } catch {}
            const rowsT = board.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0)), HH = rowsT.length; let best = null;
            const cur = String(input.current || "").toLowerCase(), hp = input.hold ? String(input.hold).toLowerCase() : (input.queue || [])[0] ? String(input.queue[0]).toLowerCase() : null;
            for (const [t, uh] of [[cur, false], [hp, true]]) { if (t !== "t" || (uh && cur === "t")) continue; for (const p of SP.placements(rowsT, t, 4, 19, 8)) { if (p.spin !== 2) continue;   // a full T-spin only: a mini (TSMS) sends 0 and cancels nothing (TTRM 12-01: 3-7 minis a round)
             
              const cs = TABLES.shapes[t][p.r].map(([cx, cy]) => [p.x + cx, HH - 1 - (p.y + cy)]); const nb = bb.map((r) => r.slice()); let bad = false;
              for (const [x, y] of cs) { if (!nb[y] || nb[y][x]) { bad = true; break; } nb[y][x] = true; } if (bad) continue;
              const lines = nb.filter((r) => r.filter(Boolean).length >= BWd).length; if (!lines) continue;
              const left = nb.filter((r) => r.filter(Boolean).length < BWd); let h = 0; for (let y = 0; y < left.length; y++) if (left[y].some(Boolean)) h = y + 1;
              const sc = lines * 100 - h; if (!best || sc > best.sc) best = { t, uh, cs, sc, lines }; } }
            if (best) fixed = { piece: best.t, usedHold: best.uh, cells: best.cs.map(([x, y]) => [x, y + solid]), spin: 2, tpl: "危険: T-spin " + best.lines + " で相殺" }; } }
        // perfect clears: when the room's PC sends a lot (10+, PC loops from an empty board) or after a PC opener's T-spins
        // (its third-bag PC), Butter plays a PC it can find with the pieces in sight (moves kept until they no longer fit)
        // v5.35 (user: 高重力耐性が全くない / 高重力でPCが組めなくなってる): from 0.5 G (a piece falls 4+ rows while it moves) Butter
        // plans every move as if it lands at once and slides on the stack (20G placements), for the tree and for the PC finder
        // (and searches less there: the piece lands at once and locks ~0.5 s later, user: 思考硬直で置かれてる時)
        const SLAM = Number(input.gravity) >= (Number(globalThis.__SLAMG) || 0.5);
        try { SP.useRules({ allow180: true, slam: SLAM }); } catch {}
        // 40L 10PC (user 2026-11-30: シード見ていいから40L10PCもできるようにしてほしい): the game gives the whole piece order from
        // its seed (input.seedQueue); at an empty board all the 4-row PCs left are planned as one chain (plan40PC, each PC chosen
        // so the next ones can be built too) and played move by move. Off the plan, the PC finder brings the board back to empty.
        if (opts.pc40 && input.mode === "40l" && !fixed) { const bb = board.map((r) => r.map(Boolean)).reverse();
          const seq = [input.current, ...((input.seedQueue && input.seedQueue.length ? input.seedQueue : input.queue) || [])].filter(Boolean).map((t) => String(t).toLowerCase());
          const rowsOf = (b) => b.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0));
          // the plan is looked up by the position (board, piece in hand, hold, next 3), not by a move counter: the app also asks
          // for the move after this one ahead of time (speculation), which must not move the plan on
          const keyOf = (rows, cur, hd, nx) => { let t = rows.length; while (t > 0 && !rows[t - 1]) t--; return rows.slice(0, t).join(",") + "|" + cur + "|" + (hd || "") + "|" + nx.join(""); };
          const hd0 = input.hold ? String(input.hold).toLowerCase() : null, rows0 = rowsOf(bb), here = keyOf(rows0, seq[0], hd0, seq.slice(1, 4));
          const learn = (moves) => { const map = new Map(); let rows = rows0.slice(), i = 0, hd = hd0;
            for (const m of moves) { map.set(keyOf(rows, seq[i], hd, seq.slice(i + 1, i + 4)), m);
              if (m.hold) { if (hd) { hd = seq[i]; i += 1; } else { hd = seq[i]; i += 2; } } else i += 1;
              const nr = rows.slice(); while (nr.length < 44) nr.push(0); for (const [x, y] of m.cells) nr[y] |= 1 << x; rows = nr.filter((r) => r !== (1 << BW) - 1); }
            return map; };
          const free = (m) => m.cells.every(([x, y]) => !bb[y] || !bb[y][x]), empty = !rows0.some(Boolean);
          let mv = pc40Moves && pc40Moves.get(here);
          if (mv && !free(mv)) mv = null;
          if (!mv) { try { SP.setTables(TABLES);
            if (empty) { const r = plan40PC(SP, TABLES.shapes, seq, hd0, { count: Math.max(1, Math.min(10, Math.ceil((Number(input.linesLeft) || 40) / 4))), tail: Number(globalThis.__PC40TAIL ?? 1), budget: 3e6, cap: 60000 });
              if (r && r.pcs.length) pc40Moves = learn(r.pcs.flatMap((e) => e.path)); }
            else { const r = solvePC(SP, TABLES.shapes, rows0, seq.slice(0, 14), hd0, { maxH: 6, budget: 60000 }); if (r && r.length) pc40Moves = learn(r); }
            mv = pc40Moves && pc40Moves.get(here); if (mv && !free(mv)) mv = null; } catch (e) { pc40Moves = null; } }
          if (mv) fixed = { piece: mv.t, usedHold: mv.hold, cells: mv.cells.map(([x, y]) => [x, y + solid]), tpl: "40L 10PC" }; }
        { const pcHigh = !!opts.pcLoop || (!opts.noPC && Number(input.rules && input.rules.pcAttack) >= 10);
          let top = 0; for (let y = 0; y < H; y++) if (board[y].some(Boolean)) { top = H - y; break; }
          if (top > 8) pcChase = false;
          if (V3LIB && !input.human && !tplDanger && input.mode !== "40l" && !opts.noPC && (pcHigh || pcChase) && fireLeft === 0 && top <= 6) {
            const known = [input.current, ...(input.queue || [])].filter(Boolean).map((t) => String(t).toLowerCase()), bb = board.map((r) => r.map(Boolean)).reverse();
            const free = (m) => m.cells.every(([x, y]) => !bb[y] || !bb[y][x]);
            let mv = null;
            if (pcMoves && pcMoves.length) { const m0 = pcMoves[0], inHand = m0.hold ? String(input.hold || (input.queue || [])[0] || "").toLowerCase() : String(input.current).toLowerCase();
              if (inHand === m0.t && free(m0)) mv = pcMoves.shift(); else pcMoves = null; }
            if (!mv) { try { const rows = bb.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0)); SP.setTables(TABLES);
              const r = solvePC(SP, TABLES.shapes, rows, known, input.hold ? String(input.hold).toLowerCase() : null, { maxH: 6, budget: Number(globalThis.__PCBUDGET) || 30000 });
              if (r && r.length) { pcMoves = r; mv = pcMoves.shift(); pcFrom = pcHigh ? "PCループ" : "PC締め"; } } catch {} }
            if (mv) { fixed = { piece: mv.t, usedHold: mv.hold, cells: mv.cells.map(([x, y]) => [x, y + solid]), tpl: pcFrom };
              if (!pcMoves.length) { pcMoves = null; pcChase = false; } v3open = null; v3moves = null; }
          } else pcMoves = null; }
        // v5.31: a mid-game template that the pieces in sight finish and fire (the quiz builder on this board) is committed
        // to: the search aims only at it with twice the template weight (midKeep) until it is no longer a candidate (fired,
        // or the board went another way). Playing its pieces as fixed moves (__MIDMODE "fixed") finished as many but sent
        // less (the other pieces were placed by the builder, not the search).
        // Candidates: the empty / slot cells are open, the base is there, every piece of it is either all there or all
        // missing, at least half of its cells are there, and the top stays at row 14 or lower.
        if (!fixed && input.mode !== "40l" && (V3LIB || (TPLS && opts.tplOnly && opts.tplOnly.length)) && !input.human && !tplDanger && !v3open && fireLeft === 0 && !pcChase && !opts.pcLoop && MIDBOOKS.length && !globalThis.__noMidTpl) {
          const bb = board.map((r) => r.map(Boolean)).reverse(), at = (x, y) => (y < 0 ? true : !!(bb[y] && bb[y][x]));
          let top = 0; for (let y = 0; y < bb.length; y++) if (bb[y].some(Boolean)) top = y + 1;
          if (top > 0 && top <= 12) { const known = [input.current, ...(input.queue || [])].filter(Boolean), cand = [];
            // a player's Butter aims only at the templates that player built (opts.tplOnly)
            const onlyMid = opts.tplOnly ? new Set(opts.tplOnly) : null; const midRe = opts.midRe ? new RegExp(opts.midRe) : null;
            for (const t of MIDBOOKS) if ((!onlyMid || onlyMid.has(t.name.replace(/ \(反転\)$/, ""))) && (!midRe || midRe.test(t.name))) for (let oy = 0; oy <= top && oy + t.h <= 14; oy++) {
              if (badOpen.has("途中: " + t.name)) break;
              if (t.free.some(([x, y]) => at(x, oy + y)) || t.base.some(([x, y]) => !at(x, oy + y))) continue;
              let have = t.base.length, n = t.base.length, ok = true; const miss = [];
              for (const g of t.groups) { const k = g.c.filter(([x, y]) => at(x, oy + y)).length; if (k === 4) have += 4; else if (k === 0) miss.push(g); else { ok = false; break; } n += 4; }
              if (!ok || !miss.length || miss.length > Math.min(known.length - 1, Number(globalThis.__MIDMISS) || 3) || have < n * (Number(globalThis.__MIDHAVE) || 0.7)) continue;
              cand.push({ t, oy, miss, score: t.lines * 10 + have / n - miss.length * 0.01 }); }
            cand.sort((a, b) => b.score - a.score);
            const treeMode = globalThis.__MIDMODE !== "fixed";   // Node 10 games x 100: fixed moves 485 attack / 18 done, tree target x2 531 / 17 (none 504-526)
            // kept while its T place and the cells around it stay open (pieces may fill its cells another way; the last
            // piece before the T leaves nothing missing): dropped once the T went in, or the place got covered
            if (treeMode && midKeep) { const t = MIDBOOKS.find((q) => q.name === midKeep); if (t && !t.free.some(([x, y]) => at(x, midKeepOy + y)) && !t.base.some(([x, y]) => !at(x, midKeepOy + y))) cand.length = 0; else midKeep = null; }
            for (const c of cand.slice(0, 12)) { const H2 = c.oy + c.t.h, empty = Array(H2).fill(0); for (const [x, y] of c.t.slot) empty[c.oy + y] |= 1 << x;
              const tpl = { rows: Array(Math.min(18, Math.max(H2 + 2, top + 4))).fill(0), empty, book: c.miss.map((g) => ({ t: g.t, c: g.c.map(([x, y]) => [x, y + c.oy]) })), then: ["x"], name: "途中: " + c.t.name, mid: true };
              let r = null; try { r = QUIZ.movesFrom(tpl, bb, known, input.hold); } catch {}
              if (r && r.built && r.moves.some((m) => m.spin) && treeMode) { midKeep = c.t.name; midKeepOy = c.oy; if (globalThis.__MIDDBG) globalThis.__MIDDBG({ name: c.t.name, oy: c.oy, miss: c.miss.map((g) => ({ t: g.t, c: g.c.map(([x, y]) => [x, y + c.oy]) })), slot: c.t.slot.map(([x, y]) => [x, y + c.oy]), plan: r.moves }); break; }
              if (r && r.built && r.moves.some((m) => m.spin)) { v3open = tpl; v3moves = r.moves; if (globalThis.__V3DBG) console.log("v3 mid template", tpl.name, c.oy); break; } } } }
        if (!fixed && V3LIB && !input.human && (v3open || fireLeft > 0)) {
          const known = [input.current, ...(input.queue || [])].filter(Boolean), bb = board.map((r) => r.map(Boolean)).reverse();   // board here is top row first; the quiz builder and the result cells go bottom row first
          // the line planned when the opener was picked is played as it is (re-planned only when it runs out or the
          // piece in hand is not the planned one)
          let mv = null;
          if (v3open && v3moves && v3moves.length) { const m0 = v3moves[0], inHand = m0.hold ? String(input.hold || (input.queue || [])[0] || "").toLowerCase() : String(input.current).toLowerCase();
            if (inHand === m0.t && m0.cells.every(([x, y]) => !bb[y] || !bb[y][x])) mv = v3moves.shift(); else v3moves = null; }
          if (!mv && v3open) { try { const r = QUIZ.movesFrom(v3open, bb, known, input.hold); if (r && r.moves.length) { v3moves = r.moves; mv = v3moves.shift(); } } catch {} }
          if (!mv && !v3open) { try { mv = QUIZ.fireMove(bb, known, input.hold); } catch {} }
          // a template move above the template's own rows means the board went another way (TTRM 7-4 round 8: the
          // opener stacked an L and a J up column 4 to row 10); the normal search takes over
          // a move the game can not reach (fancy spins of Mao-lstrom / WolfMoon / Intspin / Imperial Cross: not in the native
          // moves even with 8 keys after landing) used to be asked 3 times and then hard dropped where it spawned; that
          // opener is given up for this game and the normal search plays
          if (mv) { let ok = false; try { SP.setTables(TABLES); const tf = board.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0)), want = mv.cells.map(([x, y]) => x + "," + (H - 1 - y)).sort().join(" ");
              ok = SP.placements(tf, mv.t, 4, 19, 8).some((q) => TABLES.shapes[mv.t][q.r].map(([cx, cy]) => q.x + cx + "," + (q.y + cy)).sort().join(" ") === want); } catch { ok = true; }
            if (!ok) { if (globalThis.__V3DBG) console.log("v3 move not reachable", v3open && v3open.name); if (v3open) badOpen.add(v3open.name); v3open = null; v3moves = null; mv = null; fireLeft = 0; } }
          if (mv && v3open && !mv.spin && mv.cells.some(([, y]) => y >= v3open.rows.length)) { if (globalThis.__V3DBG) console.log("v3 opener above its rows", v3open.name); v3open = null; v3moves = null; mv = null; }
          if (mv) { const name = v3open ? v3open.name : null; fixed = { piece: mv.t, usedHold: mv.hold, cells: mv.cells.map(([x, y]) => [x, y + solid]), spin: mv.spin ? 2 : 0, tpl: name && name.startsWith("途中: ") ? name : "開幕: " + (name || "撃ち切り") };
            if (mv.spin) { if (v3open) { fireLeft = Math.max(0, (v3open.then || []).length - 1); if (v3open.pc) pcChase = true; v3open = null; } else fireLeft = Math.max(0, fireLeft - 1); } }
          else { if (globalThis.__V3DBG) console.log("v3 opener stops", v3open && v3open.name, QUIZ.WHY.w, known.join(""), input.hold); v3open = null; fireLeft = 0; }
        }
        // emergency fallback (2026-12-10, miss/noMove investigation): the tree search can come back with no move at
        // all (its placement generation starts from a fixed spawn that a high stack covers, or a kept template
        // target leaves the WASM search with no root move). The harness then hard-drops the piece where it spawns,
        // which is almost always worse than any legal placement. Only when the normal result is null, take the
        // best plain placement the spin planner can reach from a spawn height that is not covered (the search's
        // own spawn first, then higher), current piece first, then hold. Never used otherwise.
        const emergency = () => {
          try {
            SP.setTables(TABLES); SP.useRules({ allow180: true, slam: SLAM });
            const rowsT = board.map((r) => r.reduce((m, c, x) => (c ? m | 1 << x : m), 0)), HH = rowsT.length;
            const bb = board.map((r) => r.map(Boolean)).reverse();
            const cur = String(input.current || "").toLowerCase(), hp = input.hold ? String(input.hold).toLowerCase() : (input.queue || [])[0] ? String(input.queue[0]).toLowerCase() : null;
            for (const [t, uh] of [[cur, false], [hp, true]]) {
              if (!t || (uh && hp === cur)) continue;
              let best = null;
              for (const sy of [19, 18, 17, 16, 15, 14, 12, 10]) {
                for (const p of SP.placements(rowsT, t, 4, sy, 8)) {
                  const cs = TABLES.shapes[t][p.r].map(([cx, cy]) => [p.x + cx, HH - 1 - (p.y + cy)]);
                  const nb = bb.map((r) => r.slice()); let bad = false;
                  for (const [x, y] of cs) { if (!nb[y] || nb[y][x]) { bad = true; break; } nb[y][x] = true; }
                  if (bad) continue;
                  const lines = nb.filter((r) => r.filter(Boolean).length >= BW).length;
                  const left = nb.filter((r) => r.filter(Boolean).length < BW);
                  let holes = 0, mx = 0, sum = 0, bump = 0; const hs = [];
                  for (let x = 0; x < BW; x++) { let h = 0; for (let y = left.length - 1; y >= 0; y--) if (left[y][x]) { h = y + 1; break; } hs.push(h); mx = Math.max(mx, h); sum += h; for (let y = 0; y < h; y++) if (!left[y][x]) holes++; }
                  for (let x = 0; x < BW - 1; x++) bump += Math.abs(hs[x] - hs[x + 1]);
                  const sc = lines * 1000 - holes * 60 - mx * 12 - sum * 2 - bump * 5;
                  if (!best || sc > best.sc) best = { cs, sc, spin: p.spin | 0 };
                }
                if (best) break;
              }
              if (best) return { piece: t, usedHold: uh, cells: best.cs.map(([x, y]) => [x, y + solid]), spin: Math.max(0, Math.min(2, best.spin)), tpl: "緊急: 探索が手なし" };
            }
          } catch {}
          return null;
        };
        const job = fixed ? null : TP.create(null, { board, falling: input.current, hold: input.hold || null, queue: (input.queue || []).slice(0, 13), holdAllowed: true, b2b: Math.max(0, input.b2b | 0), combo: Math.max(0, input.combo | 0) },
          { ...opts, ...like, ...fol0, ...fol, ...(fol0.followKind || fol.followBias ? { maxTail: 5 } : {}), ...(keepTpl ? { tplKeep: keepTpl } : {}), openers: openersNow(), openLive: live && !!openersNow(), ...(midKeep && !tplDanger ? (() => { const K = Number(globalThis.__MIDK) || 2, nm = midKeep.replace(/ \(反転\)$/, ""); return { tplOnly: [nm], tplKeep: nm, tplMin: 0, tplW: (opts.tplW || 30) * K, tplDone: (opts.tplDone || 300) * K }; })() : {}),...(tplDanger ? { tplW: 0, tplDone: 0, tplKeep: null } : {}), ...(input.human ? { maxTail: 2, pickBeta: 0 } : {}), ...(input.rules || {}), ...(opts.pcLoop ? { pcAttack: Math.max(10, Number(input.rules && input.rules.pcAttack) || 0) } : {}), ...(opts.noPC ? { pcAttack: 0, pcB2B: 0 } : {}), ...(input.opponent ? { oppRoom: Math.max(0, 20 - (Number(input.opponent.height) || 0) - (Number(input.opponent.incoming) || 0)) } : {}), ...(input.mode === "40l" ? { ...SPRINT, ...(input.linesLeft > 0 && (input.linesLeft <= 4 || (() => { let t = 0; for (let y = 0; y < H; y++) if (board[y] && board[y].some(Boolean)) { t = H - y; break; } return t >= input.linesLeft; })()) ? SPRINT_END : {}), ...(globalThis.__SPRINT_OVR || {}) } : {}), slam: SLAM, holeSlot: !!globalThis.__holeSlot, holeK: Number(globalThis.__HOLEK) || 1, ms: 1e9, maxIters: input.human ? itersHuman : SLAM ? Math.min(itersOf(input), Number(globalThis.__SLAMITERS) || 400) : itersOf(input), incoming: inc, gRows: g, seed: (Date.now() & 0xffff) + 1 });
        const conv = (p) => {
          if (!p) return null;
          const cells = TABLES.shapes[p.type][p.r].map(([cx, cy]) => [p.x + cx, H - 1 - (p.y + cy) + solid]);
          return { piece: p.type, usedHold: !!p.hold, cells, spin: p.spin | 0 };
        };
        let spent = 0;
        return {
          get done() { return !job || job.done; }, get spent() { return spent; },
          step(ms = 4) { if (!job) return true; const t0 = performance.now(); const d = job.step(ms); spent += performance.now() - t0; return d; },
          stop() { if (job) job.stop(); },
          result() { if (fixed) return fixed; const r = job ? conv(job.result()) : null; if (r && job.tpl) r.tpl = job.tpl; if (r && midKeep && !fixed) r.tpl = "途中: " + midKeep; if (r && live && v3open) r.tpl = "開幕: " + v3open.name; keepTpl = job ? job.tpl || null : null; return r || emergency(); },   // tpl: the template v3 aims at (shown in vAR)
        };
      },
    };
  },
});
