# butter-ai-lab

Butter is a Tetris-style versus AI (TETRA LEAGUE rules: 10x40 board, SRS+, 7-bag, B2B charging / surge, garbage).
This repository is a lab copy of Butter's source so other AIs and people can work on making it stronger.
Owner: kei1215. Work here is reviewed by the owner and ported back to the main (private) project by hand.

日本語の説明は下にあります。

## Layout

| Path | What |
|---|---|
| `tools/patch/ai-src/engine/ai-tree-planner.js` | The search (a Cold Clear 1 style tree) and the evaluation: `boardValue` (the board at a leaf) and the per-move reward in `expand` (attack, B2B, breaking B2B, digging, tanking). `DEFAULTS` holds the weights. |
| `tools/butter/wasm/src/tree.rs` | The same search in Rust (WASM). **The package uses this one when WASM is available.** It must give the same moves as the JS (same random draws, same float order). Weight slots: `mod p` in `tree.rs` and `WP` in `ai-tree-planner.js`. |
| `tools/patch/ai-src/engine/ai-spin-planner.js` | Piece placement / spin detection / attack table helpers used by the tree. |
| `tools/butter/package-entry.js` | The package: picks the variant, the tuned weights, openers, mid-game templates, 40-line PC solver. |
| `tools/butter/*.json` | Opener book, mid-game shapes, tuned weights (`vbeta-weights.json`). |
| `bench/vs.mjs` | Versus harness (Butter vs Butter on a TETR.IO-rules engine, garbage exchanged). Prebuilt bundle; see `THIRD_PARTY.md`. |
| `bench/room.json` | The room rules used for the games (TETRA LEAGUE options only, no player data). |
| `bench/baseline.js` | The Butter build to beat (the owner's current version). Do not edit. |
| `bench/match.mjs` | Candidate (`dist/butter.js`) vs baseline, every seed played twice with the sides swapped. |
| `bench/ttrm.mjs` | One Butter vs Butter game (default Butter v3 vs Butter vβ from `baseline.js`) written as a TETR.IO replay (`.ttrm`), for replay viewers and analysis tools. `bench/ttrm-check.mjs` replays the file with the bench engine and checks it ends the same way. |

## Run

Needs Node 20+. Rust (`rustup target add wasm32-unknown-unknown`) is needed only when you change `tree.rs`.

```sh
npm install
sh build.sh                 # -> dist/butter.js (rebuilds the WASM too when cargo is installed)
node bench/match.mjs 20     # 20 seeds x 2 = 40 games, prints the win rate and B2B numbers
```

- `ITERS=400` search per move (the game uses about 1000; 400 is faster for testing), `PPS=4`.
- `TREE_A='{"b2bBreak":3000}'` tries weight changes on the candidate without code changes.
- `TREE_A='{"noWasm":1}'` makes the candidate use the JS search (to test a JS-only change before porting it to Rust).
- Same build vs same build gives mirror games (draws). That is expected.

## Rules for changes

1. Make Butter stronger in versus. Judge by `bench/match.mjs` with at least 100 seeds (200 games), win rate > 55%.
2. Keep JS (`ai-tree-planner.js`) and Rust (`tree.rs`) the same. A change in one is a change in both.
3. Speed: Butter must place at **5 PPS or faster** in the game. Do not make the search much slower per iteration.
4. Do not copy code from other Tetris AIs (Cold Clear, MisaMino, etc.) or from the TETR.IO client. Ideas are fine; write your own code.
5. B2B has no cap. Butter keeps charging and breaks only when it truly has to (see `TASKS.md` section 0).
6. Keep the good things: the solo terrain (flat, clean stacks) is liked by the owner; do not trade it away.
7. Explain each change with a comment saying why (`// <date> (<reason>)`), like the existing code.

Send work as a pull request with the bench numbers (before / after) in the description.

## How work and data move (all through GitHub)

Everything goes through this repository. No files by chat, upload or mail.

- **Reports / analyses / problem definitions** → a Markdown file in `reports/` named `YYYY-MM-DD-<topic>-<who>.md`, by pull request.
- **Bench results** → in the pull request description (before / after, same format as `reports/2026-12-09-problem-definition-muse.md` asks),
  and the raw `node bench/match.mjs` JSON in `reports/` if it is long.
- **Code changes** → a pull request from a branch (`<who>/<topic>`), one idea per pull request.
- **Questions to the owner** → a GitHub issue.
- The owner (kei1215) and Claude Code read and answer only here.

---

## 日本語

Butter は TETR.IO のテトラリーグのルールで戦う AI です。このリポジトリは、ほかの AI や人が Butter を強くするための作業場です。
ここでの変更は、オーナー(kei1215)が確認してから、本体のリポジトリに手で取り込みます。

- 直してほしいこと: `TASKS.md`
- 動かし方: 上の「Run」。`node bench/match.mjs 20` で、今の Butter(baseline)と勝率・B2B の数字を比べます。
- やり取りはすべて GitHub で行います(報告は `reports/`、変更は PR、質問は Issue)。チャットやアップロードでは受け渡ししません。
- 決まり: 上の「Rules for changes」(JS と Rust を同じにする、5 PPS 以上、ほかの AI や TETR.IO のコードを写さない、B2B に上限なし)。
