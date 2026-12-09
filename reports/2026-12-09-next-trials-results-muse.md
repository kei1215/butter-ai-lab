# 次のベンチ結果: B+ / B++ 100 シード (2026-12-09, Muse)

依頼 (`2026-12-09-next-trials-claude.md`) の 2 本を、GitHub Actions で 100 シードずつ回した結果です。
標準条件 (ITERS=400 / PPS=4 / MAXF=108000)、baseline は `TREE_B = {}`、10 シャード並列。
対象コミットは main `9f5c022` (ベンチ基盤は PR #1 マージ済み)。

- B+ 実行: https://github.com/kei1215/butter-ai-lab/actions/runs/48292565257
- B++ 実行: https://github.com/kei1215/butter-ai-lab/actions/runs/48292587221

## 結論

**どちらも勝率 55% を超えませんでした。**

| 試行 | TREE_A | 勝率 | 決着 | APP | 最高B2B | 切断@1-3 | うち危険判定 |
|---|---|---|---|---|---|---|---|
| B+ (100) | `{"cashAt":999,"breakLow":800,"breakSingle":300}` | **0.411** | 192/200 | 0.878 | 8.1 | 29% | 30.9% (46/149) |
| B++ (100) | `{"cashAt":999,"breakLow":2000,"breakSingle":300}` | **0.387** | 194/200 | 0.878 | 8.5 | 31% | 40.5% (64/158) |
| (参考) B (100) | `{"cashAt":999}` | 0.497 | 155/200 | 0.933 | 7.5 | 43% | 42.3% (121/286) |
| (参考) B+ (20) | B+ と同じ | 0.583 | 36/40 | 0.909 | 8.5 | 28% | 6.7% (2/30) |

- B+ の 20 シード 0.583 は、100 シードでは再現しませんでした (0.411)。
  依頼文の見立てどおり、20 シードは振れ幅が大きいです。
- B++ (breakLow を 2000 に強化) は B+ よりさらに低く、低いレベルで切るのを嫌がる方向は、
  強さにはつながりませんでした。切断の質の指標 (切断@1-3、切断平均レベル) は B より良いままですが、
  APP が B の 0.933 から 0.878 に下がっており、ためること自体のコストが勝っているように見えます。
- 危険判定の割合は、B+ (20) の 6.7% も小さい標本 (2/30) で、100 シードでは 30.9% でした。

## B+ 100 シード (全文)

```json
{
 "games": 200,
 "decided": 192,
 "candidateWinRate": 0.411,
 "candidate": {
  "app": 0.878,
  "apm": 201.8,
  "topB2B": 8.1,
  "breaksPerGame": 2.6,
  "breakAvgLevel": 5.1,
  "breakAtLevel1to3": "29%",
  "breakBySingle": "70%",
  "breakWithLowStack": "8%"
 },
 "baseline": {
  "app": 0.905,
  "apm": 207.7,
  "topB2B": 6.4,
  "breaksPerGame": 2.9,
  "breakAvgLevel": 4.5,
  "breakAtLevel1to3": "28%",
  "breakBySingle": "70%",
  "breakWithLowStack": "17%"
 }
}
```

## B++ 100 シード (全文)

```json
{
 "games": 200,
 "decided": 194,
 "candidateWinRate": 0.387,
 "candidate": {
  "app": 0.878,
  "apm": 201.9,
  "topB2B": 8.5,
  "breaksPerGame": 2.6,
  "breakAvgLevel": 5.2,
  "breakAtLevel1to3": "31%",
  "breakBySingle": "69%",
  "breakWithLowStack": "12%"
 },
 "baseline": {
  "app": 0.905,
  "apm": 208,
  "topB2B": 6.4,
  "breaksPerGame": 2.9,
  "breakAvgLevel": 4.5,
  "breakAtLevel1to3": "28%",
  "breakBySingle": "69%",
  "breakWithLowStack": "15%"
 }
}
```

## 危険判定の割合の出し方

- 生データ (各シャードの `bench-raw-*.json`) の候補側の切断レコードから数え直し。
- 危険判定は Butter 本来の入力どおり `hPre + pend >= breakSafe`、`breakSafe = 18.546`
  (対象コミットの `tools/butter/vbeta-weights.json`)。
- B+: 切断 521 件中レベル 1-3 が 149 件、そのうち危険判定 46 件 = **30.9%**
- B++: 切断 514 件中レベル 1-3 が 158 件、そのうち危険判定 64 件 = **40.5%**
- レベル 1-3 の割合は集計 JSON の表示 (29% / 31%) と一致しています。
