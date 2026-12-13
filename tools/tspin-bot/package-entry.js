// T-spin Keeper (2026-12-13, user: TSTとTSDのみ / できるだけ遠くをみて / Tspinを維持しまくる 掘る時はゴミのみquad / 切るのは禁止):
// an outside-AI package like Butter (LocalExternalAI.register), a different bot. The search is in core.js.
// Openers: the T-spin templates of the opener library (TSD / TST only, no perfect-clear ones) that the pieces in sight can
// build; their pieces are worth a bonus in the search, which then builds them and fires the T-spins itself.
// For offline / local play (QP OFFLINE, local AI rooms); nothing here sends input to an online game.
import { search, setTables, DEFAULTS, W, cellsOf } from "./core.js";
import SH from "../butter/shapes.json";
import KS from "../butter/kicks-srsplus.json";
import QUIZ from "../ai-coach/quiz/quiz-core.js";
import OPLIB from "../butter/opener-lib.json";
import { fitShape } from "./mid-templates.js";

const shapes = {}; for (const t of Object.keys(SH)) shapes[t] = SH[t].map((r) => r.map(([x, y]) => [x, y]));
const c = [[0, 0, 0, 3], [2, 0, 0, 1], [2, 2, 1, 2], [0, 2, 2, 3]];
const TABLES = { shapes, kicks: KS.kicks, ikicks: KS.i_kicks || KS.kicks, corner: [c, c, c, c] };
const BAN = /ゴッドスピン|godspin|overfuture|オーバーフューチャー|11分の1|compromise cannon|5% cannon|claw machine|number one|upside down table|swanboat|PC|パフェ|perfect clear/i;
const rev = (m) => { let r = 0; for (let x = 0; x < W; x++) if (m >> x & 1) r |= 1 << (W - 1 - x); return r; };
const PM = { l: "j", j: "l", s: "z", z: "s" };
// openers that fire only TSD / TST, both ways round
const OPENERS = OPLIB.filter((o) => !BAN.test((o.name || "") + " " + (o.en || "")) && (o.then || []).length && (o.then || []).every((k) => k === "tspin2" || k === "tspin3") && (o.book || []).length
  // a book that places a T itself puts it down flat (no TSD / TST): out under the user's rule (TSDまたはTSTを作れないTを作った時点でアウト)
  && !o.book.some((q) => q.t === "t"))
  .flatMap((o) => [o, { ...o, name: o.name + " (反転)", rows: o.rows.map(rev), empty: (o.empty || []).map(rev), book: o.book.map((q) => ({ t: PM[q.t] || q.t, c: q.c.map(([x, k]) => [W - 1 - x, k]) })) }]);

