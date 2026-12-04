# Tasks

## 1. lexicon・AppView・bot（別リポジトリ `bsky-affirmative-bot`）

- [x] 1.1 `orca worktree create` でAppViewの作業ツリーを用意する
- [x] 1.2 本番の `emoji_author` の記録の件数と対象を確かめ、全体非表示に変えてよいか利用者に確認する
- [x] 1.3 作者単位の措置を全体非表示として扱う（`action` を `hide` に揃える移行、リアクション・通知・本文の `operatorHidden`、画像の配信停止、候補の除外）。結合テストで確認する
- [x] 1.4 全体非表示の照会（API-21）をlexiconとAppViewに加える。渡していないURIや作者を返さないことをテストで確認する
- [x] 1.5 botたんの自動リアクション・歓迎の絵文字の条件を、AppViewの候補の条件と共有の部品にまとめ、全体非表示と作者単位の措置を除く。テストで確認する
- [x] 1.6 Discordの作者単位のボタンと確認の文言を「作者の絵文字をすべて全体非表示」に改める
- [ ] 1.7 AppView・bot・discord_botを本番へ反映する（lexiconの公開を含む）

## 2. クライアント

- [x] 2.1 絵文字の文脈メニューに「絵文字ミュート」を加える（他人のカスタム絵文字だけ）。i18n（ja/en）を足し、E2Eで確認する
- [x] 2.2 ミュートの設定画面と関連する文言を「絵文字ミュート」に揃える
- [x] 2.3 全体非表示の判定から、リアクションを付けた本人の例外をなくす（`hiddenEmoji.ts`・`ReactionBar`）
- [x] 2.4 全体非表示の照会（API-21）を呼び、結果をアカウントごとに端末へ控える。お気に入り・最近・本人の絵文字の候補（パレットの検索・初期候補、ピッカーの一覧、`:` 補完）から除く
- [x] 2.5 お気に入りの編集画面で、全体非表示の絵文字を `:名前:` の文字で示して外せるようにする
- [x] 2.6 `/emoji` の一覧で、全体非表示の本人の絵文字に全体非表示であることを示す
- [x] 2.7 EMOJI-02・EMOJI-06・EMOJI-07・MOD-06・MOD-07のシナリオを単体テストまたはE2Eで確認し、`pnpm test`・`pnpm check` を確認する

## 3. 仕様書の同期

- [x] 3.1 `moderation-privacy` の design.md に「絵文字の扱いの原則」（このchangeのD1）を加え、D5〜D7から参照する。主仕様に絵文字の措置の一覧表を加える
- [x] 3.2 `emoji-tags`・`moderation-privacy`・`appview-protocol` の spec.md と design.md、known-gaps を実装と一致させる
- [x] 3.3 プライバシーポリシーのミュートの説明に絵文字ミュートが含まれているか確かめる（MOD-05）
- [ ] 3.4 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` を確認する

## 実施記録

- AppView（ブランチ `suibari/unify-emoji-moderation`）：作者単位の措置を全体非表示として判定する `operatorHiddenEmojis` を足し、リアクション・通知の `operatorHidden` と画像の配信停止に使った。候補とbotたんの自動リアクション・歓迎の絵文字は、共有部品 `notOperatorHiddenEmoji`（`packages/database`）で同じ条件にした。照会 `com.suibari.nagi.getOperatorHiddenEmojis`（API-21）は認証なしのGETで、permission setには加えていない。Discordの作者単位のボタンは操作名 `exclude` を残し、AppViewが `hide` として記録する。CHECK制約は移行中の互換のため `emoji_author` に `hide` と `exclude` の両方を許し、手動適用用のSQL（`0111_nagi_emoji_author_hide.sql`）で既存の `exclude` を `hide` に揃える。
- AppViewのテスト：unit（nagi_appview 571件、nagi_bot_server 126件、discord_bot 11件、nagi-lexicon 26件）が成功。使い捨てのローカルDBで、`reportActions.postgres.test.ts`（作者単位の全体非表示のリアクション、照会が渡したURIだけに答えること、旧ボタンの `exclude` を `hide` で記録することを追加）8件、`emojiSemanticSearch.postgres.test.ts` 11件、`reactionNotice.postgres.test.ts` 6件が成功。botたんの自動リアクションの条件はDBを通すテストを書いていない（型チェックのみ）。
- クライアント：`pnpm test` は既存の `session-boundary.test.ts` の3件を除いて成功（`hiddenEmoji.test.ts` を新しいルールに書き直し、`mutes.test.ts` に絵文字ミュートの保存と巻き戻しを追加）。`pnpm check` のエラー26件はすべて変更していないファイルの既存のもの。E2Eは `reaction-emoji-menu`（メニューからの絵文字ミュート、全体非表示の自分のリアクションを出さないことを追加）・`emoji-context-menu`・`report` の18件と、`blog-reactions`・`profile-reaction-owner`・`reaction-privacy`・`advent-muted` が成功。`emoji-permissions.spec.ts` は `__SVELTEKIT_APP_VERSION__ is not defined` で実行ごとに違うテストが落ちる（テスト環境の既存の問題で、この変更と無関係）。
- 全体非表示の照会の結果でお気に入り・最近から外れること、`/emoji` の全体非表示の表示、作者本人の候補から外れることは、単体テストの範囲で確かめ、E2Eは書いていない。
- 1.2：本番（2026-12-04）の運営の措置は投稿の全体非表示1件と絵文字の全体非表示2件だけで、`emoji_author` の記録は無かった。作者単位の意味の変更で表示が変わる対象は無い。
- 1.7（本番反映、lexiconの公開、0111のSQLの適用）は利用者の確認・作業が要る。
- 3.3：プライバシーポリシー（日英）のミュート設定の説明に、絵文字ミュートしたカスタム絵文字を加え、共通の最終更新日を2026-12-04にした。
