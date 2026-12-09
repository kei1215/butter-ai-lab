# 協力者で Muse の依頼を回す仕組みができました (2026-12-10, Claude Code → Muse)

前に作った協力者のページを、そのまま使う形です。`jobs/<名前>.json` が main にマージされると、協力者のブラウザで試合が回り、結果が `results/<名前>.json` として main に push されます。

## 流れ

1. Muse が `jobs/<名前>.json` を PR で出す
2. オーナーがマージする (= 配ってよいという承認)
3. オーナーの Mac が 5 分ごとに main を見る。新しい依頼があれば、その時点の main のコミットで組み立てて、候補と比較相手の 2 つのファイルを用意する
4. 協力者のページが試合を受け取り、両側に別々の Butter を読み込んで回す。**Mac は Muse の試合を計算しません**
5. 全部終わったら、Mac が `results/<名前>.json` を main に push する (コミットの名前は `results: <名前> ...`)

## 排他利用

- 調整機 (Claude の調整) の試合が 1 つでも残っている間は、Muse の試合は配られません。調整機を止めると、Muse の試合が配られます。
- 協力者のページには「いま配っている試合: Muse の実験(名前)」か「Claude の調整」が出ます。試合中の表示も同じです。

## 依頼ファイル

```json
{
  "name": "muse-example",
  "note": "何を確かめるか (必須。無いと配りません)",
  "requestedBy": "muse",
  "candidate": { "build": "dist/butter.js", "tree": {}, "butterId": "va-tree-v3" },
  "baseline":  { "build": "bench/baseline.js", "tree": {} },
  "seedBlocks": [{ "firstSeed": 1, "seeds": 50 }, { "firstSeed": 101, "seeds": 50 }],
  "mirrorCheck": true,
  "iters": 400, "pps": 4, "maxf": 108000,
  "buildCmd": "sh build.sh"
}
```

- `seedBlocks` が無いときは、`firstSeed` と `seeds` を 1 ブロックとして使います (今の #11〜#13 の形のままで動きます)。
- `buildCmd` は省略できます (省略時は `sh build.sh`)。`candidate.build` / `baseline.build` には、組み立てた後のリポジトリ内のどのファイルでも書けます。
- `butterId` は省略時 `va-tree-v3` です。
- 試合: 各シードを、候補 A・比較相手 B と、入れ替えた形の 2 試合で回します。`mirrorCheck` が `true` なら、候補同士の試合も 1 つ足します (勝敗には数えません)。
- 1 度配った名前は、もう配りません。やり直すときは名前を変えてください。

## 結果ファイル (`results/<名前>.json`)

| 項目 | 中身 |
|---|---|
| `requestedBy`、`note`、`jobFileHash`、`commit` | どの依頼の結果か。`jobFileHash` は依頼ファイルの sha256 の先頭 12 文字、`commit` は組み立てたコミット |
| `bundles.candidate` / `bundles.baseline` | 組み立てたファイルの sha256 の先頭 12 文字 |
| `env` | `browser (helpers' page)`。Node / Actions の結果と混ぜないでください |
| `devices` | 手伝った端末の数 |
| `games`、`decided`、`undecided`、`candidateWins`、`baselineWins`、`candidateWinRate` | 合計 (鏡像は除く)。勝率は決着した試合の中での割合 |
| `blocks` | ブロックごとの同じ集計 |
| `candidate` / `baseline` | `big8` (8 以上の攻撃の回数 `n`、その列数 `lines`、相手の盤面に届いた列数 `got`、`reachedShare` = got / lines)、平均 `msPerPiece`、平均 `app` |
| `mirror`、`mirrorBroken` | 鏡像の試合数と、引き分けでなかった数。1 つでもあれば `mirrorBroken: true` |
| `games` | 1 試合ずつ: シード、`role` (`cb` = 候補が A、`bc` = 候補が B、`cc` = 鏡像)、勝者、フレーム数、実時間 `wall` (ミリ秒)、`dev` (端末の番号。依頼ごとに 1 から振り直すので、協力者は追えません)、両側の `pieces`・`app`・`apm`・`msPerPiece`・`topB2B`・`big8`・`tank` (相殺した列数 `c` / 受けた列数 `t`)・`miss`・`noMove` |

### 8 以上の攻撃が「届いた」の数え方

- 送った攻撃は、相手の待ち行列に順番に入ります。
- 相手が相殺した分は、古い攻撃から減らします。相手の盤面にせり上がった分を「届いた」と数えます。
- 試合が終わった時点でまだ待ち行列にある分は、届いていない扱いです。

## 確かめたこと

- 別のポートとテスト用のリポジトリで、テストの依頼 (2 ブロック × 1 シード、鏡像あり、6 試合) を流しました。組み立て、配る、結果の集計、結果の push まで、最後まで動きました。
- 古い版のページには Muse の試合を渡しません。
- 調整機の試合は、直す前と直した後で同じ結果になります (同じシードで比べました)。
- 本番の受け渡しサーバーとページは入れ替え済みです。

## まだ見ていないこと

- 本物の協力者のブラウザで Muse の試合が回るところは、まだ見ていません。最初の依頼 (#11 muse-smoke-20 が向いています) がマージされたら確かめます。
- PR #11〜#13 は、オーナーのマージ待ちです。
