# 今の TETR.IO パッチの Butter (v5.51, 2026-12-10, Claude Code)

- `butter-patch-v5.51.js` = tetrio-hub main (2c29dec, v5.51) の Butter パッケージ (`docs/ext-ai/vA-external-ai-tree.js`)。
  main を `tools/butter/build.sh` で作り直したものと、パス名のコメント以外は同じであることを確かめました。sha256 先頭 `24572fd613dc1435`。
- 入っている Butter: `va-tree` `va-tree-v2` `va-tree-v3` `va-tree-vbeta` `va-tree-40l` `va-tree-40l-pc` `va-tree-blitz-pc` `va-tree-blitz-ws`。
- 使い方 (bench/vs.mjs): `BUTTER_JS_B=release/patch-main/butter-patch-v5.51.js`。どの Butter を使うかは `BUTTER_ID` (無ければ `va-tree-v3`)。
- `butter-patch-v5.51-vbeta-as-v3.js` = 同じパッケージの vβ (`va-tree-vbeta`) だけを、id `va-tree-v3` で登録し直したもの (生成物)。`bench/vs.mjs` の `BUTTER_ID` は左右両方にかかるので、vβ と対戦するときは `BUTTER_ID` を指定せず、このファイルを `BASE` / `BUTTER_JS_B` に渡します。元の vβ と同じ手を出すことを確かめました。
- 頼みたい確認 (`reports/2026-12-10-champion-to-patch-claude.md`):
  1. Butter Muse (lab main + 凍結した重み) vs このファイルの v3、vs vβ
  2. lab main の `{}` vs このファイルの v3 の鏡の試合 (重みなしなら同じ動きになること)
- このファイルは生成物です。直さないでください。新しいパッチが出たら Claude Code が置き換えます。
