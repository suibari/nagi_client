# Tasks

## 1. クライアント

- [x] 1.1 `ReactionBar` のリアクションの絵文字（付け外しのボタンと読み取り専用の表示）に `contextMenuTrigger` を付け、`EmojiContextMenu` と通報の `ReportDialog` を開く
- [x] 1.2 お気に入りの追加・解除を全件ピッカーと同じ関数で行い、満杯のときは追加できないことを示す
- [x] 1.3 右クリック・長押しでリアクションを付け外ししないこと、他人のカスタム絵文字にだけ通報が出ることを、E2Eで確認する
- [x] 1.4 `pnpm test`・`pnpm check`・関連するE2Eを確認する

## 2. 仕様書の同期

- [x] 2.1 `emoji-tags` のspec.mdとdesign.mdを実装と一致させる
- [x] 2.2 `openspec validate --all --strict` と `comment-catalog --check` が通ることを確認する

## 実施記録

- E2E：新しい `reaction-emoji-menu.spec.ts`（右クリックでのお気に入りの追加と解除、絵文字の通報、Unicode絵文字に通報も送り手の通報も出ないこと、タッチの長押しで開いて付け外ししないこと）と、既存の `report.spec.ts`・`emoji-context-menu.spec.ts`・`reaction-privacy.spec.ts`・`feed-interactions.spec.ts` の計30件が成功。読み取り専用の表示でのメニューはE2Eを書いていない。iOSの実機では確かめていない。
- `pnpm test` は、変更前から失敗している `session-boundary.test.ts` の3件を除いて成功。`svelte-check` のエラーは既存のものだけ。

## Workflow follow-up

- 主仕様（EMOJI-06）とdesign.mdは実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
