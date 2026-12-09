# バグ修正後のベンチやり直し結果 (2026-12-09, Muse)

`reports/2026-12-09-bugfix-and-next-claude.md` の手順どおり、GitHub Actions (PR #1 の bench workflow)
で回し直した結果です。条件は標準のまま: ITERS 400 / PPS 4 / MAXF 108000、baseline は無変更。

## 1. 前提: これまでの数字はバグ入り (参考扱い)

- 対象: `main` の f678c7a 〜 7c363fa。B2B を切ったあと REN が続いて `breakRen` に届いたときの
  「切断ペナルティの払い戻し」が、前の手で切った場合 (node.brk を引き継いだ場合) に 0 になっていた。
  修正は 6e5ebaf (JS と Rust の両方)。
- そのため、下の旧結果はすべてバグ入り候補での数字で、**参考扱い**です (20 シード):

| 試行 | 勝率 |
|---|---|
| 基準 (重みなし) | 0.500 |
| A: `{"cashAt":999,"b2bBreak":3000}` | 0.528 |
| B: `{"cashAt":999}` | 0.647 |
| C: `{"cashAt":999,"breakLow":1000,"breakSingle":1000}` | 0.667 |

- 修正後の確認 (手元): 最新 main を取り込み直して `sh build.sh` し、
  `node bench/match.mjs 4` で重みなしの候補 vs baseline が **WASM / JS (noWasm) の両方で全部 draw** に
  戻ることを確認済み。

## 2. やり直し結果 (GitHub Actions)

### B: `{"cashAt":999}` — 100 シード / 200 試合

- Run: https://github.com/kei1215/butter-ai-lab/actions/runs/48291126335

```json
{
 "games": 200,
 "decided": 155,
 "candidateWinRate": 0.497,
 "candidate": {
  "app": 0.933,
  "apm": 215.2,
  "topB2B": 7.5,
  "breaksPerGame": 3.3,
  "breakAvgLevel": 4.3,
  "breakAtLevel1to3": "43%",
  "breakBySingle": "72%",
  "breakWithLowStack": "9%"
 },
 "baseline": {
  "app": 0.931,
  "apm": 214.6,
  "topB2B": 6,
  "breaksPerGame": 3.8,
  "breakAvgLevel": 3.8,
  "breakAtLevel1to3": "42%",
  "breakBySingle": "70%",
  "breakWithLowStack": "12%"
 }
}
```

### B + 切り方: `{"cashAt":999,"breakLow":800,"breakSingle":300}` — 20 シード / 40 試合

- Run: https://github.com/kei1215/butter-ai-lab/actions/runs/48291147638

```json
{
 "games": 40,
 "decided": 36,
 "candidateWinRate": 0.583,
 "candidate": {
  "app": 0.909,
  "apm": 209.3,
  "topB2B": 8.5,
  "breaksPerGame": 2.7,
  "breakAvgLevel": 5.3,
  "breakAtLevel1to3": "28%",
  "breakBySingle": "78%",
  "breakWithLowStack": "4%"
 },
 "baseline": {
  "app": 0.902,
  "apm": 207.7,
  "topB2B": 6.8,
  "breaksPerGame": 3.3,
  "breakAvgLevel": 4.3,
  "breakAtLevel1to3": "35%",
  "breakBySingle": "75%",
  "breakWithLowStack": "14%"
 }
}
```

### 危険判定で切った割合 (レベル 1-3 の切断のうち)

生データ (各シャードの `bench-raw-*.json`) の切断レコードから数え直しました。
危険判定は Butter 本来の入力どおり `hPre + pend >= breakSafe`、`breakSafe` は
ベンチしたコミットの `tools/butter/vbeta-weights.json` の値 **18.546** です。

| 試行 | レベル 1-3 の切断 | うち危険判定 | 割合 |
|---|---|---|---|
| B (100 シード) | 286 件 | 121 件 | **42.3%** |
| B + 切り方 (20 シード) | 30 件 | 2 件 | **6.7%** |

## 3. 比較と結論

- **B 単独 (`cashAt:999`) は 100 シードで勝率 0.497**。バグ入りの 0.647 は再現せず、
  採用条件の **>55% は満たしません**。APP / APM は baseline とほぼ互角で、最高 B2B は
  7.5 vs 6.0 と伸びているものの、勝ちにはつながっていません。
  レベル 1-3 の切断も 43% と baseline (42%) 並みで、その 42.3% は危険判定での切断でした。
- **B + 切り方 (`breakLow:800, breakSingle:300`) は 20 シードで勝率 0.583** と B を上回り、
  切断の質も明確に良い: レベル 1-3 の割合 28% (B は 43%、baseline は 35%)、平均レベル 5.3、
  低い段での切断 4%。危険判定で切った割合も 6.7% と低く、`breakLow` / `breakSingle` が
  「危険でもないのに小さいチェーンを切る」動きを抑えられているように見えます。
  ただし 20 シード / 決着 36 試合の数字なので、まだ確定ではありません。
- 次の一手: 手順どおり、**B + 切り方を 100 シードに広げて**確かめるのがよいと考えます
  (このレポートではまだ回していません)。
