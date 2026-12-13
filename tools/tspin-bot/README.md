# T-spin Keeper (TSD / TST だけの Bot)

Butter とは別の Bot です(2026-12-13, user: TSTとTSDのみ / できるだけ遠くをみて / Tspinを維持しまくる / 掘る時はゴミのみquad / B2B を切るのは禁止)。
Butter と同じ外部AIパッケージの形(`LocalExternalAI.register`, id `tspin-keeper`)で、オフライン・ローカルで使います。オンライン対戦に入力を送る機能はありません。

| ファイル | 中身 |
|---|---|
| `core.js` | 探索と盤面の評価。手の生成は共有の `ai-spin-planner.js`(SRS+、180、all-mini+ の判定)。 |
| `package-entry.js` | パッケージ。開幕テンプレ(開幕ライブラリの TSD / TST だけのもの、PC 系は除く)の選択、ゴミ行の追跡。 |
| `bundle.mjs` | esbuild が入っていないときの小さなバンドラー。 |
| `solo.mjs` | 本体エンジンなしの一人プレイ(早く試す用)。 |
| `speed.mjs` | 1 手の探索時間を測る。 |

## 動き
- 消し: TSD と TST が目標。Quad は 4 行のうち 2 行以上がゴミ行のときだけ(ゴミ掘り)。それ以外で B2B が続く消し(TSS、ミニ、ほかのスピン、自分の積みでの Quad)は大きく減点し、詰む手しか無いときだけ選ぶ。B2B が切れる消し(普通のシングル・ダブル・トリプル)は詰むより悪い扱いで、選ばない。
- 読み: 見えているミノ全部(今のミノ + ホールド + 渡された NEXT 全部、ベンチでは最大 14 手)をビームサーチで読む。幅を 24 → 64 → 160 … と広げ、時間内に終わった一番広い読みの手を使う。
- 盤面の評価: できている TSD / TST の穴(T が入れる道があるか、SRS の TST キックの形)、あと 1〜3 マスでできる穴、手持ちの T、塞がった穴、高さ、でこぼこ、1 列の井戸(I でしか埋まらない)。
- テンプレ: 空の盤面で、見えているミノで組める開幕テンプレ(TKI、DT 砲など TSD / TST だけのもの)を選び、その置き場所に加点。組み方と撃ち方は探索が決める。

## 動かし方
```sh
sh build-tspin.sh                                   # -> dist/tspin-keeper.js
node tools/tspin-bot/solo.mjs 200 1                 # 一人プレイ 200 ミノ(簡易)
BUTTER_JS=dist/tspin-keeper.js BUTTER_ID=tspin-keeper NOGARB=1 LOCKLOG=/tmp/lock.jsonl PPS=2 MAXF=6000 \
  node bench/vs.mjs bench/room.json butter butter 1 1   # 本体エンジンで一人プレイ(ゴミなし)、消しは lock.jsonl
PPS=2 node bench/match-tspin.mjs 10                 # Butter vβ と 10 シード x 2 = 20 局
```
`TSPIN='{"widths":[24,64]}'` で読みの幅、`tst` / `tsd` などの重みを変えられます(`core.js` の `DEFAULTS`)。
