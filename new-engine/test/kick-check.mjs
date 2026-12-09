// Exhaustively compare the engine's SRS+ kick tables against the ones in
// bench/vs.mjs (the "SRS+" kickset), converting y-down -> y-up.
import fs from "node:fs";
import { KICKS, I_KICKS } from "../src/pieces.js";

const src = fs.readFileSync(new URL("../../bench/vs.mjs", import.meta.url), "utf8");
const start = src.indexOf("var kicks = ") + "var kicks = ".length;
let depth = 0, end = -1;
for (let i = start; i < src.length; i++) {
  if (src[i] === "{") depth++;
  else if (src[i] === "}") { depth--; if (depth === 0) { end = i + 1; break; } }
}
const kicks = eval("(" + src.slice(start, end) + ")");
const srs = kicks["SRS+"];
const conv = (t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map(([x, y]) => [x, -y])]));
const mine = { kicks: conv(KICKS), i_kicks: conv(I_KICKS) };
let bad = 0;
for (const tab of ["kicks", "i_kicks"]) {
  const keys = new Set([...Object.keys(srs[tab] || {}), ...Object.keys(mine[tab] || {})]);
  for (const kk of keys) {
    const a = JSON.stringify(srs[tab]?.[kk] ?? null), b = JSON.stringify(mine[tab]?.[kk] ?? null);
    if (a !== b) { bad++; console.log("DIFF", tab, kk, "game", a, "mine", b); }
  }
}
console.log(bad ? bad + " kick diffs" : "kick tables identical (SRS+)");
