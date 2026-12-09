// Verify SHAPES against the rotation matrices the bench harness uses
// (extracted from bench/vs.mjs tetromino data, converted: harness cells are
// [x, yDown] in rows space; ours are [x, yUp] -> compare (x, -y) as sets).
import { SHAPES } from "../src/pieces.js";

const HARNESS = {
  t: [[[1, 0], [0, 1], [1, 1], [2, 1]], [[2, 1], [1, 0], [1, 1], [1, 2]], [[1, 2], [2, 1], [1, 1], [0, 1]], [[0, 1], [1, 2], [1, 1], [1, 0]]],
  s: [[[1, 0], [2, 0], [0, 1], [1, 1]], [[2, 1], [2, 2], [1, 0], [1, 1]], [[1, 2], [0, 2], [2, 1], [1, 1]], [[0, 1], [0, 0], [1, 2], [1, 1]]],
  z: [[[0, 0], [1, 0], [1, 1], [2, 1]], [[2, 0], [2, 1], [1, 1], [1, 2]], [[2, 2], [1, 2], [1, 1], [0, 1]], [[0, 2], [0, 1], [1, 1], [1, 0]]],
  l: [[[2, 0], [0, 1], [1, 1], [2, 1]], [[2, 2], [1, 0], [1, 1], [1, 2]], [[0, 2], [2, 1], [1, 1], [0, 1]], [[0, 0], [1, 2], [1, 1], [1, 0]]],
  j: [[[0, 0], [0, 1], [1, 1], [2, 1]], [[2, 0], [1, 0], [1, 1], [1, 2]], [[2, 2], [2, 1], [1, 1], [0, 1]], [[0, 2], [1, 2], [1, 1], [1, 0]]],
  i: [[[0, 1], [1, 1], [2, 1], [3, 1]], [[2, 0], [2, 1], [2, 2], [2, 3]], [[3, 2], [2, 2], [1, 2], [0, 2]], [[1, 3], [1, 2], [1, 1], [1, 0]]],
  o: [[[0, 0], [1, 0], [0, 1], [1, 1]], [[1, 0], [1, 1], [0, 0], [0, 1]], [[1, 1], [0, 1], [1, 0], [0, 0]], [[0, 1], [0, 0], [1, 0], [1, 1]]],
};

const key = (cells) => cells.map((c) => c.join(",")).sort().join(";");
let fail = 0;
for (const p of Object.keys(HARNESS)) {
  for (let r = 0; r < 4; r++) {
    const mine = SHAPES[p][r].map(([x, y]) => [x, -y]);
    if (key(mine) !== key(HARNESS[p][r])) {
      console.error("MISMATCH", p, r, "mine", key(mine), "harness", key(HARNESS[p][r]));
      fail++;
    }
  }
}
console.log(fail === 0 ? "shapes OK (28 states)" : `${fail} mismatches`);
process.exit(fail ? 1 : 0);
