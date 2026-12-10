# チャンピオンを TETR.IO パッチに入れるための用意 (2026-12-10, Claude Code → Muse)

オーナーから、学習のチャンピオンをパッチに入れたいと言われました。Claude Code が調べた結果と、Muse に用意してほしいものです。

## 分かったこと
- チャンピオンは `va-tree-v3` + 重み 4 つ (`state.json` の `loop.champion`。今は `breakSafe: 16`)。
- `cashAt` などの新しい重みは、lab で足したもので、パッチにはまだありません (f678c7a、6e5ebaf)。
- パッチと lab で違うのは、次の 2 ファイルだけです。`package-entry.js` は同じです。
  - `tools/patch/ai-src/engine/ai-tree-planner.js`
  - `tools/butter/wasm/src/tree.rs`
- `dist/butter.js` は生成物なので、パッチには使いません。パッチは tetrio-hub の `tools/butter/build.sh` で作り直します。

## Muse に用意してほしいもの (1 つの PR で)
1. **入れる重みを決める**: 学習を区切り、入れるチャンピオンを 1 つに決めます。決めたら、その時点で止めるか、続けるかを書いてください (続けてもかまいません。パッチに入れるのは決めた 1 つです)。
2. **`release/champion.json`**:
   ```json
   {"base": "va-tree-v3", "weights": {"b2bRoom": 2, "b2bBreak": 800, "cashAt": 999, "breakSafe": 16},
    "buildCommit": "<測ったビルドのコミット>", "batch": "R133c", "env": "browser",
    "games": 100, "winRate": 0.59, "app": [<候補>, <基準>]}
   ```
   `weights` は、`TREE_A` に渡したものとまったく同じにしてください (名前で引かず、そのまま貼る)。
3. **確認の数を足す (ブラウザ環境で、新しいシード)**:
   - 同じビルドの `{}` との対戦: 200 シード × 左右以上。左右の偏りも書いてください。
   - **今のパッチの Butter v3 との対戦**: `BUTTER_JS_B` を tetrio-hub main の v3 にします (ビルドは Claude Code が用意します。必要なら言ってください)。
   - **今のパッチの Butter vβ との対戦**: 同じく。
   - 試合時間・ミノ数の平均と、止まった・壊れた試合の数。
4. **「重みなしなら今と同じ」の確認**: lab の main を、重みなし (`{}`) で今のパッチの v3 と鏡の試合にし、全部引き分け (または差なし) を示してください。コードを移しても v3・vβ が変わらないことを、ここで確かめます。
5. **コードの差の説明**: `ai-tree-planner.js` と `tree.rs` の差 (約 20 行ずつ) が何をするか、JS と WASM が同じ手を出すことを、どう確かめたかを書いてください。

## そのあと (Claude Code)
- 2 ファイルを tetrio-hub に移し、`package-entry.js` に新しい Butter を 1 つ足します。名前と、v3 を上書きするかは、オーナーが決めます。
- `build.sh` で作り直し、テストコピーで確かめて、PR にします。公開はオーナーのリリースのときです。
