# Cloudflare移行スパイク（#532）

[調査メモ](../../docs/cloudflare-migration-plan.md) の数値を出したコード。**本番には使わない。deployもしない**（`wrangler dev` と `wrangler deploy --dry-run` だけを使う。Cloudflareのアカウントには接続しない）。

| ファイル                                                                     | 役割                                                                                                                                                                                           |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prepare-og.mjs`                                                             | `@vercel/og` 1.0.1 の edge 版を `vendor/og/` に写し、workerd で動かない2か所（トップレベルの `fetch(import.meta.url)`、`process.env.NODE_ENV`）を書き換える                                    |
| `worker.ts`                                                                  | static assets＋Worker の入口。`api/*.tsx`・`api/spa.ts`・`api/missing-asset.ts` を変更せずに呼ぶ                                                                                               |
| `adapter.ts`                                                                 | Vercel の `req.query`/`res.setHeader` 形式を `Request`/`Response` に包む                                                                                                                       |
| `vercel-routes.ts`                                                           | `vercel.json` の rewrites/headers を Worker 側で解釈する                                                                                                                                       |
| `gen-cf-config.mjs`                                                          | `vercel.json` の headers/redirects を `build/_headers`・`build/_redirects` に写す                                                                                                              |
| `memo-fetch.ts`・`fixtures.ts`                                               | 計測用。外部取得を2回目からメモリで返す。本番にデータが無いふりかえり・おみくじは固定データ                                                                                                    |
| `bench-node-entry.ts`・`bench-workerd.mjs`・`bench-spa-entry.ts`・`diff.mjs` | CPU時間・所要時間・画素差の計測                                                                                                                                                                |
| `worker-free.ts`・`wrangler.free.jsonc`                                      | **Workers Free 構成**（改訂版）。OG カードは描かずに AppView（`OG_ORIGIN`）へ中継し、失敗時は既定画像へ 307。`/__spike/bench` は I/O をメモリ上の偽物にして同じ処理を n 回まわす計測専用の経路 |
| `appview-og-server.ts`                                                       | AppView 側の `/api/og/*` の代役。既存の `api/*.tsx` を Node の http サーバーから呼ぶ                                                                                                           |
| `cdp-profile.mjs`                                                            | wrangler dev の inspector に CDP でつなぐ CPU プロファイル。**workerd のプロファイラは fetch の待ち時間も JS として数えるため、CPU 時間の根拠には使っていない**（記録として残す）              |

## 手順

```sh
# リポジトリのルートで、本番の AppView を使って静的ビルドを作る（.env.local より環境変数が優先される）
PUBLIC_APPVIEW_URL=https://nagi-api.suibari.com PUBLIC_APPVIEW_DIRECT=false \
  PUBLIC_VAPID_KEY= PUBLIC_UMAMI_WEBSITE_ID= npx vite build

cd spikes/cf-og
npm install
node prepare-og.mjs
node gen-cf-config.mjs                      # build/_headers と build/_redirects を書く
npx wrangler deploy --dry-run --outdir dist # バンドルサイズ
npx wrangler dev --port 8799 &              # ローカル workerd

# 現行と同じ Node 版で基準値を取る
npx esbuild bench-node-entry.ts --bundle --platform=node --format=esm --jsx=automatic \
  --outfile=dist-node/bench.mjs --external:@vercel/og \
  --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"
node dist-node/bench.mjs
node bench-workerd.mjs          # workerd 側（wrangler dev に送る）
node diff.mjs                   # 画素差。結果と PNG は ~/.cache/cf532/ に出る

npx esbuild bench-spa-entry.ts --bundle --platform=node --format=esm --outfile=dist-node/spa.mjs
node dist-node/spa.mjs          # /api/spa のメタ差し替えの CPU
```

Workers Free 構成（改訂版）：

```sh
npx esbuild appview-og-server.ts --bundle --platform=node --format=esm --jsx=automatic \
  --outfile=dist-node/og-server.mjs --external:@vercel/og \
  --banner:js="import{createRequire}from'module';const require=createRequire(import.meta.url);"
node dist-node/og-server.mjs &                                          # :8790（AppView の代役）
npx wrangler deploy -c wrangler.free.jsonc --dry-run --outdir dist-free  # 21.87 KiB
npx wrangler dev -c wrangler.free.jsonc --port 8798 --inspector-port 9230 &
curl "http://127.0.0.1:8798/__spike/bench?n=2000&path=%2Fprofile%2Fdid%3Aplc%3A..."  # 1要求あたりの ms
```

Pi での描画 CPU は、`dist-node/bench.mjs`・`cases.mjs`・`@vercel/og` の dist を Pi の `~/.cache/cf532-pi/` に置き、`N=10 nice -n 19 node bench.mjs` で測った（サービスには触れない）。

計測では本番の AppView・Google Fonts・Bluesky CDN・jsDelivr（Twemoji）へ読み取りの GET を送る。
