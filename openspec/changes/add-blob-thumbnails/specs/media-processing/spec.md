# Spec Delta

## ADDED Requirements

### Requirement: MEDIA-07 一覧の画像は縮小版で読む

ブログカードのカバーとアバターは、AppView の blob（`/api/blob/<did>/<cid>`）を指すとき、Bluesky の画像CDNの縮小版（`https://cdn.bsky.app/img/<preset>/plain/<did>/<cid>@jpeg`）で表示しなければならない（MUST）。カバーは `feed_thumbnail`、アバターは大サイズで `avatar`、それ以外で `avatar_thumbnail` を使う。Bluesky の API が返す原寸寄りのアバター（`cdn.bsky.app/img/avatar/…`）も、大サイズ以外では `avatar_thumbnail` で表示する。縮小版を取得できなければ、その画像だけ元の URL に切り替える。記事ページの本文・カバー、投稿の画像と拡大表示、編集、クロスポスト、カード画像の描画には縮小版を使わず、元の URL のままにする。

#### Scenario: ブログ一覧のカバー

- **WHEN** ブログ一覧または検索結果のブログカードにカバー画像がある
- **THEN** CDN の `feed_thumbnail` の URL で表示し、AppView の原寸 blob は読まない

#### Scenario: 一覧のアバター

- **WHEN** フィードや一覧で AppView の blob を指すアバターを表示する
- **THEN** CDN の `avatar_thumbnail` の URL で表示する
- **AND** プロフィール見出しの大きいアバターは CDN の `avatar` の URL で表示する

#### Scenario: 縮小版を取得できない

- **WHEN** CDN が縮小版を返さない（PDS に届かない、CDN 側で配信されない など）
- **THEN** その画像を元の URL（AppView の `/api/blob`）で表示し直す
- **AND** 他の画像の縮小版の表示は続ける

#### Scenario: blob 以外の画像

- **WHEN** 画像の URL が AppView の blob でも Bluesky CDN のアバターでもない
- **THEN** URL を変えずにそのまま表示する

#### Scenario: 原寸を使う画面

- **WHEN** 記事ページの本文・カバー、投稿の画像や拡大表示、編集画面、クロスポスト、カード画像の描画で画像を扱う
- **THEN** 縮小版の URL を使わず、元の URL を使う
