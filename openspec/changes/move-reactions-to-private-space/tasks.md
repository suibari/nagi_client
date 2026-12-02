# Tasks

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate move-reactions-to-private-space --strict` で検証する。

## 2. 前提（別リポジトリ、ここでは実施しない）

- [ ] 2.1 lexiconに `com.suibari.nagi.private.reaction` を定義し、space型宣言 `com.suibari.nagi.private` の `collections` に加えて公開する。
- [ ] 2.2 AppViewがspaceのリアクションを取り込み、公開リアクションと合わせて表示・通知・おすすめに使う。保存先がNagiに戻った人からの取り込み依頼も受け付ける（API-13）。
- [ ] 2.3 AppViewの `ReactionView` で、送り手を対象の所有者にだけ返す（API-14）。rkeyの決め方をクライアントと揃える。

## 3. クライアント

- [x] 3.1 `private-space/records.ts` にリアクションのコレクションとrkey（`reaction` + U+0000 + subject + U+0000 + 絵文字のキーのSHA-256）を加え、AppViewと一致することを単体テストで確かめる。
- [x] 3.2 リアクションの作成を保存先で振り分ける（space→spaceへ書いて取り込み依頼、Nagi→公開repo、移行中→送らない）。spaceの権限不足は公開repoへ逃がさず再認可へ案内する。単体テストで、保存先が自分のPDSのときに `com.atproto.repo.*` を呼ばないことを確かめる（FEED-13）。
- [x] 3.3 取り消しを `viewerReactionUri` の形（`at://`／`at:space/`）で振り分ける。spaceの権限が無いときの再認可を加える（FEED-14・AUTH-09）。
- [x] 3.4 「データの保存先」の移るもの・戻す前の説明・できることにリアクションの文言を加え、i18n（日本語・英語）を足す（PREF-04・PREF-06・PREF-08）。

## 4. 仕上げ

- [ ] 4.1 主仕様（feed-thread・appview-protocol・preferences-profile・auth-session）と各 `design.md` を実装に合わせ、AppViewが送り手を全員へ返していた点を `known-gaps.md` で扱うか確かめる。
- [ ] 4.2 `pnpm check`・単体テスト・`openspec validate --all --strict` を通す。2026-12-02時点で、`pnpm check` の失敗は `@types/node` が無いテストファイルだけ、単体テストの失敗は変更前からある `session-boundary.test.ts` の3件だけ。
- [ ] 4.3 AppView（2.2・2.3）が本番に出てからクライアントを出す。先に出すと、移行した人のリアクションが受け手に届かない。
