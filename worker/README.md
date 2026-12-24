# Cloudflare Workers での配信（#532）

Nagi を Cloudflare Workers Free で配信するための Worker と手順です。要件は [SEO-20](../openspec/specs/seo-deployment/spec.md#seo-20)・[AUTH-01](../openspec/specs/auth-session/spec.md#auth-01)、判断の理由は [seo-deployment の設計 D12](../openspec/specs/seo-deployment/design.md) と change `move-hosting-to-cloudflare-workers` にあります。共有画像は Worker では描かず、Zorin の OG サービス（[og/README.md](../og/README.md)）へ中継します。**OG サービスが動いていることが前提です。**

```text
要求 → 静的アセットにあれば Cloudflare がそのまま返す（Worker を起動しない）
     → 無ければ Worker（worker/index.ts）
         /blog/did:*         生成済みの記事を `%3A` に直したパスで引く
         vercel.json の表     redirect・rewrite（/200、/api/spa、AppView への中継、/api/missing-asset）
         /api/<カード>        OG サービスへ鍵を付けて中継（5秒で既定画像へ）
         それ以外             404
       → 応答に vercel.json の headers を付ける
```

| Worker            | ブランチ  | 公開先                                  | デプロイのコマンド                   |
| ----------------- | --------- | --------------------------------------- | ------------------------------------ |
| `nagi-client`     | `main`    | route `nagi.suibari.com/*`（fail open） | `npm --prefix worker run deploy`     |
| `nagi-client-dev` | `develop` | カスタムドメイン `nagi-dev.suibari.com` | `npm --prefix worker run deploy:dev` |

route とカスタムドメインは `wrangler.jsonc` に書かず、ダッシュボードで付けます。切り替えと戻しを、デプロイと分けるためです。

## 手元で動かす

```sh
npm ci && npm ci --prefix worker
WORKERS_CI=1 NAGI_DEPLOY_ENV=production npm run build
node worker/gen-assets-config.mjs build
printf 'NAGI_OG_KEY=<鍵>\n' > worker/.dev.vars
npm --prefix worker run dev       # http://127.0.0.1:8794
node scripts/compare-deploy-routes.mjs https://nagi.suibari.com http://127.0.0.1:8794
```

型チェックは `npm --prefix worker run check`、テストはリポジトリ直下の `npx vitest run worker` です。

## 1. nagi-dev を Workers へ移す（オーナーの操作）

1. Cloudflare のダッシュボードで **Workers & Pages → Create → Import a repository** を選び、`suibari/nagi_client` をつなぎます。
   - Worker の名前：`nagi-client-dev`（`wrangler.jsonc` の `env.dev.name` と一致させる）
   - 本番のブランチ：`develop`
   - Build command：`npm ci && npm ci --prefix worker && npm run build && node worker/gen-assets-config.mjs build`
   - Deploy command：`npm --prefix worker run deploy:dev`
   - Root directory：`/`（リポジトリ直下）
   - **Builds for non-production branches を無効**にする（D4）
   - Workers Builds は Build command の前に、`pnpm-lock.yaml` を見て `pnpm install --frozen-lockfile` を自動で実行します。pnpm の版は `package.json` の `packageManager`（Corepack）で固定してあります。既定の pnpm 9 では `pnpm-workspace.yaml` の `overrides` が読まれず、frozen の導入に失敗します。
2. **Settings → Build → Build variables and secrets** に入れます。
   - `NAGI_DEPLOY_ENV=preview`
   - `NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com`
   - `PUBLIC_APPVIEW_URL=https://nagi-api.suibari.com`
   - `PUBLIC_VAPID_KEY=`（空。キーは残す。SEO-17）
   - そのほか、Vercel の Preview に入っている `PUBLIC_*` を写す。`PUBLIC_UMAMI_WEBSITE_ID` は不要です。
3. **Settings → Variables and Secrets** に secret `NAGI_OG_KEY` を入れます（OG サービスと同じ値）。ビルド変数とは別の欄です。
4. 一度ビルドを走らせ、成功することを確かめます。この時点では、どこにも公開されません（`workers_dev: false`）。
5. **Settings → Domains & Routes → Add → Custom domain** で `nagi-dev.suibari.com` を付けます。Vercel 向けの既存の DNS レコードを置き換えるよう求められます（ここで nagi-dev が Vercel から Workers に切り替わります）。
6. 確かめます。
   - `node scripts/compare-deploy-routes.mjs https://nagi.suibari.com https://nagi-dev.suibari.com`（差のうち、ホストの違いと `s-maxage` の見え方は問題ありません。下の「既知の差」）
   - `node scripts/check-share-images.mjs https://nagi-dev.suibari.com`
   - `curl -sI https://nagi-dev.suibari.com/ | grep -i x-robots-tag` が `noindex, nofollow`（SEO-16）
   - `curl -s https://nagi-dev.suibari.com/client-metadata.json` の `client_id` が nagi-dev
   - ブラウザで、サインイン・再読み込み後の復元・投稿とリアクション・ログアウト。Bluesky に nagi-dev の投稿 URL を貼ってカードを見る
   - Cloudflare の Worker の **Metrics**：1日の起動回数、エラー
7. **未確認の2点**を確かめます。
   - develop に何か入れて再デプロイした後も、カスタムドメインが残っているか（設定ファイルに route が無い `wrangler deploy` の扱いは、公式文書に書かれていません）。消えた場合は、`env.dev` に `"routes": [{ "pattern": "nagi-dev.suibari.com", "custom_domain": true }]` を足す PR を出します。
   - 同じリポジトリの2つの Worker に、別々の本番ブランチを設定できたか。できなければ、develop だけ GitHub Actions から `wrangler deploy --env dev` します（調査メモ §4）。
8. 1週間見てから、Vercel の Domains から `nagi-dev.suibari.com` を外します。

戻すとき：カスタムドメインを外し、Vercel 向けの DNS レコード（CNAME）を戻します。

## 2. 本番を Workers へ切り替える（オーナーの操作）

1. 同じ手順で Worker `nagi-client` を作ります。
   - 本番のブランチ：`main`、Deploy command：`npm --prefix worker run deploy`
   - Build variables：`NAGI_DEPLOY_ENV=production` と、Vercel の Production に入っている `PUBLIC_*`（`PUBLIC_UMAMI_WEBSITE_ID` を含む）。`NAGI_CLIENT_ORIGIN` は入れない
   - secret：`NAGI_OG_KEY`
   - **Builds for non-production branches を無効**にする
2. **Settings → Build → Deploy Hooks** で `main` のフックを作り、URL を控えます。
3. 切り替え：ゾーン suibari.com の **Workers Routes → Add route** で `nagi.suibari.com/*` → `nagi-client` を足し、上限を超えたときの扱いを **Fail open** にします。既存の DNS レコード（Vercel 向け、プロキシ有効）はそのまま残します。
4. 同時に、AppView の `NAGI_CLIENT_DEPLOY_HOOK_URL` を 2. の URL に替えます（ブログ公開時の再ビルド）。
5. 1〜2週間、次を見ます。Worker の起動回数（10万/日に対する割合）、エラー（1027・1102）、`og/deploy/observe.sh`、Umami、OAuth 診断、毎日の共有画像の点検、`scripts/compare-deploy-routes.mjs`。
6. 2週間後（D7）に Vercel のプロジェクトを止めます。

戻すとき：Workers Routes から `nagi.suibari.com/*` を消します。DNS は触りません。AppView のフックの URL も Vercel のものへ戻します。

戻す目安：OAuth のサインインかトークン更新の失敗、共有画像の点検の失敗、5xx・1027・1102 が続く、未知の URL が404にならない（SEO-05）、OG の時間切れが続く。

## 既知の差（Vercel との突き合わせで出るもの）

- `/api/spa` の応答の `Cache-Control` に `s-maxage` が見えます。Vercel は自分の CDN で使って外さず、Workers ではそのまま届きます。ブラウザは `s-maxage` を使わないので、害はありません。
- 転送（`/about.html`・`/settings/about`・`/blog/<did>`）の本文が空になり、セキュリティのヘッダーが付きます。`.html` 付きの URL は308でなく307で転送します。
- 本番のゾーンの設定で、`/robots.txt`・`/client-metadata.json`・画像に長いブラウザ向けのキャッシュが付いています。Workers の静的アセットにも効くかは、nagi-dev で見ます。効かなくても、静的アセットは起動に数えないので費用は変わりません。
- Range 要求には206でなく200を返します（効果音は全体を読むので影響しません）。
