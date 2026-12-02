# Tasks

## 1. AppView（別リポジトリ）

- [x] 1.1 `orca worktree create` でAppViewの作業ツリーを用意する
- [x] 1.2 `moderationWorker` の絵文字の反映で、`reject` でも `nagiEmojis` の行を消さず判定結果を記録する。表示の経路が判定を見ないことをテストで確認する
- [x] 1.3 `searchEmojis`・意味検索・`resolveEmojiAliases` の条件に「現在の `cid` で判定が `allow`」を加える。判定待ち・`label`・`reject`・`reject-invalid` が出ないことをテストで確認する
- [x] 1.4 `moderation_decisions` の `reject` から過去に消した絵文字を特定し、元のPDSから取り直すスクリプト（`emoji:restore-moderated`）を用意する。legacy の再判定も同じスクリプトで行う（design D6）。読み取りだけの件数確認モードを付けた
- [ ] 1.4a 本番で `emoji:restore-moderated` を件数確認モードで実行し、件数を利用者に確認してから `--apply` で実行する
- [ ] 1.5 AppViewを本番へ反映する

## 2. クライアント

- [x] 2.1 本人のPDSにある絵文字が、AppViewの候補に無くても本人の候補・検索に出ることを既存のテストで確認し、無ければ追加する
- [x] 2.2 `pnpm test`・`pnpm check` を確認する

## 3. 仕様書の同期

- [x] 3.1 `emoji-tags`・`appview-protocol` のspec.mdとdesign.mdを実装と一致させる。`moderation-privacy` のdesignに、絵文字そのものではなく使われ方を受け取った人の判断で扱う方針を加える
- [x] 3.2 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` が通ることを確認する

## 実施記録

- AppView（ブランチ `suibari/report-moderation-299`）：unitテストは568件成功・1件失敗（変更前から失敗している既存の1件）。使い捨てのローカルDB（`nagi_emoji_test`）で、判定待ち・legacy・ラベル付き・rejectの絵文字が `searchEmojis`・意味検索・`resolveEmojiAliases` に出ない結合テストを追加し、既存の10件とあわせて成功した。`emoji:restore-moderated` は使い捨てDBで件数確認と `--apply` を試した。ワーカーの `applyDecision` が行を消さないことは、DBに通すテストを書いていない。
- クライアント：本人の絵文字がAppViewの候補に無くても本人の候補に出ることを `emojiSearch.test.ts` に追加した。
- 1.5・1.4a（本番反映と本番での実行）は利用者が行う。

## Workflow follow-up

- 主仕様（EMOJI-02・API-17）とdesign.mdは実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- 1.4a（本番での `emoji:restore-moderated`）と1.5（AppViewの本番反映）は利用者が実施する。アーカイブの時点では未実施。
