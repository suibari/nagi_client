# Tasks

## 1. AppView（別リポジトリ）

- [ ] 1.1 `orca worktree create` でAppViewの作業ツリーを用意する
- [ ] 1.2 `moderationWorker` の絵文字の反映で、`reject` でも `nagiEmojis` の行を消さず判定結果を記録する。表示の経路が判定を見ないことをテストで確認する
- [ ] 1.3 `searchEmojis`・意味検索・`resolveEmojiAliases` の条件に「現在の `cid` で判定が `allow`」を加える。判定待ち・`label`・`reject`・`reject-invalid` が出ないことをテストで確認する
- [ ] 1.4 `moderation_decisions` の `reject` から過去に消した絵文字を特定し、元のPDSから取り直すスクリプトを用意する。読み取りだけの件数確認モードを付け、対象件数を利用者に確認してから本番で実行する
- [ ] 1.5 AppViewを本番へ反映する

## 2. クライアント

- [ ] 2.1 本人のPDSにある絵文字が、AppViewの候補に無くても本人の候補・検索に出ることを既存のテストで確認し、無ければ追加する
- [ ] 2.2 `pnpm test`・`pnpm check` を確認する

## 3. 仕様書の同期

- [ ] 3.1 `emoji-tags`・`appview-protocol` のspec.mdとdesign.mdを実装と一致させる。`moderation-privacy` のdesignに、絵文字そのものではなく使われ方を受け取った人の判断で扱う方針を加える
- [ ] 3.2 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` が通ることを確認する
