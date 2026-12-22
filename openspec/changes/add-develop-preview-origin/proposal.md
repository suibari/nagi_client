# Proposal

## Why

Nagiの開発は各PRを `main` へ直接マージしている。今後は `develop` ブランチへ変更を集め、まとめて `main` へ出す運用へ移りたい。その前に、`develop` のPreviewで本番と同じAppView・PDS・データに対してOAuthでサインインし、実地で確かめられる必要がある（issue #500、2026-12-22にオーナー承認）。

いまのPreviewはVercelの固定ブランチURLをOAuthの正規originにしている。`nagi-dev.suibari.com` を `develop` へ割り当てても、OAuthの初期化で固定ブランチURLへ移ってしまう。

## What Changes

- Previewのビルドで環境変数 `NAGI_CLIENT_ORIGIN` があれば、それを正規originにする。Vercelでは `develop` ブランチのPreviewにだけ `https://nagi-dev.suibari.com` を設定する。ブランチ名では判定しない（2026-12-22 オーナー決定）。
- `NAGI_CLIENT_ORIGIN` が無いPreviewは、従来どおり固定ブランチURL（`VERCEL_BRANCH_URL`）を使う。
- 本番は環境変数を読まず、コード内の定数 `https://nagi.suibari.com` のままにする。本番のmetadataとログインは変わらない。
- ビルドに埋め込むOAuth設定と `/client-metadata.json` は同じoriginから組み立てる（従来どおり）。
- `nagi-dev.suibari.com` の全レスポンスに `X-Robots-Tag: noindex, nofollow` を付ける（ホスト条件付きのヘッダー）。
- PreviewのPushは `PUBLIC_VAPID_KEY` を空にして無効にする（本番との二重通知を防ぐ）。
- Previewで作る共有URLが `nagi-dev.suibari.com` になることは、Preview用として許容し仕様に書く。canonical・OGP・sitemapは本番originのまま。
- AppView API・lexicon・DB変更の後方互換の原則を、このリポジトリのOpenSpec（appview-protocol）に正本として置き、READMEから参照する。

置かないもの：本番originの環境変数化、常設のPreview AppView、本番と分けたテスト用DB、OGPやcanonicalのnagi-dev化、すべてのPRの `develop` 集約への即時切り替え。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-01（Previewの正規originを `NAGI_CLIENT_ORIGIN` で指定できる）。
- `seo-deployment` — SEO-16（Previewのnoindex）、SEO-17（PreviewのPush・共有URL・アクセス解析）を追加。
- `appview-protocol` — API-37（AppView API・lexicon・DB変更の後方互換）、API-38（新しい項目が無いときのクライアント）を追加。

## Impact

- `src/lib/oauth/deployment.ts`（originの解決）、`vercel.json`（ホスト条件付きnoindex）、README（デプロイ手順と後方互換の原則への参照）。
- Vercelの設定（オーナー）：`develop` ブランチのPreviewにだけ `NAGI_CLIENT_ORIGIN` を設定し、Previewの `PUBLIC_VAPID_KEY` を空にし、`nagi-dev.suibari.com` を `develop` に割り当てる。
- AppView（bot-tan-core）：CORSが `https://nagi-dev.suibari.com` を許すかをデプロイ後に確かめる。このリポジトリからは確認できない。
- `nagi-dev` からの投稿・リアクションは本番データに書き込まれる。OAuthのセッションは本番originと別になり、初回は同意し直しになる。
- お知らせは同梱しない。
