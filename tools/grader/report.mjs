// 2026-12-12 (user: Butterの悪手を自分で採点するツール)
// Summary of the grader's output (tools/grader/grade.mjs): per player, how many moves fall in each grade, an accuracy
// figure, and the worst moves drawn as boards (played move "P", the deeper search's move "B", both "*").
// Short enough to read without opening the large .jsonl: this is what a person or an AI reads to see what to fix.
//
// Usage: node tools/grader/report.mjs graded.jsonl [--top 10] [--out report.md]
import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2), opt = { top: 10, out: null }, files = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith("--")) opt[args[i].slice(2)] = args[++i]; else files.push(args[i]); }
const rows = files.flatMap((f) => fs.readFileSync(f, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)));

// grades by the deeper search's value lost against its best move (Butter's value units; a well-built T-spin
// double is worth ~1000, one covered hole ~200-300). Moves equal to the best are "Best". The limits were set on 3 games
// (3099 moves, 2026-12-12): half the moves are Best, a Blunder is about 1 move in 20.
export const GRADES = [["Best", 0], ["Excellent", 200], ["Good", 1000], ["Inaccuracy", 2500], ["Mistake", 5000], ["Blunder", Infinity]];
export const gradeOf = (p) => (p.loss == null ? "Unknown" : p.rank === 1 || p.loss <= 0 ? "Best" : GRADES.find(([, t]) => p.loss < t)[0]);

const fmt = [];
const by = new Map();
for (const p of rows) { const k = `${p.file} / ${p.name}`; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
fmt.push(`# Butter move grades\n\nFiles: ${[...new Set(rows.map((p) => p.file))].join(", ")}\n`);
fmt.push(`| Player | Moves | Book | ${GRADES.map(([g]) => g).join(" | ")} | Unknown | Accuracy |`);
fmt.push(`|---|---|---|${GRADES.map(() => "---").join("|")}|---|---|`);
for (const [k, list] of by) {
  const graded = list.filter((p) => !p.book), c = {};
  for (const p of graded) c[gradeOf(p)] = (c[gradeOf(p)] || 0) + 1;
  // accuracy: share of moves within "Good" (no Inaccuracy or worse), a rough figure to compare games and versions
  const ok = graded.filter((p) => p.loss != null && p.loss < 1000).length, known = graded.filter((p) => p.loss != null).length;
  fmt.push(`| ${k} | ${list.length} | ${list.length - graded.length} | ${GRADES.map(([g]) => c[g] || 0).join(" | ")} | ${c.Unknown || 0} | ${known ? (100 * ok / known).toFixed(1) : "-"}% |`);
}
const keyCells = (k) => new Set(k.split(";"));
function board(p) {
  const P = new Set(p.played.cells.map(([x, y]) => x + "," + y)), B = p.best ? keyCells(p.best.k) : new Set();
  let top = 0;
  for (let y = 0; y < 40; y++) if (p.input.board[y].some(Boolean)) top = y + 1;
  for (const c of [...P, ...B]) top = Math.max(top, Number(c.split(",")[1]) + 1);
  const lines = [];
  for (let y = Math.min(39, top); y >= 0; y--) lines.push(Array.from({ length: 10 }, (_, x) => {
    const c = x + "," + y, a = P.has(c), b = B.has(c);
    return a && b ? "*" : a ? "P" : b ? "B" : p.input.board[y][x] ? "#" : ".";
  }).join(""));
  return lines.join("\n");
}
const worst = rows.filter((p) => !p.book && p.loss != null).sort((a, b) => b.loss - a.loss).slice(0, Number(opt.top));
fmt.push(`\n## Worst ${worst.length} moves\n`);
for (const p of worst) {
  fmt.push(`### ${p.name} piece ${p.n + 1} (frame ${p.frame}, ${(p.frame / 60).toFixed(1)} s): ${gradeOf(p)}, lost ${p.loss}`);
  fmt.push(`Piece ${p.input.current}${p.input.hold ? ", hold " + p.input.hold : ""}, next ${p.input.queue.slice(0, 5).join("")}, B2B ${p.input.b2b}, ` +
    `garbage waiting ${p.pending}. Played${p.played.hold ? " (after hold)" : ""}: P, rank ${p.rank}. Deeper search${p.best.hold ? " (after hold)" : ""}: B.\n`);
  fmt.push("```\n" + board(p) + "\n```\n");
}
const text = fmt.join("\n") + "\n";
if (opt.out) fs.writeFileSync(path.resolve(opt.out), text); else process.stdout.write(text);
