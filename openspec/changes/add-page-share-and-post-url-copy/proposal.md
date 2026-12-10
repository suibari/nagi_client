# Proposal

## Why

シェアの共通部品（UI-13）は季節イベントと名刺にしかなく、読み物であるブログ・ニュースのページにシェアの導線がない。ポストのURLをコピーするメニューもないため、ポストを紹介するにはアドレスバーからURLを拾う必要がある。Blueskyへクロスポストしたポストには、NagiとBlueskyの2つのURLがある。 [#374](https://github.com/suibari/nagi_client/issues/374)

## What Changes

- ブログ記事・ニュースの個別ページで、読み終えた位置（共有する内容の直後）にシェアの操作（UI-13の4つ）を置く。ゲストにも出す。
- スレッド詳細にはシェアの操作を置かない。スレッドは人と人の会話であり、末尾のシェアボタンは安心して表現できる、のんびりした空気というNagiの考え方に合わないため（オーナー決定、2026-12-10）。
- シェアの文は、ブログは記事タイトル、ニュースはニュースのタイトルとする。共有するURLはNagiのページで、ニュースも外部記事ではなくNagiのニュースページとする。
- 未ログイン向けのNagi紹介の位置は変えない。紹介が内容の直後にあるニュースでは、シェアの操作を紹介の後ろに置く。
- ポストのメニューに、表示している文脈に合わせたURLのコピーを1つ加える。Nagiの画面のポストは「NagiのURLをコピー」、Blueskyのフィードの投稿は「BlueskyのURLをコピー」とする。クロスポストの有無で2つの項目を並べない（オーナー修正、2026-12-10）。
- `share_click` の `share_kind` に `blog`・`news` を加え、日英のプライバシーポリシーを改める。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `ui-platform` — UI-13の対象にブログ・ニュースの個別ページを加え、スレッド詳細を対象外と明記する。
- `feed-thread` — FEED-16（Nagiの画面のポストのURLのコピー）を加える。
- `bluesky-integration` — BSKY-17（Blueskyの画面の投稿のURLのコピー）を加える。
- `blog-publication` — BLOG-09（記事のシェア）を加える。
- `news-chronicle` — NEWS-12（ニュース個別ページのシェア）を加える。
- `seo-deployment` — SEO-12の `share_kind` の許可値を増やす。

## Impact

ブログ個別・ニュース個別の各ページ、ポストのメニュー（ChatBubble・BskyPostCard）、`src/lib/share/`、日英の文言とプライバシーポリシーに影響する。ニュースカード内の既存の共有ボタン（NEWS-03、外部記事URL）とラジオの共有（RADIO-04）、AppView、OGPは変えない。
