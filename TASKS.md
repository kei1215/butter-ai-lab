# Tasks

## 0. Owner's B2B rule (2026-12-09, this wins over everything below)

- **Keep charging B2B until breaking is truly unavoidable** ("どうしても切らなきゃいけないってなるまで").
  Even when the chain is 4+ (a break would surge), do not break while there is room.
- **Never cash the chain because the opponent looks killable** ("倒せそうだからっていうので送るのやめてほしい").
  Today Butter does this: `oppRoom` (rows the opponent can still take) makes a kill-sized surge free / rewarded.
- Charging until danger is fine ("危険になるまでB2Bをずっとためててもいい"). If Butter ever cashes on purpose, only with a
  very large chain (20-30), never at small levels.
- Judge by the bench as usual (win rate > 55% over 100+ seeds), and report the break-level / break-height numbers.

Starting point already in the code (all **off by default**, so the default build plays exactly like the baseline;
JS and WASM checked to give the same moves):

| Weight | What it does |
|---|---|
| `cashAt` | When set, the "cash because it kills" rule (`oppRoom`) is replaced by "cash only from `cashAt` B2B". `cashAt: 999` = never cash on purpose, break only in danger (`breakSafe`). |
| `breakLow` | Extra break cost when the chain is too short to surge (B2B <= `chargeAt`). |
| `breakSingle` | Extra break cost when the break is a single-line clear. |
| `breakEase` | From this height (stack + waiting garbage) the break cost fades to 0 at `breakSafe`, instead of one step. |

Try them with `TREE_A='{"cashAt":999,"b2bBreak":3000}' node bench/match.mjs 100`. The tuned `b2bBreak` today is about 368
and `breakSafe` about 19 rows. Better ways are welcome; only the result counts.

## 1. B2B: charging and breaking (owner, 2026-12-09: "B2Bの切り方もため方も下手")

Measured on Butter's own games (Butter vs Cold Clear 1 / MisaMino / Butter, 6 games each, plus ~280 games from helpers):

- **Breaks too early.** 40-50% of Butter's B2B breaks happen at B2B 1-3. Under these rules a break at 4+ releases a surge
  (`b2b - chargeAt + chargeBase` extra lines); a break at 1-3 releases nothing and throws the chain away.
- **Breaks with a single.** 70-80% of breaks are single-line clears. When a break is needed (or a surge is cashed), clearing
  more lines at once (or a Quad, which keeps B2B) is better.
- **Breaks are forced, not chosen.** Only ~25% of breaks happen with the stack at 6 rows or lower. Most come after garbage
  raised the board and Butter had to dig with plain clears. Charging should leave enough room to dig with spins / Quads.
- Most breaks happen exactly at level 4, the smallest level that surges: Butter rarely charges further.
- Against Cold Clear 1, Butter reaches a higher top B2B (7.3 vs 5.8 average) but has lower attack per piece (0.88 vs 0.98).

Where it is decided:
- `expand` in `ai-tree-planner.js` (and `tree.rs` around the `B2B_BREAK` block): `b2bBreak` is one flat penalty for any
  break (level 1 or 9 cost the same); `breakSafe` (~19 rows in the tuned weights) is the height where breaking becomes free.
- `boardValue`: `backToBack`, `b2bStep`, `surgeKeep`, `b2bRoom` (the value of a kept chain).

Ideas (not required to follow): a break penalty that depends on the level (large at 1-3, small once the surge is worth
sending), a bonus for breaking with 2-3 lines instead of 1, keeping more height margin while a chain is on.

## 2. Bad terrain from charging and T-spin setups (owner, 2026-12-09)

"場合によっては地形を悪くするB2Bのため方をしてる / TSDとかも地形が悪くなるものをしてる / 穴を埋めてもspin後に回収できてるならいい"

- Sometimes Butter keeps B2B (or builds a TSD) in a way that leaves the board worse.
- Covering a hole is fine **if the spin clears it afterwards**. Judge the setup by the board **after** the spin: holes,
  overhangs or a jagged surface that are still there after the T-spin are the problem.
- So: penalise a spin setup / chain-keeping move by what remains after the planned spin, not by the temporary cover.

## Owner rules for Butter (keep these)

- No B2B cap. Break only when it is truly unavoidable (see 0). Never cash just because the opponent looks killable.
- At least 5 PPS in the game: the search stops at the PPS clock.
- Butter may read up to 13 NEXT pieces.
- The solo terrain is good; keep it while fixing B2B.
