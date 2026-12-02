# Tasks

## 1. lexicon・AppView（別リポジトリ）

- [ ] 1.1 `com.suibari.nagi.private.mute` の `subjectType` に `post`・`reaction`・`emoji` を足し、`nagi.mutes` の種類を広げる（`report_hides` を外す）
- [ ] 1.2 `setMute` と space の取り込みで新しい種類を検証し、移行・戻す・退会時の削除がミュートと同じく効くことをテストで確認する
- [ ] 1.3 `loadMutes` と応答の除外を、新しい種類のミュートから読むようにする。`getMutes` に投稿・リアクション・絵文字の一覧を足す
- [ ] 1.4 `createReport` から `hideForMe` を、`getReportHides`・`deleteReportHide` を外す（permission setを含む）
- [ ] 1.5 AppViewを本番へ反映する（lexiconの公開を含む）

## 2. クライアント

- [ ] 2.1 通報が届いたあとに `setMute` で保存し、保存に失敗したら非表示にできなかったことを伝える
- [ ] 2.2 spaceへの書き込み（`setMuteImpl`・`muteRkey`）で新しい種類を受け付ける
- [ ] 2.3 ミュートの一覧を `getMutes` から読み、解除を `setMute` で行う。設定画面の見出しを「ミュートした投稿・リアクション・絵文字」にする
- [ ] 2.4 プライバシーポリシー（日英）を追記し、`legal/meta.ts` の更新日を改める
- [ ] 2.5 `pnpm test`・`pnpm check`・関連するE2Eを確認する

## 3. 仕様書の同期

- [ ] 3.1 `moderation-privacy`・`preferences-profile`・`appview-protocol` のspec.mdとdesign.md、known-gapsを実装と一致させる
- [ ] 3.2 `openspec validate --all --strict` と `comment-catalog --check` が通ることを確認する
