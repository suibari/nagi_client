# Proposal

## Why

Vercel Hobbyの上限に近づいており、Cloudflare Workers Freeへ移る（#527・#532）。Workers Freeは1要求あたりのCPUが10msまでで、OGカードの描画（1枚78〜188ms、Piでは580〜1,025ms）は収まらない。Workers Paid（$5/月）は使わない（2026-12-24 オーナー決定）。そこでOGカードの描画をVercel・Workersの外へ出す。

置き場所はAppView（Pi）ではなく、Zorin（suibari-zorin）の別サービスにする（2026-12-24 オーナー決定、#532のD9）。AppViewはIndexerとAPIでビューを作るところで、OG生成は表示層の仕事なので切り離す。Zorinが止まったときは、カードが既定の共有画像に劣化するだけでNagi本体は止まらない。この劣化を受け入れる（同日 オーナー決定）。

## What Changes

- 5種のOGカード（profile・post・advent・wrapped・omikuji）の描画コードを `api/` から `og/cards/` へ移す。描画の結果（画素・ヘッダー・非公開の境界）は変えない。
- `og/` に描画サービスを置く。Node の HTTP サーバーで、描画は worker_threads で行う。同時に描くのは既定で2枚、待ちは16件まで、受け付けてから4.5秒で諦める。前段だけが知る鍵をヘッダーで受け取り、無い要求には描かない。
- Vercelの `api/*-card` を、鍵を付けてOGサービスへ中継する関数にする。URL・rewrite・キャッシュのヘッダーは変えない。OGサービスが5秒以内に返さない・混んでいる・落ちている・鍵が合わないときは、保存させない307で既定の共有画像（`/nagi_ogp.jpg`）へ逃がす。
- 描画に要るデータは従来どおりAppViewの公開API（https://nagi-api.suibari.com）から取る。AppViewのリポジトリには手を入れない。

置かないもの：Workersへの移行（別のchange）、AppView内での描画、描画の見た目の変更、OGサービス用のキャッシュ層、お知らせ。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `seo-deployment` — SEO-19（共有画像の描画サービスと劣化）を追加する。

## Impact

- コード：`og/`（新規、カードのコードの移動先とサービス）、`api/*-card.ts`（中継）、`api/_og-relay.ts`、`vite.config.ts`（テストの対象）、`package.json`（`check:og`）。
- 運用（オーナー）：Zorinへのsystemdユニットの設置、Cloudflare Tunnelへのホスト名 `nagi-og.suibari.com` の追加、Vercelの環境変数 `NAGI_OG_ORIGIN`・`NAGI_OG_KEY`（Production・Preview）の設定。手順は `og/README.md`。
- 利用者から見える変化は無い想定。Zorinの停止中は、新しく作られる共有カードが既定の画像になる。
- お知らせは同梱しない。
