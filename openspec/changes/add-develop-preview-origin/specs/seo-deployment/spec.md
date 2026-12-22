# Spec Delta

## ADDED Requirements

### Requirement: SEO-16 Previewのnoindex

`develop` ブランチのPreview（https://nagi-dev.suibari.com）は、検索結果に載せてはならない（MUST NOT、2026-12-22 オーナー決定）。このホストのすべてのレスポンスに、noindexを含む `X-Robots-Tag` を付ける。Previewは公開で到達できる検証用の環境であり、noindexはアクセス制限ではない。本番ホストのヘッダーは変えない。

#### Scenario: nagi-devのページを取得する

- **WHEN** https://nagi-dev.suibari.com の任意のパス（トップ、生成済みの記事、/client-metadata.json を含む）を取得する
- **THEN** レスポンスに noindex を含む `X-Robots-Tag` が付く

#### Scenario: 本番のページを取得する

- **WHEN** https://nagi.suibari.com の生成済みの記事を取得する
- **THEN** ホスト条件のnoindexは付かず、従来どおり索引できる

### Requirement: SEO-17 PreviewのPush・共有URL・アクセス解析

PreviewではPushを無効にしなければならない（MUST、2026-12-22 オーナー決定）。Previewのビルドは `PUBLIC_VAPID_KEY` を空にし、Push購読を作らない。本番の購読を上書き・重複させない。

Previewで開いているoriginから作る共有URLは、`nagi-dev.suibari.com` になってよい（2026-12-22 オーナー決定）。canonical・OGPの画像・sitemap・お知らせの絶対URLは本番originのままとし、Previewのoriginにしてはならない（MUST NOT）。アクセス解析はSEO-08の条件に従い、Previewの利用をUmamiの集計に含めない。

#### Scenario: PreviewでPushの設定を開く

- **WHEN** Previewで通知の設定を開く
- **THEN** Pushを使えない環境として扱い、購読を作らない

#### Scenario: Previewでシェアする

- **WHEN** nagi-devでふりかえりのシェアのリンクをコピーする
- **THEN** リンクは `https://nagi-dev.suibari.com` で始まる。リンク先のcanonicalとOGPの画像は本番originを指す
