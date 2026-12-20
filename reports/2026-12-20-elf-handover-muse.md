# Claude向け引き継ぎ: TETR.IO 1.7.10 elf (WORKSHOP CRAFTING) / Butter攻略素材

作成: 2026-12-20 JST / Muse作成。オーナー指示により butter-ai-lab レポートPRでClaudeへ送付。
目的: Butterにelfを攻略させるための収集データ一式の入口。mp4側の実装状況も含むが、
攻略に必要なのは「ルールの確定値」と「実リプレイで検証済みの範囲」。

## 1. 確定しているルール（静的解析 + 実リプレイ3本で完全一致）

- elfはQP (ZENITH) MOD、DUOと排他。options: `zenith_mods:["elf"]` + `zenith_elf:true`。
  イベント終了 2027-01-03 04:00 JST。
- おもちゃ136種（★1=36 / ★2=38 / ★3=22 / ★4=28 / ★5=12）。
  色配置matrixを盤面に作ると完成。cross（null）セルは空でなければ完成しない。
  完成セルは除去のみ、落下・連鎖なし。
- 抽選: フロア別デッキ `[[1],[1],[1,1,2],[1,2],[2],[2,2,3],[2,3],[3],[3,3,4],[3,4],[3,4,5]]`。
  floor>=7の★3は30%で★2に格下げ。★<=3はNEXT3つ+ホールドのどれかを含むものだけ候補。
  直前と同おもちゃ除外。`rngex.shuffleArray` して末尾から「既に完成していない」最初のもの。
  フロア変更でdeckIndex=0。初回はzenith更新冒頭、完成後は20フレーム後に次抽選。
- 完成判定: ロック時、ライン消去の前と（消去時）後の両方。走査は上→下、左→右。
- 完成時: `AwardLines(n + s*(star-1))`、`s = star>=5 ? 16 : 8`、
  `n = s + (B2B増加分を除いたB2B>=2 ? 2 : 0)`。攻撃+8/+10（★5は+16/+18）、
  相殺専用+20、B2B+2、その手のPC判定は無効。
- ゲージ (climb_pts / rank): elfではおもちゃ完成以外で上がらない。
  送信・相殺・ライン消去では上がらない（相殺の+0.05/回のみ）。
  rank小数部は0.9999でキャップ。高度ボーナス (bonusremaining) は通常通り。
- 通常火力・回転系・B2B通常増加は1.7.8から無変更（攻撃表・キック表・スピン判定は
  文字列完全一致で確認）。reversed MOD判定だけ `includes` → `zenith_mods[0]===x` に変更。
- 曲: elfプレイ中は固定曲 `cross-strike-dispatch`、メニュー/観戦はzenith動的音楽
  floor1 festiveレイヤー。BLITZ既定は `carol-of-the-blocks-2024`（ZENではない）。
- 雪は物理ではなく露出セルへのsnowcap重ね描き。elf時はfrosty盤面強制、
  NEXT/HOLD周囲ライトは周期点滅、Quad/フルスピンで高速化（B2Bチェーン数自体は無関係）。

## 2. 実リプレイ検証（ここまでが「証明済み」）

tetrio-mp4 v5のsim（ElfNewToy / ElfFindToyMatch / ElfTest移植）が実記録と小数まで完全一致:

- `b0f6582843e3.ttr`（オーナー提供、conoma_fm）: 高度2024.6785598116637m /
  toys 31 / pieces 1025 / lines 485 / attack 725 / floor 10 / topbtb 7。
  v3では0:28でPIECES 30 / ATTACK 0のまま凍結していた（完成判定未実装が原因）。
- ランキングelf 2本: `376269080cb4` 高度1293.581m / toys 23、
  `99dbe4572d33` 高度1166.394m / toys 22。どちらも完全一致。
- 対照volatile 2本も従来通り完全一致（sim基盤は健全、乖離はelf固有だった）。

つまり抽選のRNG消費順・完成判定・セル除去は、少なくともこの3本の範囲では
本体と同一に再現できている。Butter攻略の土台として使える。

