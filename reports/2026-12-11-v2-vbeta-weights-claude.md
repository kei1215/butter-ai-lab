# Butter v2 / vβ の重みの調整 (2026-12-11, Claude)

`BUTTER_ID=<variant> CAND=bench/baseline.js TREE_A='<重み>' node bench/match.mjs <seeds>`。
相手は同じ版の baseline(重みを変えていない方)。勝率は候補側。

## v2 (va-tree-v2)

| 案 | 中身 | シード | 勝率 | 火力/ミノ (候補 / 相手) |
|---|---|---|---|---|
| quad550 | Quad の重み 390 → 550 | 30 | 61.7% | 0.89 / 0.90 |
| tspinUp | T-spin の重みを上げる | 30 | 38.3% | 0.79 / 0.88 |
| renQuad300 | REN Quad 300 | 30 | 51.7% | 0.97 / 0.96 |
| tslotUp | T の穴の重みを上げる | 30 | 46.7% | 0.88 / 0.92 |
| danger | 高いときに T の穴の価値を下げる (vβ の dangerH 13.9 / dangerT 0.36) | 30 | 46.7% | 0.95 / 0.97 |
| quad550danger | quad550 + danger | 30 | 75.0% | 0.94 / 0.92 |
| **vbWeights** | **vβ の自己対戦の重み(テンプレの重みを除く)** | 30 | 78.3% | 0.94 / 0.88 |
| **vbWeights** | 同上 | **100** | **78.0% (200 局)** | **0.964 / 0.904** |

→ v2 に vβ の重みを入れる(`tools/butter/package-entry.js` の V2B)。重みだけの変更なので探索の速さは同じ。

## vβ (va-tree-vbeta)

| 案 | 中身 | シード | 勝率 |
|---|---|---|---|
| vbQuad300 | Quad の重み -40 → 300 | 30 | 50.0% |
| vbDangerH11 | 高さの切り替えを 13.9 → 11 | 30 | 53.3% |
| vbRenQuad | REN Quad 300 | 30 | 45.0% |

→ どれも 55% に届かないので vβ は変えない。
