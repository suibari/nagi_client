# Tasks

## 1. 仕様

- [x] 1.1 SEO-19を差分仕様に書く。

## 2. 実装

- [x] 2.1 カードの描画コードとテストを `api/` から `og/cards/` へ移す（中身は変えない）。
- [x] 2.2 OGサービス（`og/server.ts`・`pool.ts`・`render-worker.ts`・`thread-runner.ts`・`main.ts`）を作る。
- [x] 2.3 Vercelの `api/*-card` を中継にする（`api/_og-relay.ts`）。
- [x] 2.4 Zorin用のsystemdユニット・環境変数の例・更新スクリプトと手順（`og/README.md`）を置く。

## 3. 検証と同期

- [x] 3.1 単体テスト：待ちと締め切りと枠の失敗（`og/pool.test.ts`）、鍵・404・405・503・問い合わせの渡し方（`og/server.test.ts`）、中継の成功・既定画像への劣化・環境変数なし・HEAD（`api/_og-relay.test.ts`）、従来の実描画テスト。
- [x] 3.2 Zorinでサービスと中継を動かし、`scripts/check-share-images.mjs` が通ること、本番の画像と画素が一致することを確かめる。
- [x] 3.3 主仕様・design.md・known-gapsを実装と一致させる。

## 4. デプロイと観察（オーナー）

- [ ] 4.1 Zorinにユニットを置き、`nagi-og.suibari.com` をCloudflare Tunnelに足す。
- [ ] 4.2 Vercelに `NAGI_OG_ORIGIN`・`NAGI_OG_KEY` を設定する（Production・Preview）。
- [ ] 4.3 developへマージし、nagi-devで点検する。mainへ出して24時間観察する（`og/README.md` の観察項目）。