const clock = typeof performance !== "undefined" ? performance.now.bind(performance) : Date.now;
LocalExternalAI.register({
  id: "tspin-keeper", label: "T-spin Keeper (TSD/TST)",
  async create() {
    setTables(TABLES);
    const opts = { ...(globalThis.__BUTTER_OVR || {}) };   // Node tests: weights / beam widths / work budget
    let expect = null, g = 0, tplLeft = null, tplName = null, lastCells = -1, lastMid = null;
    const pickOpener = (seq, hold) => {
      const order = OPENERS.slice().sort(() => Math.random() - 0.5);
      for (const o of order) { try { if (QUIZ.canBuild(o, seq, hold, true)) return o; } catch {} }
      return null;
    };
    return {
      begin(input) {
        setTables(TABLES);
        const H = Math.max(40, (input.board || []).length);
        const rows = []; for (let y = 0; y < H; y++) { const row = input.board[H - 1 - y] || []; let m = 0; for (let x = 0; x < W; x++) if (row[x]) m |= 1 << x; rows.push(m); }
        const cells = rows.reduce((a, m) => a + (m ? m.toString(2).split("1").length - 1 : 0), 0);
        // garbage rows: the board is the one expected after the last move pushed up by k new rows at the bottom
        let k = -1;
        if (expect && expect.length === H) for (let s = 0; s <= 20; s++) { let ok = true; for (let y = 0; y + s < H && ok; y++) if (rows[y] !== expect[y + s]) ok = false; if (ok) { k = s; break; } }
        if (k >= 0) g += k; else { g = 0; for (let y = H - 1; y >= 0 && rows[y] && (rows[y] ^ ((1 << W) - 1)) && !((rows[y] ^ ((1 << W) - 1)) & ((rows[y] ^ ((1 << W) - 1)) - 1)); y--) g++; }
        // an empty board: a new game, pick an opener the pieces in sight can build
        const queue = (input.queue || []).map((t) => String(t).toLowerCase());
        const cur = String(input.current).toLowerCase(), hold = input.hold ? String(input.hold).toLowerCase() : null;
        if (!cells) { g = 0; tplLeft = null; tplName = null; const o = opts.noTpl ? null : pickOpener([cur, ...queue], hold);
          if (o) { tplName = o.name; tplLeft = o.book.map((q) => ({ t: q.t, cells: new Set(q.c.map(([x, kk]) => (H - 1 - kk) * W + x)) })); } }
        // the template is left when garbage comes or it stops matching (a piece of it was put elsewhere)
        if (tplLeft && (g > 0 || (lastCells >= 0 && cells < lastCells))) { tplLeft = null; tplName = null; }
        if (tplLeft) tplLeft = tplLeft.filter((m) => ![...m.cells].every((kk) => rows[Math.floor(kk / W)] >> (kk % W) & 1));
        if (tplLeft && !tplLeft.length) tplLeft = null;
        lastCells = cells;
        // no opener in progress: the mid-game template whose shape fits the board now (refitted every move, the last one preferred)
        let midName = null, shape = null;
        // off by default: on the bot's own solo games (12 seeds) it made the games shorter, see the report of 2026-12-13
        if (!tplLeft && opts.mid && cells) {
          const f = fitShape(rows.slice().reverse(), { maxTop: opts.midTop || 16, minFrac: opts.midFrac == null ? 0.5 : opts.midFrac, maxMiss: opts.midMiss || 8, prefer: lastMid });
          if (f) { midName = f.name; shape = { fill: new Set(f.fill.map(([x, yb]) => (H - 1 - yb) * W + x)), keep: new Set((opts.midKeepAll ? f.keep : f.keepT).map(([x, yb]) => (H - 1 - yb) * W + x)) }; }
        }
        lastMid = midName;
        const inc = (input.incoming || []).reduce((a, n) => a + (Number(n) || 0), 0);
        const state = { rows, cur, hold, queue, b2b: Number(input.b2b) || 0, combo: Number(input.combo) || 0, incoming: inc, g: Math.min(g, H), tpl: tplLeft, shape, holdAllowed: input.holdAllowed !== false };
        const out = {}, gen = search(state, opts, out);
        let done = false, result = null;
        const finish = () => {
          const b = out.best; if (!b) return null;
          const cs = cellsOf(b.type, b.p);
          // the board after this move, to tell the garbage rows next time
          const nr = rows.slice(); for (const [x, y] of cs) if (y >= 0) nr[y] |= 1 << x;
          const kept = nr.filter((m) => m !== (1 << W) - 1), cleared = nr.length - kept.length; while (kept.length < H) kept.unshift(0);
          let gl = 0; for (let y = H - g; y < H; y++) if (nr[y] === (1 << W) - 1) gl++;
          expect = kept; g = Math.max(0, g - gl);
          return { piece: b.type, usedHold: !!b.held, cells: cs.map(([x, y]) => [x, H - 1 - y]), spin: b.spin | 0, tpl: tplName ? "テンプレ: " + tplName : midName ? "途中: " + midName : undefined,
            info: { depth: out.depth, width: out.width, work: out.work, cleared, g: state.g, value: Math.round(out.value) } };
        };
        return {
          step(ms = 4) { if (done) return true; const t0 = clock(); for (let i = 0; ; i++) { const r = gen.next(); if (r.done) { done = true; break; } if ((i & 15) === 15 && clock() - t0 >= ms) break; } return done; },
          result() { if (result) return result; result = finish(); done = true; return result; },
        };
      },
    };
  },
});
