# Tasks

## 1. 仕様

- [x] 1.1 AUTH-01・SEO-08の変更とSEO-20の追加を差分仕様に書く。

## 2. 実装

- [x] 2.1 `worker/`（Worker・表の解釈・wrangler設定・`_headers`/`_redirects` の生成）を作る。
- [x] 2.2 `/api/spa` とカードの中継の中身を分け、VercelとWorkerから使う。
- [x] 2.3 `NAGI_DEPLOY_ENV` による本番・Previewの判定を入れ、Umamiの本番の判定に使う。
- [x] 2.4 手順（`worker/README.md`）と突き合わせのスクリプト（`scripts/compare-deploy-routes.mjs`）を置く。

## 3. 検証と同期

- [x] 3.1 単体テスト：表の解釈、振り分け、カードとblobの中継とキャッシュの指定、ビルドに無いチャンク、`:` を含む記事、知らないURL、デプロイ先の判定。
- [x] 3.2 Cloudflare向けにビルドし、`wrangler dev` で本番と同じパスを突き合わせる。`client-metadata.json` がバイト単位で一致することを確かめる。
- [x] 3.3 主仕様・design.md・known-gapsを実装と一致させる。

## 4. nagi-devと本番（オーナー）

- [ ] 4.1 `nagi-client-dev` を作り、nagi-devを切り替えて確かめる（`worker/README.md`）。
- [ ] 4.2 `nagi-client` を作り、本番のrouteを足して観察する。AppViewのデプロイフックを替える。
- [ ] 4.3 2週間後にVercelを止める。
- [x] 4.4 プライバシーポリシー（日英）のホスティング事業者をCloudflareに替え、Vercel Web Analyticsの記述を外す。更新日を改める（2026-12-25、オーナーの指示）。
