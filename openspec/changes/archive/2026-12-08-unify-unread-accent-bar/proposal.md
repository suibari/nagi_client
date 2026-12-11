# Proposal

## Why

未読の通知に付くはずの左のアクセントバー（未読の線）が表示されていない。線の指定は `inset 3px 0 0 var(--accent), var(--shadow-card)` だが、テーマの更新で `--shadow-card` が `none` になった。CSSでは `none` を他の影と並べて書けないため、宣言全体が無効になっている。同じ書き方のフィードのカード・右サイドバーのニュース・ラジオの枠でも線が出ていない。ニュース一覧のカードだけは別の書き方のため、線が出ている。

線の指定は部品ごとに書き写されて4か所にあり、1か所の変更が他へ伝わらなかったことが原因でもある。

## What Changes

- 未読の通知（Nagiのタブ・Blueskyのタブ）に、左のアクセントバーを再び表示する。
- フィードのカードには線を出さない。区切り線と同時に見るとくどくなるため。境目は「ここまで読んだ」の区切り線（FEED-14）で示す。
- 右サイドバーのニュースとラジオの枠には線を出さない。未読を優先して選ぶなどの判定は今のまま残す。
- ニュース一覧（`/news`）のカードの線は今のまま表示する。
- 線の指定を共通のスタイル1か所にまとめ、対象を通知とニュース一覧のカードに絞る。

## 非対象

- 既読の判定・保存・同期。
- ナビのバッジ、Blueskyタブの印、新着ボタン。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `notifications-unread` — NOTIFY-11「未読の通知の線」を追加する。
- `feed-thread` — FEED-13・FEED-14で、フィードのカードに線を出さず、未読と既読の境目を区切り線だけで示すことを明記する。

## Impact

`src/routes/styles/tokens.css` の `--shadow-card` と、`components.css` の未読の指定を変える。`NewsCard.svelte`・`NewsSidebarContent.svelte`・`RadioContent.svelte` から個別の線の指定を外す。AppView・lexicon・保存されるデータは変えない。
