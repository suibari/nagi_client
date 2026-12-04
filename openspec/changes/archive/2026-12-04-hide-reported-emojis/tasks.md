# Tasks

## 1. クライアント

- [x] 1.1 絵文字を出さないかの判定（本人のミュート・全体非表示、送り手本人の例外）を1つの関数にまとめ、単体テストを書く
- [x] 1.2 `BluemojiMedia` を、全体非表示のときだけ名前の文字に替えるようにする
- [x] 1.3 `ReactionBar` で、ミュートした絵文字と全体非表示の絵文字のリアクションを除く（全体非表示の送り手本人には文字と案内で残す）
- [x] 1.4 通知画面で、ミュートした絵文字・全体非表示の絵文字のリアクション通知を除く
- [x] 1.5 `QuickEmojiPalette` のお気に入り・最近と、`EmojiPicker` のお気に入りから除く（データは残す）
- [x] 1.6 設定のミュート画面と `EmojiFavoritesEditor` で、ミュートした絵文字を `:名前:` の文字で示す
- [x] 1.7 非表示にした絵文字のURIを端末に控え、一覧が届く前と取得の失敗時に使う。全データ削除で消す
- [x] 1.8 `pnpm test`・`pnpm check`・関連するE2Eを確認する

## 2. 仕様書の同期

- [x] 2.1 `moderation-privacy` の spec.md と design.md、known-gaps（通知の未読の印）を実装と一致させる
- [x] 2.2 `openspec validate --all --strict` と `comment-catalog --check` が通ることを確認する

## 実施記録

- 単体テスト：`hiddenEmoji.test.ts`（リアクション・お気に入りと最近・通知の除外、全体非表示の送り手の例外）を追加した。`pnpm test` は既存の `session-boundary.test.ts` の3件を除いて成功。
- E2E：`reaction-emoji-menu.spec.ts` に、絵文字を通報したあとリアクションから `:neko:` の文字も含めて消えるテストを追加した。`report`・`emoji-context-menu`・`reaction-emoji-menu` の16件が成功。
- `pnpm check` のエラー27件は、変更前と同じ件数（Node型定義の欠落など既存のもの）。
- 主仕様（MOD-06・MOD-07）とdesign.md（D7）、known-gaps（通知の未読の印）は実装と同時に同期した。
- 端末の控え：`mutes.test.ts` に、一覧が届く前・取得の失敗時に控えで除くこと、届いたら控えを置き換えることのテストを追加した。

## Workflow follow-up

- 主仕様（MOD-06・MOD-07）・design.md（D7）・known-gapsは実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- 全体のvalidateで失敗する `spec/emoji-tags` と `change/track-signup-funnel` は、この変更の前から失敗しており、今回の範囲外。
- E2Eの `bsky-notifications.spec.ts`（いいねの一覧）と `emoji-permissions.spec.ts`（503 not_configured）の失敗も、変更を退避した状態で同じく失敗することを確かめた。
