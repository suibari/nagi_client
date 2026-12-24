# Proposal

## Why

Vercel Hobbyの上限に近づいている（#527）。調査（#532、`docs/cloudflare-migration-plan.md`）の結果、Cloudflare Workers Freeで、恒常費用を増やさずに移れると判断した。OGカードの描画はZorinのOGサービスへ出した（`move-og-cards-to-render-service`、SEO-19）。2026-12-24、オーナーはD1〜D10を推奨案で決めた（D9のみ変更）。

## What Changes

- `worker/` を足す。静的アセットはCloudflareが先に返し、アセットに無い要求だけをWorkerが `vercel.json` の表で扱う：rewrite・redirect・headers、`/api/spa` のOGP差し込み、カードのOGサービスへの中継、`/api/blob` と記事の検証用のAppViewへの中継、ビルドに無いチャンクの保存させない404、`:` を含むブログ記事のパス。
- ビルドの後に、`vercel.json` の headers・redirects から `_headers`・`_redirects` を作る（`worker/gen-assets-config.mjs`）。移行の間、表は `vercel.json` の1つだけにする。
- `/api/spa` とカードの中継の中身を、Vercelの関数とWorkerの両方から使える形に分ける（`api/_spa-shell.ts`・`api/_og-relay.ts` の `fetchCard`）。Vercelでの応答は変えない。
- 本番かPreviewかの判定に、Workers Builds用の `NAGI_DEPLOY_ENV` を足す（AUTH-01）。Workers Buildsで無ければビルドを止める。
- Vercel Web AnalyticsはVercelで配信するビルドでだけ読み込む（SEO-08）。Workersでは `/_vercel/insights` が無く、読み込むたびにWorkerの起動を1回使うため。
- 2つのWorker：本番 `nagi-client`（main）、nagi-dev `nagi-client-dev`（develop、`--env dev`）。routeとカスタムドメインは設定ファイルに書かず、ダッシュボードで付ける。

置かないもの：本番のroute・DNS・Vercelの停止（オーナーの操作）、develop以外のPreview（D4）、Workers Paid・Workers Cache（D2）、`vercel.json` を捨てたWorker専用の表への書き換え（Vercelを止めた後に判断する）、プライバシーポリシーの文面の変更（下記）。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-01（Workers Buildsでの本番・Previewの判定）。
- `seo-deployment` — SEO-08（Vercel Web AnalyticsはVercelのビルドだけ）を変え、SEO-20（Cloudflare Workersでの配信）を足す。

## Impact

- コード：`worker/`（新規）、`api/_spa-shell.ts`（新規）、`api/spa.ts`・`api/_og-relay.ts`（中身を分ける）、`src/lib/oauth/deployment.ts`、`vite.config.ts`、`src/routes/+layout.ts`、`src/app.d.ts`、`scripts/compare-deploy-routes.mjs`（新規）。
- 運用（オーナー）：Cloudflareで2つのWorkerを作り、ビルドの設定・ビルド変数・secretを入れる。nagi-devのカスタムドメインを切り替える。本番のrouteを足す。AppViewのデプロイフックのURLを替える。手順は `worker/README.md`。
- プライバシーポリシーはVercel Web Analyticsへの送信を書いている。Workersへ移ると送らなくなる。文面の改め方と時期はオーナーが決める（Vercelを止めるとき、D7の後を推奨）。
- 利用者から見える変化は無い想定。お知らせは同梱しない。
