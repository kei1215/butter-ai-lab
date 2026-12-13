# ICLY Butter (2026-12-13, user: ICLYの特徴をメインにしたbutterも作ってほしい)

- `fit-l2.json`: Butter vβ's evaluation weights fitted to ICLY's own placements (15 TETRA LEAGUE matches, 16,459 pieces;
  softmax ranking over every placement, an L2 pull back to vβ). vβ's first choice matched ICLY 61.4%, the fitted one 62.6%
  (held-out rounds). Made with `tools/icly/fit-icly.mjs`; candidates with `tools/icly/make-candidate.mjs` (REN value not raised:
  ICLY makes REN 4+ 0.89 times per 100 pieces, Butter 2.6).
- `candidates.json`: TREE_A overrides on Butter vβ. fitN = N% of the way to the fitted weights; -cash = `cashAt 999`
  (keep B2B, ICLY rarely breaks it with plain clears); traits = cashAt 999 + tankMin 3 + comboW 64; cash-only = the control.
- `.github/workflows/icly-tune.yml` plays them against Butter vβ at 4 PPS and 2 PPS (40 games each), confirms the best two at
  200 games per speed, and writes the table to the run's summary. A new round = push a new candidates.json.
