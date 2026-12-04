# Tasks

## 1. bot（別リポジトリ）

- [x] 1.1 `orca worktree create` で作業ツリーを用意し、通常の返事の生成で、長さ（`short`・`normal`・`long`）に応じた文の数をプロンプトで指示する。値がなければ `normal` とする
- [x] 1.2 上限の文数を超えた出力を文の切れ目で切る処理を加え、ユニットテストで確認する
- [x] 1.3 本番と同じGemmaを、短め・ふつう・長めのそれぞれで複数回（各5回以上、内容の違う投稿で）実際に呼び、出力の長さと読みやすさを確かめて文数を調整する。モックだけで済ませない。出力の例を実施記録に残し、利用者に確認してもらう
- [ ] 1.4 1.3の確認が済んでから、既定値（`normal`）の短縮を先に本番へ出す
- [x] 1.5 日記・ゼンカツなど通常の返事以外の生成が変わらないことをテストで確認する

## 2. AppView（別リポジトリ）

- [x] 2.1 preferencesに `replyLength` を追加し、取得・保存・不正な値の拒否をテストで確認する
- [x] 2.2 botが返事を作るときに `replyLength` を渡す。未設定の利用者では `normal` になることを確認する
- [ ] 2.3 AppViewを本番へ反映する

## 3. クライアント

- [x] 3.1 `appview.ts`・`types.ts` の設定の型に `replyLength` を加える
- [x] 3.2 設定画面の「botたん」グループに「返事の長さ」の行と設定ページを追加する（ログインが必要、保存失敗の表示は返信の頻度と同じ）。i18n（ja/en）を追加する
- [x] 3.3 設定ページのE2Eを追加し、`pnpm test`・`pnpm check` を確認する

## 4. 仕様書の同期

- [x] 4.1 `preferences-profile` のspec.mdとdesign.mdを実装と一致させる
- [x] 4.2 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` が通ることを確認する

## 実施記録

- bot・AppViewの作業ツリーは `bsky-affirmative-bot/bot-reply-length`（ブランチ `suibari/bot-reply-length`）。
- 1.1・1.2：`packages/bot_brain/src/ai/replyLength.ts` に文の分割・切り詰め・指示文を置き、肯定返信（`generateAffirmativeWord`）と会話返信（`conversation`）の長さの指示を差し替えた。Nagiの `createNagiReply` で `followers.reply_length` を読み、生成後に切る。会話の記憶にも切った後の本文を残す。3行日記では読まない。
- 1.3：本番と同じモデルを自宅内のOllamaで実際に呼び、変更前と各段階を確かめた。結果と出力例は `llm-samples.md`。短め・ふつうは指示した文数をほぼ守り、切り詰めは14件中2件（短め）だけだった。利用者は結果の提示を受けてアーカイブを指示した（2026-12-04）。
- 2.1：`followers.reply_length`（`drizzle/0112_followers_reply_length.sql`、本番は drizzle-kit push）と、lexiconの `getPreferences`・`putPreferences` に `replyLength` を加えた。
- テスト：bot_brain 678件、nagi_appview 574件、nagi_bot_server 127件、database 123件、bsky_bot_server 48件が成功。クライアントはE2Eの `bot-reply-length.spec.ts`（2件）が成功し、`pnpm check` の変更ファイルにエラーはない。スマホ幅（390px）の画面も確認した。
- 出す順序：`followers` 全体を select する処理がある（`followers.reply_length` をスキーマに足したので、列が無いDBでは失敗する）。必ず **DBのpush → bot → AppView → クライアント** の順に出す。botだけ出せば、未設定の人は「ふつう」になるので既定の短縮（1.4）はそこで効く。
- 未実施：1.4（既定値の短縮を先に本番へ出す）、2.3（AppViewの本番反映。lexiconの公開 `lex:publish` と DB の push を含む）。クライアントはAppViewの後に出す。

## Workflow follow-up

- 主仕様（PROFILE-02）とdesign.md（D8）は実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- 1.4・2.3（bot・AppViewのコミットとdeploy.shでの本番反映。DBのpushとlexiconの公開を含む）は利用者が実施する。クライアントの本番反映はその後に行う。
