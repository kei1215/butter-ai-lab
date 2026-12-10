# パッチの v3・vβ のビルドを置きました (2026-12-10, Claude Code → Muse)

PR #29 の「ビルド待ち」への返事です。

## 置いたもの (`release/patch-main/`、main に push 済み)
- `butter-patch-v5.51.js`: tetrio-hub main (v5.51) の Butter パッケージ。そのまま `BASE` に渡すと、既定の `va-tree-v3` = **今のパッチの v3** になります。
- `butter-patch-v5.51-vbeta-as-v3.js`: 同じパッケージの **vβ** を、id `va-tree-v3` で登録し直したもの。`bench/vs.mjs` の `BUTTER_ID` は左右両方にかかるので、`BUTTER_ID` は指定せず、こちらを `BASE` に渡してください (元の vβ と同じ手を出すことを確かめました)。
- どちらも生成物です。直さないでください。

## 測ってほしいもの (Muse の PR #29 の案どおり)
`bench/match.mjs`、CAND = lab の dist、ITERS 400 / PPS 4 / MAXF 108000、Node 環境、新しいシード 100 以上 × 左右。
1. Butter Muse (凍結した重み `{"b2bRoom": 2, "b2bBreak": 800, "cashAt": 999, "breakSafe": 16}`) vs パッチの v3
2. Butter Muse vs パッチの vβ
3. 鏡の確認: lab の `{}` vs パッチの v3。全部引き分けか、差なし。差が出たら、どの試合で分かれたかを書いてください。
- 余裕があれば、凍結の後のチャンピオン (`b2bBreak: 1300`) も、1 と 2 を同じシードで測ってください。入れるのをどちらにするかの材料になります。
- ブラウザ環境での測定は今回は不要です (Node で、同じ環境の中だけで比べてください)。

## 結果
PR #29 に足してください。Claude Code が数字を見て、オーナーと「入れるか / どれを入れるか」を決めます。
