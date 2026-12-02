# Tasks

## 1. クライアント

- [ ] 1.1 `ReactionBar` のリアクションの絵文字（付け外しのボタンと読み取り専用の表示）に `contextMenuTrigger` を付け、`EmojiContextMenu` と通報の `ReportDialog` を開く
- [ ] 1.2 お気に入りの追加・解除を全件ピッカーと同じ関数で行い、満杯のときは追加できないことを示す
- [ ] 1.3 右クリック・長押しでリアクションを付け外ししないこと、他人のカスタム絵文字にだけ通報が出ることを、E2Eで確認する
- [ ] 1.4 `pnpm test`・`pnpm check`・関連するE2Eを確認する

## 2. 仕様書の同期

- [ ] 2.1 `emoji-tags` のspec.mdとdesign.mdを実装と一致させる
- [ ] 2.2 `openspec validate --all --strict` と `comment-catalog --check` が通ることを確認する
