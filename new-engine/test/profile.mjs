// Attack-profile summary for a MATCH_RAW file written by bench/match.mjs.
// Usage: node new-engine/test/profile.mjs <raw.json> [label]
// Prints candidate-side aggregates used by the experiment protocol:
// win rate, APP, attack composition (quad / tfull attack lines per game),
// breaks per game, break average level, topB2B, miss / noMove totals and
// msPerPiece. The win rate counts decided games only (match.mjs rules).
import fs from "node:fs";

const file = process.argv[2];
const label = process.argv[3] || file;
const res = JSON.parse(fs.readFileSync(file, "utf8"));
const cand = [], base = [];
let win = 0, decided = 0;
for (const { candIsA, winner, A, B } of res) {
  const c = candIsA ? A : B, b = candIsA ? B : A;
  cand.push(c); base.push(b);
  if (winner === "A" || winner === "B") { decided++; if ((winner === "A") === candIsA) win++; }
}
const avg = (list, f) => list.length ? list.reduce((a, s) => a + f(s), 0) / list.length : 0;
function prof(list) {
  const br = list.flatMap((s) => s.breaks || []);
  return {
    app: +avg(list, (s) => s.app).toFixed(3),
    quadPerGame: +avg(list, (s) => (s.cat && s.cat.quad) || 0).toFixed(1),
    tfullPerGame: +avg(list, (s) => (s.cat && s.cat.tfull) || 0).toFixed(1),
    piecesPerGame: +avg(list, (s) => s.pieces).toFixed(1),
    topB2B: +avg(list, (s) => s.topB2B).toFixed(2),
    breaksPerGame: +(br.length / Math.max(1, list.length)).toFixed(2),
    breakAvgLevel: br.length ? +avg(br, (x) => x.lvl).toFixed(2) : null,
    miss: list.reduce((a, s) => a + (s.miss || 0), 0),
    noMove: list.reduce((a, s) => a + (s.noMove || 0), 0),
    msPerPiece: +avg(list, (s) => s.msPerPiece).toFixed(1),
  };
}
console.log(JSON.stringify({
  label, games: res.length, decided,
  candidateWinRate: decided ? +(win / decided).toFixed(3) : null,
  candidate: prof(cand), baseline: prof(base),
}, null, 1));
