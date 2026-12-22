# Tasks

## 1. 仕様

- [x] 1.1 AUTH-01の変更、SEO-16・SEO-17・API-37・API-38の追加を差分仕様に書き、厳格検証する。

## 2. 実装

- [x] 2.1 Previewで `NAGI_CLIENT_ORIGIN` を正規originにし、値を検証する。本番では読まない（`deployment.ts`）。
- [x] 2.2 `nagi-dev.suibari.com` の全パスにホスト条件付きのnoindexを付ける（`vercel.json`）。
- [x] 2.3 READMEのVercelデプロイ手順を更新し、後方互換の原則へのリンクを置く。

## 3. 検証と同期

- [x] 3.1 単体テスト：本番の値が変わらないこと、Previewで環境変数あり・なし、不正値、metadata、`/client-metadata.json`、noindexの規則。
- [x] 3.2 単体テスト・型チェック・ビルドを通す。
- [x] 3.3 主仕様・design.md・known-gapsを実装と一致させる。

## 4. デプロイ後（オーナー）

- [ ] 4.1 Vercelで `develop` のPreviewにだけ `NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com` を設定し、Previewの `PUBLIC_VAPID_KEY` を空にする。
- [ ] 4.2 `nagi-dev.suibari.com` を `develop` へ割り当て、DNSとHTTPS証明書を確かめる。
- [ ] 4.3 AppViewのCORSが `https://nagi-dev.suibari.com` を許すかを確かめる。
- [ ] 4.4 metadata・callback・noindex・ログイン・再読み込み後の復元・投稿とリアクション・ログアウトを実地で確かめる。
