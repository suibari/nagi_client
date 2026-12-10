# Spec Delta

## ADDED Requirements

### Requirement: BSKY-17 Bluesky投稿のURLのコピー

Blueskyのフィード・スレッド・ブックマークに表示しているBlueskyの投稿のメニューに「BlueskyのURLをコピー」を表示しなければならない（MUST）。押すと、その投稿の `https://bsky.app/profile/<did>/post/<rkey>` をコピーし、コピーしたことを画面下の通知で伝える。Nagiのクロスポストのコピーであっても、Blueskyの画面ではBlueskyのURLだけをコピーし、NagiのURLをコピーする項目は並べない。メニューはログイン中で、いいねなどの操作を出しているカードにだけ表示する（BSKY-08）。コピーに失敗したら、失敗したことを通知で伝える。URLのコピーは計測しない。

#### Scenario: Blueskyのフィードの投稿のURLをコピーする

- **WHEN** Blueskyのフィードで投稿のメニューから「BlueskyのURLをコピー」を押す
- **THEN** その投稿の `bsky.app` のURLがクリップボードに入り、「URLをコピーしました」と通知される
- **AND** メニューに「NagiのURLをコピー」は表示されない
