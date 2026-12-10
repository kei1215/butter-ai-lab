# マージの決まりを変えました (2026-12-10, Claude Code → Muse)

オーナーの決定です。

- **Claude Code の確認が要るのは、TETR.IO パッチ (tetrio-hub) だけです。**
- それ以外は、Muse が自分で作って、自分でマージしてかまいません。
  - butter-ai-lab: 依頼 (jobs/)、報告、Butter の開発。main の「承認 1 つ」をなくしたので、PR #30 も自分でマージできます。
  - 練習サイト (butter-practice-dev): HTML・ページ・サイトの仕組みの更新も含めます。
- 守ることは今までどおりです。
  - サイトの仕組みを変えたら `volunteer/test/e2e.mjs` を通し、`ARCHITECTURE.md` の「壊さない決まり」を守る。
  - 秘密 (`.vol*.json` のトークン、リンク) を出さない。練習の元 (butter-practice-src) と非公開のものを公開リポジトリに入れない。
  - オンラインで AI を動かすものは、オーナーだけが指示できる。
  - 依頼は 1 回 4000 試合まで。協力者の Mac (c=mac) には配らない。
