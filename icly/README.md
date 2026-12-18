# ICLY Butter (2026-12-13, user: ICLYの特徴をメインにしたbutterも作ってほしい)

- `fit-l2.json`: Butter vβ's evaluation weights fitted to ICLY's own placements (15 TETRA LEAGUE matches, 16,459 pieces;
  softmax ranking over every placement, an L2 pull back to vβ). vβ's first choice matched ICLY 61.4%, the fitted one 62.6%
  (held-out rounds). Made with `tools/icly/fit-icly.mjs`; candidates with `tools/icly/make-candidate.mjs` (REN value not raised:
  ICLY makes REN 4+ 0.89 times per 100 pieces, Butter 2.6).
- `candidates.json`: TREE_A overrides on Butter vβ. fitN = N% of the way to the fitted weights; -cash = `cashAt 999`
  (keep B2B, ICLY rarely breaks it with plain clears); traits = cashAt 999 + tankMin 3 + comboW 64; cash-only = the control.
- `.github/workflows/icly-tune.yml` plays them against Butter vβ at 4 PPS and 2 PPS (40 games each), confirms the best two at
  200 games per speed, and writes the table to the run's summary. A new round = push a new candidates.json.

## Round 1 result (run 49154202115, vs Butter vβ main, ITERS 400)
| 案 | 4 PPS 40局 | 2 PPS 40局 | 200局確認 |
|---|---|---|---|
| fit100 | 60.0% | 30.0% | - |
| fit100-cash | 55.0% | 30.0% | - |
| fit50 | 27.5% | 42.5% | - |
| fit50-cash | 30.0% | 47.5% | - |
| fit25-cash | 50.0% | 40.0% | - |
| traits | 67.5% | 55.6% | 4 PPS 43.5% (87-113), 2 PPS 56.1% (110-86) |
| cash-only | 63.9% | 70.6% | (対照) |

Weights fitted to ICLY's placements lose at 2 PPS. From 2026-12-18 the habit knobs are tuned by themselves round after round:
`.github/workflows/icly-self-tune.yml` + `tools/icly/tune-round.mjs` (start = traits).
