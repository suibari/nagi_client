# Tasks

## 1. lexicon・AppView（別リポジトリ）

- [x] 1.1 `com.suibari.nagi.private.mute` の `subjectType` に `post`・`reaction`・`emoji` を足し、`nagi.mutes` の種類を広げる（`report_hides` を外す）
- [x] 1.2 `setMute` と space の取り込みで新しい種類を検証し、移行・戻す・退会時の削除がミュートと同じく効くことをテストで確認する
- [x] 1.3 `loadMutes` と応答の除外を、新しい種類のミュートから読むようにする。`getMutes` に投稿・リアクション・絵文字の一覧を足す
- [x] 1.4 `createReport` から `hideForMe` を、`getReportHides`・`deleteReportHide` を外す（permission setを含む）
- [ ] 1.5 AppViewを本番へ反映する（lexiconの公開を含む）

## 2. クライアント

- [x] 2.1 通報が届いたあとに `setMute` で保存し、保存に失敗したら非表示にできなかったことを伝える
- [x] 2.2 spaceへの書き込み（`setMuteImpl`・`muteRkey`）で新しい種類を受け付ける
- [x] 2.3 ミュートの一覧を `getMutes` から読み、解除を `setMute` で行う。設定画面の見出しを「ミュートした投稿・リアクション・絵文字」にする
- [x] 2.4 プライバシーポリシー（日英）を追記し、`legal/meta.ts` の更新日を改める
- [x] 2.5 `pnpm test`・`pnpm check`・関連するE2Eを確認する

## 3. 仕様書の同期

- [x] 3.1 `moderation-privacy`・`preferences-profile`・`appview-protocol` のspec.mdとdesign.md、known-gapsを実装と一致させる
- [x] 3.2 `openspec validate --all --strict` と `comment-catalog --check` が通ることを確認する

## 実施記録

- AppView（ブランチ `suibari/report-moderation-299`）：unitテストは570件成功・1件失敗（変更前から失敗している既存の1件）。spaceのミュートのレコードの取り込みで、投稿・リアクション・絵文字を受け付け、形の崩れたものと自分のリアクションを拒むテストを追加した。使い捨てのローカルDBで、投稿・リアクションのミュートの保存・一覧・解除と、表示・通知からの除外の結合テストが成功した。
- クライアント：保存先が自分のPDSならspaceのミュートのレコードに書き、Nagiなら `setMute` を呼ぶことを単体テストで確かめた。E2Eは通報のあとにミュートを保存すること、保存に失敗したときの案内を含め11件が成功。`pnpm test` は既存の `session-boundary.test.ts` の3件を除いて成功。
- 2.4：プライバシーポリシー（日英）のミュート設定と通報の説明に追記し、更新日を2026-12-03に改めた。
- 1.5（本番反映とlexiconの公開）は利用者が行う。

## Workflow follow-up

- 主仕様（MOD-06・API-18・PREF-04）とdesign.mdは実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- 1.5（AppViewの本番反映とlexiconの公開）は利用者が実施する。アーカイブの時点では未実施。