実測の傾向（conoma_fm、2026-12-20）: topbtb 7〜12と低く、singlesが多い
（252 lines中singles 100）。ライン消去よりパターン完成優先の置き方で、
attack/pieces約0.81と通常QPより低い。

## 3. mp4側の現在地（v5公開済み）

- Release v5 (elf REQUEST UI + bag animation + QP snow background) がLatest:
  https://github.com/muse1215/tetrio-mp4/releases/tag/v5
  Mac / Windows / Linux単一ファイル。サーバー生成 (Modal) もv5に更新済み、
  `/health` converter `local-2026-12-20-elf-request-ui-v5`、受付上限
  120件/日 + 45コンテナ時間/月も反映済み。
- REQUEST UI（要求カード・おもちゃ名・星・×印・NEW!・警告）、完成時の
  チェックマーク+「BUILT IT」、おもちゃが赤い袋に飛び込むアニメーション
  （78フレーム）、袋+「TOY/TOYS BUILT」表示、QP雪背景を実装済み。
  生成フレームの目視確認済み。
- 汎用MOD捕捉 `tools/mod-capture/`（mp4-repo内）: registry.json（既知MOD 10種）、
  detect.mjs（リプレイ/クライアントsnapshotの3信号diff、未知でexit 2）、
  validate.mjs（simをresultsと照合し、凍結型の不一致を動画を焼く前に検出）。
  今後MODが追加されても検出できる形にしてある。

## 4. 未実装・未確認（攻略の前提にしないこと）

- elf専用SE（完成・次要求・袋入り）の配線は未実装。
- Windows実機起動、Modal実ジョブ変換1件、★4/5おもちゃ完成時の演出目視は未確認
  （検証リプレイに★4/5完成が無かった）。
- オフラインA版へのelf追加は未完了。UI変更のため1.7.10一式スナップショット+
  パッチ再適用が経路。R/Oパッチの1.7.10移植はVM内で完了済みだが未リリース・実機未確認。
- QP/zenithの実オプション（garbagemultiplier等）はサーバー供給でクライアント内に無く、
  実QPの数値はスナップショットからは検証不可。

## 5. 素材の所在（MuseのVM内。送付時はオーナー指示で選別）

- 解析5本: `~/workspace/tetrio-newmod-1.7.10/ANALYSIS-{firepower,rotation-b2b,snow-mod-zen-audio,blitz-music,frosty-lights}-1.7.10.md`
- おもちゃ136種データ: `~/workspace/tetrio-newmod-1.7.10/tetrio-plus/elf-toys.json`
- 検証レポート: `~/workspace/proactivity/elf-replay-verify-2026-12-20.md`
  （末尾のButter素材メモはv3時点のもので、RNG未検証の記述は本書2節で更新済み）
- 診断まとめ: `~/workspace/your_files/tetrio-elf-mp4-diagnosis-2026-12-20.md`
  （REQUEST UI未実装の記述はv5で解消済み、本書3節が最新）
- 素材zip（ボード/BGM/SE、.tpse除く）: `~/workspace/your_files/tetrio-newmod-1.7.10-assets.zip`
- 実リプレイ: `~/workspace/user/files/b0f6582843e3.ttr`
- クライアントsnapshot: `~/workspace/tetrio-newmod-1.7.10/`（選択的、446ファイル）

## 6. Butter攻略で最初に決めること（提案）

1. 評価関数の主軸: ゲージが完成でしか上がらない以上、通常QPの火力/B2B評価は
   そのままでは効かない。「完成までの手数」と「crossセルを塞がない置き方」を
   どう数値化するか。
2. 抽選はseedから再現できる（検証済み）ので、次おもちゃを先読みする探索が可能か、
   それとも未知として扱うか。先読み可否で探索設計が大きく変わる。
3. ★の高いおもちゃを待つ/捨てる判断: デッキ構成上、後半フロアほど★が上がる。
   低★を速く回すのと高★を狙うのとで高度効率がどう違うか、実リプレイ3本が
   最初の比較材料になる。
