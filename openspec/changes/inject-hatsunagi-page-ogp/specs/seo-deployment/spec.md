## ADDED Requirements

### Requirement: SEO-22 外部へ告知するページのリンクカード

外部のサービスで告知するページのURLは、JavaScriptを実行しない取得でも、初期HTMLに `title`・`description`・`og:title`・`og:description`・`og:url`・`og:image` を持たなければならない（MUST、2027-01-01 オーナー決定）。そのために、`/api/spa?kind=...` でshellに差し込むか、プリレンダする。shellをそのまま返す `/200` へのrewriteのまま告知してはならない（MUST NOT）。問い合わせで差し込みの種類（`kind`）を変えられてはならない（MUST NOT）。索引の可否（SEO-01）は変えない。

初凪のページ（`/hatsunagi`）は差し込みで満たす。文はおみくじ1枚の公開ページ（SEASON-12）と同じものを使い、画像はサイト共通の画像にする。`og:url` は問い合わせの無い `https://nagi.suibari.com/hatsunagi` とする。

#### Scenario: 初凪のページを告知する

- **WHEN** リンクカードの取得側が、JavaScriptを実行せずに `/hatsunagi` を取得する
- **THEN** 200の初期HTMLに、初凪の `title`・`description`・`og:title`・`og:description` と、`og:url`・`og:image` がある

#### Scenario: 流入元の問い合わせを付けて告知する

- **WHEN** 取得側が `/hatsunagi?utm_source=x` を取得する
- **THEN** 問い合わせの無いURLと同じ初期HTMLを返す

#### Scenario: 英語のリンクを告知する

- **WHEN** 取得側が `/hatsunagi?lang=en` を取得する
- **THEN** `title`・`description`・`og:title`・`og:description` が英語になる

#### Scenario: プレビューのURLを取得する

- **WHEN** 取得側が `/hatsunagi?preview=1` を取得する
- **THEN** `/hatsunagi` と同じ初期HTMLを返し、プレビューの中身は含めない
