# Proposal

## Why

ブログ一覧のカバー画像とアバターは、AppView の `/api/blob/<did>/<cid>` が返す原寸の blob をそのまま表示している。一覧を開くと表示件数分の原寸画像（カバーは数百KB、アバターは数百KBのPNGもある）をダウンロードすることになり、表示が遅く、自宅サーバーの AppView にも負荷がかかる。#343 でブログ一覧が2カラムになり、一度に読むサムネイルが増えた。 [#345](https://github.com/suibari/nagi_client/issues/345)

## What Changes

- 一覧系の小さな表示では、Bluesky の画像 CDN（`cdn.bsky.app`）の縮小版を読む。AppView には手を入れない（オーナーの決定）。
  - ブログ一覧・検索のブログカードのカバー：`feed_thumbnail`
  - アバター（`Avatar` 部品を使う全箇所）：通常・小サイズは `avatar_thumbnail`、大サイズ（プロフィール見出し）は `avatar`
  - Bluesky の API が返すアバター（`cdn.bsky.app/img/avatar/…`）も、通常・小サイズでは `avatar_thumbnail` に置き換える
- 縮小版を取得できなかったら、その画像だけ原寸（`/api/blob` などの元の URL）に切り替える（オーナーの決定）。
- 原寸を使う箇所には縮小版を混ぜない：記事ページの本文・カバー、投稿の画像と拡大表示、編集、クロスポスト、カード画像の描画。
- CSP の `img-src` はすでに `https:` を許可しているので変更しない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `media-processing` — MEDIA-07 を追加し、一覧系の画像を縮小版で読む範囲と、取得できないときの原寸への切り替えを定める。

## Impact

`BlogCard`、`Avatar`、新しい URL 変換の小さなモジュール（`$lib/media/thumbnail.ts`）。閲覧者のブラウザが `cdn.bsky.app` へ画像を取りに行くようになる（従来もBlueskyの利用者のアバターや投稿画像は同じCDNから読んでいた）。AppView の呼び出し・PDS への書き込み・保存されるデータ・認証は変えない。
