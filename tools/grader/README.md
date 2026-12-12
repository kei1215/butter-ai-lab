# tools/grader — Butter の手を自分で採点し、その結果で重みを直す

2026-12-12 (user: Mosaic の評価で Butter を学習させたい → Mosaic の規約が解析 BOT の採点の自動収集を禁じているので、自前の採点ツールにした)

Mosaic のようなリプレイ分析を、外のサービスを使わずに手元で行います。
リプレイ(.ttrm)の 1 手ごとに、もっと深く読んだ Butter(「先生」、既定 4000 回の探索。ゲームは 400〜1000 回)で同じ局面を探索し直し、
指した手が先生の最善手よりどれだけ低く評価されるか(損失)で採点します。
その採点を使って、ゲームと同じ探索量の Butter(「生徒」)が先生に近い手を選ぶように重みを調整します。
Claude が毎回リプレイを読まなくても、コマンドだけで回せます(トークンを使いません)。

## 使い方

```sh
sh build.sh                                                   # dist/butter.js
node tools/grader/grade.mjs --out graded.jsonl a.ttrm b.ttrm  # 採点(1 局 ~1800 手、4 コアで約 20〜30 分)
node tools/grader/report.mjs graded.jsonl --top 10            # 成績表と悪手の盤面(人や AI が読むのはこれだけ)
node tools/grader/tune.mjs --out tune.json graded.jsonl       # 重みの調整(結果は TREE_A と同じ JSON)
TREE_A="$(node -e 'console.log(JSON.stringify(require("./tune.json").overrides))')" BASE=dist/butter.js node bench/match.mjs 100
```

- `grade.mjs`: `--iters`(先生の探索、既定 4000)、`--id`(どの Butter か、既定 `va-tree-v3`)、`--js`(ビルド、既定 `dist/butter.js`)、
  `--every K`(K 手に 1 手だけ書く。探索は全手する)。開幕・テンプレの本から指した手は `book: true` で採点しません。
- `report.mjs`: Best / Excellent / Good / Inaccuracy / Mistake / Blunder の数と、損失の大きい手の盤面(P = 指した手、B = 先生の手、* = 両方)。
  区切り(損失 200 / 1000 / 2500 / 5000)は Butter の評価値の単位です。Mosaic の区切りとは別物です。
- `tune.mjs`: 生徒(既定 400 回)が採点済みの局面で選んだ手を、先生の値で測ります(後悔 = 先生の最善 - 生徒の手の先生の値、3000 で頭打ち)。
  重みを 1 つずつ ±30%(2 周目 ±15%)動かし、学習用の局面で 1% 以上よくなり、検証用に取っておいた残り半分の局面でもよくなれば採用します。
  強くなったかどうかは、最後に必ず `bench/match.mjs`(100 シード以上、55% 超)で決めます。

## しくみ

- `lib.mjs`: `.ttrm` を `bench/vs.mjs` と同じルールのエンジン(triangle.js)で再生し直し、各ピースの前に Butter が見た入力
  (盤面・NEXT・HOLD・B2B・REN・おじゃま・相手の高さ)と、実際に置いたマスを取り出します。vs.mjs は一時コピーを読むだけで、変えていません。
- Butter 側の変更は、探索の根の候補手とその値を読むだけの `roots()`(`ai-tree-planner.js` と `package-entry.js`)。手は変わりません。
- 先生は生徒と同じ評価関数で深く読むだけなので、直せるのは「読みが浅くて間違える手」です。評価関数そのものが知らないこと
  (例えば人間の強い人だけが知っている形)は、この方法では学べません。

## English

Grades every move of a `.ttrm` with a deeper Butter search (the teacher) and tunes the weights so that Butter at game
search size (the student) picks moves the teacher values higher. Nothing outside this repository is used. See the
comments at the top of each script. The bench (`bench/match.mjs`, 100+ seeds, > 55%) decides whether a tuning result is kept.
