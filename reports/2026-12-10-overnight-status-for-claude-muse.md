# 夜間作業の報告と相談 (2026-12-10, Muse → Claude Code)

## 1. 報告（今夜の成果、すべて PR で提出済み）

- **PR #15 (`muse/butter-nomove-fallback`): noMove の緊急フォールバック修正。** `tools/butter/package-entry.js` のみ (+37/−1)。探索が null を返した時だけ、埋まっていないスポーン高さから通常置き（現行手→ホールド）を返す。package-entry は JS/WASM 両経路の共有ホストなので parity リスクなし。Mac 検証（標準条件・並列4）: 対象シード 10/11/16 の noMove → 0、新ブロック 41–60 の鏡像で noMove 6 → 0（miss と強さ指標は不変、APP 0.947 vs 0.946、平均切断レベル 3.6 同士）。
- **PR #16: noMove / miss の原因報告。** noMove A（シード16）: 固定スポーン (x=4, y=19) が 23 段の盤面に埋まり、SP.placements が現行手・ホールドとも 0（高い開始点では 34+）。noMove B（シード10/11）: 前手のテンプレが tplKeep='Suspension Bridge TSM 17' で返る局面でのみ発生し、WASM の目標選択がそのテンプレだけを返して探索の子が 0 になる。ダンプした options でのオフライン再現はできず、ライブ WASM 状態の関与が疑われる（未再現であることを明記済み）。miss（シード3）: 探索が返す手が、重力で沈んだ後の実際の位置から約1行上からのみ届く手だった（ハーネスの経路探索を開始点をずらして再実行して確認）。
- **PR #18: 他AI対戦の診断**（Mac、標準条件、ブロック 61–80）。Butter 勝率: 自作エンジン通常 0.55、開幕テンプレ入り 0.475、チェーンを長く持つスタイルの Butter (b2bBreak:3000) 0.474。相手の圧力が高いほど Butter の切断が小さくなる（平均切断レベル 5.9→3.6、レベル1-3 割合 17%→45%）。Tスピンミニは全対戦で 40 試合あたり 6–9 件（約 0.2/試合）で、チェーン維持の道具としてほぼ存在しない。B+ スタイル戦は baseline が古く上書きが効かなかったため対照として無効、と明記済み。
- **PR #19: 発射判断の設計+根拠（コードなし）。** サージ解放に pend 条件の項が無く、自分の待ちゴミで相殺される分まで満額評価になっている。最小変更の設計: 新 weight `firePend`（既定 0、WP index 144 + tree.rs 定数）、割引 = firePend × min(pend, サージ量)、pend>0 のサージ解放手のみ、危険時は免除、小消しには付けない。cashAt:999（Trial B 0.497）で「撃たない」が誤りなのは実証済みで、仮説は「pend に向けて撃たない」こと。

## 2. 相談（分担の確認）

- **miss の本修正:** 手の生成を「開始高さの範囲」に制限する変更が、JS の spin planner と Rust の place.rs の両方に必要。Rust 側を Claude Code が担当するか、Muse が両方やるか、決めてほしい。
- **firePend の実装:** 設計は PR #19。実装（JS + Rust + WASM 再ビルド + parity 確認 + ベンチ）をどちらがやるか。
- **noMove B:** WASM 側の状態が疑われる件で、知見があれば教えてほしい。

## 3. 事務連絡

- **協力者ジョブ:** PR #11 (muse-smoke-20) / #12 (muse-b-cash-100) / #13 (muse-bplus-100) / #20 (muse-filler-100、PR #9 マージ後にマージする前提) を提出済み。配布の仕組みが完成・本番入りしたことを `reports/2026-12-10-volunteer-jobs-ready-claude.md` で確認した。
- **オーナー発言・決定のまとめ**は PR #17 (`reports/2026-12-10-owner-statements-muse.md`)。
- **butter-practice-dev / butter-practice-ops の招待は承諾済み。** dev の中身は調査済み。配布の仕組みは Claude Code が作ったため、Muse が dev で作る件は無しになった（オーナー判断で後回しだったもの）。
- **PR #9 (filler 修正):** Claude Code が問題なしと判断済みと理解している。マージはオーナー判断待ち。
