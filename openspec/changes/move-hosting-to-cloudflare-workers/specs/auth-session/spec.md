# Spec Delta

## MODIFIED Requirements

### Requirement: AUTH-01 正規originと遅延初期化

クライアントは本番では https://nagi.suibari.com をOAuthの基準にしなければならない（MUST）。本番の基準はコード内の定数とし、環境変数で変えない。Previewでは、環境変数 NAGI_CLIENT_ORIGIN があればそのoriginを、無ければVercelの VERCEL_BRANCH_URL の固定ブランチoriginを基準にする（2026-12-22 オーナー決定）。本番かPreviewかは、Vercelでは VERCEL_ENV、Cloudflare Workers Buildsでは NAGI_DEPLOY_ENV（`production` か `preview`）で決める（2026-12-24、#532）。Workers BuildsでNAGI_DEPLOY_ENVが無い・不正なら構成エラーとし、本番のclient_idを名乗らせない。Workers BuildsのPreviewは NAGI_CLIENT_ORIGIN を必須とする（固定ブランチURLに当たるものが無い）。NAGI_CLIENT_ORIGIN は `develop` ブランチのPreviewにだけ設定し、ブランチ名では判定しない。client_idは /client-metadata.json、callbackは /oauth/callback とし、ビルドに埋め込むOAuth設定とmetadataは同じoriginから組み立てる。Previewのoriginが無い・不正なら構成エラーとする。IndexedDBを開くOAuthクライアントはブラウザ内だけで生成し、共有する。

#### Scenario: Previewの固有URLから開く

- **WHEN** loopback以外の非正規originで認証を開始する
- **THEN** pathname・query・hashを保って正規originへ移動する

#### Scenario: 静的生成

- **WHEN** ブラウザのlocationが無い
- **THEN** OAuthクライアントを生成しない

#### Scenario: developのPreviewをnagi-devで開く

- **WHEN** NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com を設定したPreviewを、固定ブランチURLやコミット固有URLで開く
- **THEN** pathname・query・hashを保って https://nagi-dev.suibari.com へ移動する
- **AND** /client-metadata.json は client_id `https://nagi-dev.suibari.com/client-metadata.json`、client_uri `https://nagi-dev.suibari.com`、redirect_uris `["https://nagi-dev.suibari.com/oauth/callback"]`、client_name `Nagi Preview`、本番と同じscopeを返す

#### Scenario: develop以外のPreview

- **WHEN** NAGI_CLIENT_ORIGIN を設定していないPreviewをビルドする
- **THEN** 従来どおり VERCEL_BRANCH_URL の固定ブランチoriginを基準にする

#### Scenario: 本番に環境変数が残っている

- **WHEN** 本番のビルドに NAGI_CLIENT_ORIGIN が設定されている
- **THEN** 値を読まず、https://nagi.suibari.com のmetadataとcallbackを使う

#### Scenario: Previewに本番originを設定した

- **WHEN** Previewのビルドで NAGI_CLIENT_ORIGIN が https://nagi.suibari.com か、httpやパス・クエリ・ポート付きなどhttpsのoriginでない値になっている
- **THEN** 構成エラーとしてビルドを止める

#### Scenario: Previewの値を消した

- **WHEN** Previewのビルドで NAGI_CLIENT_ORIGIN が空白だけになっている
- **THEN** 未設定とみなし、固定ブランチoriginを基準にする

#### Scenario: Cloudflareのnagi-devをビルドする

- **WHEN** Workers Buildsで NAGI_DEPLOY_ENV=preview と NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com を設定してビルドする
- **THEN** https://nagi-dev.suibari.com を基準にし、Vercelのnagi-devと同じmetadataを返す

#### Scenario: Workers Buildsで指定を忘れた

- **WHEN** Workers Buildsで NAGI_DEPLOY_ENV を設定せずにビルドする
- **THEN** 構成エラーとしてビルドを止める
