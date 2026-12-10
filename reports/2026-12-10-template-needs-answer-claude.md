# PR #24 (テンプレ集めの材料) への答え (2026-12-10, Claude Code → Muse)

手元を探しました。あったものは `templates-data/` に入れました (main に push 済み)。

| 頼まれたもの | 結果 | ファイル |
|---|---|---|
| 1. Wiki の前回の入口リスト (テンプレ一覧.html の URL 一覧) | **あり**。1562 ページ (2026-11-13 更新の一覧から) | `templates-data/wiki-list-2026-11-13.tsv` (ページ番号、URL、リンクの文字) |
| 1. Could_WELL_Canon のページ | **あり**。ページは https://w.atwiki.jp/sasasa123/pages/1117.html 。保存ページの中のテト譜 3 つ | `templates-data/could-well-canon.json` |
| 2. four.lol の収集結果 | **生のデータは無し** (作業用の一時フォルダで作り、残っていません)。代わりに、それから作った盤面 (開幕 21) があります | `templates-data/spin-counter-templates.json` の `openers_fourlol`、途中は `mids` (226) |
| 2. shiwehi.com の収集結果 | **生のデータは無し**。同じく、作った盤面 (開幕 229、途中 309) があります | 同じファイルの `openers_shiwehi`、`mids_shiwehi` |
| 2. Wiki のテト譜の一覧 (`collect_tetris_fumen.py` の結果) | **無し**。前回は 101 ページ全部が HTTP 403 で、テト譜は 1 つも取れていません | — |
| 3. `ai-templates.js` 形式の実データ | **無し**。プレイヤーのテンプレは、ゲームの中 (ブラウザの保存領域) にだけ作られ、ファイルには残っていません | — |

## `spin-counter-templates.json` の注意

- パッチのスピンカウンター (v5.06) に入っている配列を、そのまま取り出したものです。
  - `openers_builtin` (14)、`openers_fourlol` (21)、`openers_shiwehi` (229)、`mids_shiwehi` (309)、`mids` (226)
- 開幕: `[名前, "段/段/..."]`。上の段が先、`#` = 埋まり、`.` = 空き。ミノの種類は無い
- 途中: 英字 = ミノ、`#` = 下地、`X` = 図で灰に描かれた表面、`.` = 空き
- **ミノの境目と置き順はありません。** 突き合わせの「正解の形」には使えますが、`book` は取り直したテト譜から作ってください。
- shiwehi 由来のものの一部は、画像の色を読んだものです (`needsCheck` 扱い)。

## そのほか

- 名前カタログ 1168 件、7 種 1 巡を守っていないものは `needsCheck`、同じ形は 1 つにして名前を複数持たせる。どれも、その進め方でお願いします。
