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

## Self-tune run 1 (run 50228175728, 2026-12-18, 8 rounds, vs Butter vβ lab main, ITERS 400, 200 games per speed on seeds 1-100)
| Round | 確認した案 | 4 PPS | 2 PPS | |
|---|---|---|---|---|
| 1 | r1c0 (renSwitch 52, breakSafe 20) | 50.0% | 50.0% | チャンピオン |
| 2 | r2c0 | 46.0% | 53.6% | |
| 3 | r3c3 | 47.5% | 54.0% | |
| 4 | r4c2 | 52.0% | 50.0% | |
| 5 | r5c2 | 53.0% | 49.0% | |
| 6 | r6c3 | 52.0% | 48.0% | |
| 7 | r7c1 (+ comboW 114, clear1 -113) | 53.5% (107-93) | 60.1% (119-79) | チャンピオン |
| 8 | (52.5% 以上の案なし) | | | |

The champion was picked 8 times on the same 200 games, so run 2 (icly/state.json) first plays it again on fresh seeds.
Note (2026-12-24): tetrio-hub-src main got a Butter update (its PR #46) that this lab copy does not have yet; numbers here are
against the lab's vβ.
