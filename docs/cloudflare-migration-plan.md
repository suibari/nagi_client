# Cloudflare移行計画：Pages/Workersへの移行可否・工数・費用（#532、2026-12-24）

親issue #527（Vercel HobbyのCDN Requestsが1M/1Mに到達）を受けた調査と計画である。**本番のDNS・ドメイン・課金プラン・Cloudflare/Vercelの設定は一切変更していない。** スパイクはこのworktree内の `wrangler dev`（ローカルのworkerd）と `wrangler deploy --dry-run` だけで行い、Cloudflareアカウントには接続していない。本番には、比較のための読み取りGETだけを送った。

## 結論（先に要点）

| 項目                   | 結論                                                                                                                                                                                                                                     |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 移行できるか           | **できる。** 静的配信・rewrite・ヘッダー・`/api/spa`・`/api/blob` 中継・存在しないチャンクの no-store 404・OGカード5本が、ローカルworkerdで動いた。現行との食い違いは2点見つかり、どちらも対処できる（後述）                             |
| 最大の論点（OGカード） | Workers Free の **CPU 10ms/回には収まらない**（現行のNode版で中央値78〜188ms、ローカルworkerdで250〜420ms）。**Workers Paid（$5/月）なら上限30秒（既定）で十分**。見た目の差は目視で区別できない                                         |
| Pages か Workers か    | **Workers（static assets＋Worker）を推奨。** 直近30日のデプロイは576回で、Pages Free の500ビルド/月を超える。Workers Builds の上限はビルド回数でなくビルド時間（3,000分/月）で決まる                                                     |
| 費用                   | **Workers Paid で $5/月**（含まれる枠の数%〜3割程度で収まる見込み）。Vercel Pro は $20＋CDN段階 $20 で実質 $40/月                                                                                                                        |
| 工数                   | 実装3〜5人日（スパイクで骨格はできている）＋オーナー作業半日＋nagi-devでの検証1週間＋本番切り替え後の観察1〜2週間                                                                                                                        |
| 仕様への影響           | AUTH-01（Previewのorigin解決が `VERCEL_ENV`・`VERCEL_BRANCH_URL` 前提）、SEO-04/05（`VERCEL_URL`・Vercelのshell取得）、SEO-16（Vercelのホスト条件ヘッダー）、D8〜D10などの書き換えが要る。**実装前にOpenSpecのchangeを作り、合意を得る** |

## 前提の再確認（issue本文の数値表）

Cloudflare公式ドキュメントを2026-12-24に読み直した。issue本文の数値と違うものは太字にした。

| 項目                     | Free                                                               | Paid                                                       | 出典                                                                                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------ | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 静的アセットのリクエスト | 無料・無制限。Workerを起動しない限り課金も回数計上もしない         | 同左                                                       | [Pricing](https://developers.cloudflare.com/workers/platform/pricing/)、[Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)、[Routing](https://developers.cloudflare.com/workers/static-assets/routing/)（"Requests are only billable if a Worker script is invoked"） |
| Worker実行回数           | 100,000/日（UTC 0時リセット、超過は Error 1027）                   | 月1,000万回込み、超過 $0.30/100万                          | [Limits](https://developers.cloudflare.com/workers/platform/limits/)、[Pricing](https://developers.cloudflare.com/workers/platform/pricing/)                                                                                                                                                                                 |
| CPU時間                  | 10ms/回（たまの超過には余裕があるが、恒常的に超えると Error 1102） | **既定30秒、最大5分**。月3,000万ms込み、超過 $0.02/100万ms | 同上                                                                                                                                                                                                                                                                                                                         |
| Workerのサイズ           | **64 MiB（非圧縮のみ。圧縮後の上限は無い）**                       | 64 MiB                                                     | [Limits](https://developers.cloudflare.com/workers/platform/limits/)                                                                                                                                                                                                                                                         |
| 起動時間                 | 1秒                                                                | 1秒                                                        | 同上                                                                                                                                                                                                                                                                                                                         |
| サブリクエスト           | 50/回                                                              | **10,000/回**                                              | 同上                                                                                                                                                                                                                                                                                                                         |
| メモリ                   | 128 MB                                                             | 128 MB                                                     | 同上                                                                                                                                                                                                                                                                                                                         |
| アセットのファイル数     | 20,000/版                                                          | 100,000/版（Wrangler 4.34以上）                            | 同上                                                                                                                                                                                                                                                                                                                         |
| Workers Builds           | **ビルド時間 3,000分/月、同時1本、1回20分まで。回数の上限は無い**  | 6,000分/月＋$0.005/分、同時6本                             | [Builds limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)                                                                                                                                                                                                                                  |
| Pages のビルド           | 500回/月、同時1本、20分                                            | （Cloudflare Pro で5,000回）                               | [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)                                                                                                                                                                                                                                                     |
| Pages のファイル数       | 20,000/サイト                                                      | 100,000                                                    | 同上                                                                                                                                                                                                                                                                                                                         |
| Workers Paid の料金      | —                                                                  | 最低 $5/月（アカウント単位）                               | [Pricing](https://developers.cloudflare.com/workers/platform/pricing/)                                                                                                                                                                                                                                                       |

Vercel側（比較用）：Hobbyは CDN Requests 1M/月で超過分は購入できない（超えると30日待つか、チームが一時停止されうる）。Proは月額$20（$20分の利用クレジットを含む）。CDNは Flat Rate CDN の最小段階（1M requests・1TB）が込みで、次の段階は **$20/月で10M**。超過すると翌月から上の段階へ移る。出典：[Pricing](https://vercel.com/pricing)、[Hobby](https://vercel.com/docs/plans/hobby)、[Pro](https://vercel.com/docs/plans/pro-plan)、[Flat Rate CDN](https://vercel.com/docs/pricing/flat-rate-cdn)、[Fair use](https://vercel.com/docs/limits/fair-use-guidelines)。

## 1. Vercel固有部分の棚卸し

### `api/` のエンドポイント

| エンドポイント                                                                 | 呼ばれ方                                                                                                                  | Vercel依存                                                                 | 移植                                                                                                         |
| ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `profile-card` / `post-card` / `advent-card` / `wrapped-card` / `omikuji-card` | `og:image` から直接                                                                                                       | `@vercel/og`（1.0.1固定、D9）、Node関数の `req.query`/`res.setHeader` 形式 | `@vercel/og` の edge 版で動いた（§3）。関数本体は変更せず、薄い変換層で包める                                |
| `spa`                                                                          | rewrite（`/profile/:did`、`/thread/:did/:rkey`、`/blog/:did/:rkey`、`/advent`、`/wrapped/:did/:year`、`/hatsunagi/:did`） | `VERCEL_URL` から `/200` を取得（SEO-04）                                  | `env.ASSETS.fetch('/200')` に置き換える。Host入力を取得先に使わない性質はむしろ強くなる（§4）                |
| `missing-asset`                                                                | rewrite（`/_app/immutable/*` でファイルが無いとき）                                                                       | Vercelの「ファイル優先、無ければrewrite」に依存                            | Workers static assets も「アセット一致を先に返し、無ければWorker」なので同じ形になる。no-store 404を確認した |
| `_ogp.ts` 等の共有部                                                           | —                                                                                                                         | `fetch`・`AbortSignal.timeout`・`btoa` のみ                                | workerdでそのまま動いた                                                                                      |

フォントは毎回 Google Fonts からサブセットを取得している（`loadFont`）。workerdでも同じ方式で動く。サブリクエストは1枚あたり最大十数本で、Free の50本にも収まる。

### `vercel.json`

| 種類                     | 件数                                                        | 移行先                                                                                                                                                                                                                                                           |
| ------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| headers                  | 28規則（パターン展開後36）                                  | 静的アセットには `_headers`（上限100規則・1行2,000字。ホスト条件は `https://nagi-dev.suibari.com/*` の絶対URLで書ける）。**`_headers` はWorkerが作った応答には付かない**ため、Workerの応答には同じ表をWorker側で当てる                                           |
| redirects                | 2                                                           | `_redirects`（上限 2,000静的＋100動的）                                                                                                                                                                                                                          |
| rewrites                 | 32（`/200` へ25、`/api/spa` へ6種、外部2、missing-asset 1） | **Workerで扱う。** `_redirects` の200（proxy）は実ファイルの有無にかかわらず先に効くため、Vercelの「ファイルが無いときだけrewrite」と意味が変わる。外部URLへのproxyもできない（[Redirects](https://developers.cloudflare.com/workers/static-assets/redirects/)） |
| `cleanUrls`              | —                                                           | `html_handling: auto-trailing-slash`（既定）で `/about` → `about.html`。`/about.html` へのアクセスはVercelの308に対し307で `/about` へ飛ぶ（実害なし）                                                                                                           |
| `functions.excludeFiles` | —                                                           | 不要                                                                                                                                                                                                                                                             |

スパイクでは `vercel.json` をそのまま読み込んで、rewritesとheadersをWorker側で解釈させた（`spikes/cf-og/vercel-routes.ts`）。本実装では、ルート表を1か所に置き、`_headers`・`_redirects`・Workerのルーティングをそこから生成すると、ずれを防げる。

### 環境変数

| 変数                                          | 使う場所                                              | 時点                                                                                   | 移行時の扱い                                                                                                                                                                                       |
| --------------------------------------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_APPVIEW_URL`・`PUBLIC_APPVIEW_DIRECT` | `src/lib/api/appview.ts` ほか                         | ビルド時（`$env/dynamic/public` は adapter-static では `/_app/env.js` に焼き込まれる） | 値をそのまま Workers Builds のビルド変数へ写す                                                                                                                                                     |
| `PUBLIC_VAPID_KEY`                            | 通知                                                  | ビルド時                                                                               | 本番は同じ値。nagi-devは空（SEO-17）                                                                                                                                                               |
| `PUBLIC_UMAMI_WEBSITE_ID`                     | `vite.config.ts`                                      | ビルド時                                                                               | `VERCEL_ENV === 'production'` の条件を置き換える必要がある                                                                                                                                         |
| `NAGI_CLIENT_ORIGIN`                          | `src/lib/oauth/deployment.ts`                         | ビルド時                                                                               | nagi-dev用のWorkerにだけ設定する                                                                                                                                                                   |
| `VERCEL_ENV`（システム）                      | `vite.config.ts`、`deployment.ts`                     | ビルド時                                                                               | **Cloudflareに同等の変数が無い。** 独自の変数（例：`NAGI_DEPLOY_ENV=production/preview`）へ置き換える                                                                                              |
| `VERCEL_BRANCH_URL`（システム）               | `deployment.ts`（develop以外のPreviewのOAuth origin） | ビルド時                                                                               | **Workers Buildsには `CF_PAGES_URL` 相当が無い**（`WORKERS_CI_BRANCH` 等のみ。[Builds configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/)）。決めてほしいこと D4 |
| `VERCEL_URL`（システム、実行時）              | `api/spa.ts`                                          | 実行時                                                                                 | `env.ASSETS` に置き換え、不要になる                                                                                                                                                                |
| `PUBLIC_DEV_PLC_URL`・`PUBLIC_DEV_PDS_URL`    | 開発のみ                                              | —                                                                                      | 対象外                                                                                                                                                                                             |

本番・PreviewでVercelダッシュボードに入っている値は、リポジトリからは見えない。切り替えの準備でオーナーが写す。

### デプロイフックとビルド

- AppView（`suibari/bot-tan-core`）がブログ公開のたびにVercelのデプロイフックを呼び、本番を再ビルドしている（D8・#457）。Workers Builds にもデプロイフックがあり、上限は1Workerあたり10回/分・アカウントあたり100回/分（[Builds limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)）。**AppView側でフックURLの環境変数を差し替える作業が要る**（別リポジトリ）。
- GitHubのDeployments記録で数えたデプロイは、**直近30日（11/24〜12/24）で576回（Preview 404・Production 172）、多い日で52回**、12/21〜24の4日間で83回だった。デプロイフックによる再ビルドがこの記録に含まれるかは未確認なので、実数はこれ以上の可能性がある。
- ローカルの `vite build` は27秒、成果物は2,275ファイル（ニュース1,500［`MAX_INDEXABLE_NEWS` で上限あり］、`_app` 683、ブログ42）、93MB。依存のインストールを含めて1回2〜3分とみると、576回で1,150〜1,730分になり、Workers Builds Free の3,000分に収まる。ファイル数は上限20,000の約1割で、ニュースには上限があるため急には増えない。#529のチャンク統合で `_app` はさらに減る。

### プレビュー環境

- 現在：`develop` の Preview を `nagi-dev.suibari.com` で公開し、OAuthでサインインできる（AUTH-01・SEO-16・SEO-17）。他のブランチは `VERCEL_BRANCH_URL` のoriginでOAuthできる。
- 移行後の形は §2 と D3・D4 にまとめた。

## 2. Pages と Workers（static assets）の比較

| 観点                              | Pages                                                                                                                                                                                                 | Workers（static assets＋Worker）                                                                                                                                                                                                                                                                                |
| --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ビルド回数                        | **500回/月（Free）。直近30日の576回で超える**                                                                                                                                                         | 回数の上限は無い。3,000分/月                                                                                                                                                                                                                                                                                    |
| プレビューURL                     | `<hash>.<project>.pages.dev`、`<branch>.<project>.pages.dev`                                                                                                                                          | Worker Previews：`<preview名>-<worker>.<subdomain>.workers.dev`（ブランチごとに固定）、カスタムドメイン版は `<preview名>.<任意のドメイン>`（Wrangler 4.135以上）（[Previews](https://developers.cloudflare.com/workers/previews/)）                                                                             |
| develop固定ドメイン               | ブランチ別名に CNAME を向けるだけで `nagi-dev.suibari.com` → `develop.<project>.pages.dev` にできる（[Custom branch aliases](https://developers.cloudflare.com/pages/how-to/custom-branch-aliases/)） | 任意のホスト名をブランチに向ける機能は無い。**developを本番ブランチにした2つ目のWorker（例：`nagi-client-dev`）に `nagi-dev.suibari.com` を付ける**のが素直。同じリポジトリに2つのWorkerをつなげられるかは公式文書に明記が無く、初回設定で確認が要る（だめならdevelopだけGitHub Actionsから `wrangler deploy`） |
| ビルド時の変数                    | `CF_PAGES_BRANCH`・`CF_PAGES_URL` あり                                                                                                                                                                | `WORKERS_CI_BRANCH` 等。デプロイURLの変数は無い                                                                                                                                                                                                                                                                 |
| `_headers`/`_redirects`           | 同じ書式・同じ上限                                                                                                                                                                                    | 同じ書式・同じ上限                                                                                                                                                                                                                                                                                              |
| rewrite（ファイルが無いときだけ） | Functions＋`_routes.json`（100規則）                                                                                                                                                                  | Workerが「アセットに一致しない要求」だけで起動するので、そのまま表現できる。`run_worker_first` で特定パスを先にWorkerへ回せる（100件、否定パターン可）                                                                                                                                                          |
| 動的部分の回数計上                | Pages FunctionsもWorkersの10万/日を共有                                                                                                                                                               | 同じ                                                                                                                                                                                                                                                                                                            |
| 機能差                            | —                                                                                                                                                                                                     | Workers Logs、段階的デプロイ、Vite plugin 等はWorkers側だけ（[Migrate from Pages](https://developers.cloudflare.com/workers/static-assets/migration-guides/migrate-from-pages/)）                                                                                                                               |

**推奨はWorkers。** Pagesの利点はdevelopの固定ドメインが楽なことだけだが、ビルド上限を超える問題のほうが重い。PagesでPreviewのビルドを絞る運用も考えられるが、毎日の開発（Previewで確かめてからマージする運用、#527の前提）と相性が悪い。

## 3. OGカード生成の移植（スパイク）

### やったこと

- `@vercel/og` 1.0.1 には `workerd` 向けの export（edge版）がある。そのままでは、モジュールのトップレベルで `fetch(new URL('./Geist-Regular.ttf', import.meta.url))` を呼ぶため、グローバルスコープでのI/Oを禁じるworkerdでは動かない。`process.env.NODE_ENV` も参照している。**この2行だけを機械的に書き換えた写し**（`spikes/cf-og/prepare-og.mjs`）を `alias` で差し込んだ。satori・resvg・yogaは同じ版のまま。
- `api/*.tsx` は**1行も変えず**、Vercelの `req`/`res` を `Request`/`Response` に包む変換層（`adapter.ts`）を通して呼んだ。
- 計測では、外部取得（AppView・Google Fonts・アバター・Twemoji）を1回目だけ本物で行い、2回目以降はメモリから返した。I/O待ちがほぼ無くなるので、所要時間をCPU時間の近似として扱える。本番にまだデータが無いふりかえり2026とおみくじ2027は固定データを使った。各10回。

### 数値

CPU時間の目安（ms、外部取得を除く2回目以降の10回）

| カード             | 現行と同じNode版：CPU 中央値 / p90 | ローカルworkerd：所要時間 中央値 / p90 |
| ------------------ | ---------------------------------- | -------------------------------------- |
| profile（ja / en） | 130 / 176、113 / 136               | 307 / 324、290 / 317                   |
| post（ja / en）    | 122 / 170、116 / 134               | 255 / 283、251 / 292                   |
| advent（ja / en）  | 111 / 140、119 / 131               | 421 / 437、417 / 460                   |
| wrapped（ja / en） | 97 / 123、78 / 111                 | 304 / 316、303 / 328                   |
| omikuji（ja / en） | 188 / 212、188 / 216               | 402 / 447、409 / 416                   |

- Node版はVercelの関数と同じ実装（`@vercel/og` のNode版）で、`process.cpuUsage()` による値。workerdの値は `wrangler dev`（devtools用のinspectorが常に付く）での実測で、Cloudflare本番のCPU時間はこれより小さい可能性がある。どちらで見ても **Free の10msの8〜40倍**になる。本番のCPU時間は、Paidに上げた後にWorkers Logsの `cpuTime` で確かめる。
- 外部取得を含む初回は、所要時間が0.2〜2.2秒だった。I/O待ちはCPU時間に数えない。

バンドルサイズ（`wrangler deploy --dry-run`）：**合計2,425.84 KiB、gzip後808.71 KiB**（worker.js 908 KB、resvg.wasm 1.38 MB、yoga.wasm 72 KB、既定フォント126 KB）。64 MiBの上限に対して十分小さい。

見た目の差（Node版とworkerd版の同じ入力のPNGをpixelmatchで比較）

| カード  | 知覚できる差（threshold 0.1） | 値が少しでも違う画素 | 最大のチャンネル差 |
| ------- | ----------------------------- | -------------------- | ------------------ |
| profile | 0.017〜0.039%                 | 7.5〜7.8%            | 131                |
| post    | 0.044%                        | 5.3%                 | 97                 |
| advent  | 0.000〜0.001%                 | 35.6%                | 52                 |
| wrapped | 0.017%                        | 5.4〜5.6%            | 153                |
| omikuji | 0.39%                         | 4.0〜4.1%            | 59                 |

3枚を縦に並べた比較画像（Node版・workerd版・差分）で確かめた。違いは文字・アバター・おみくじの縄の斜線の**輪郭のアンチエイリアスだけ**で、配置・フォント・色・改行は同じだった。目視では区別できない。adventの「違う画素35%」は、背景のグラデーションにある1〜2段階の丸め差による。

### 代替案との比較

| 案                                           | 費用  | 良い点                                                                                                      | 悪い点                                                                                                                                                                             |
| -------------------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **A. Workers Paid に全部載せる（推奨）**     | $5/月 | 1つの基盤・1つのデプロイで済む。コードはスパイクのとおりほぼそのまま。CPU上限が30秒（既定）なので余裕がある | 月額がかかる。`@vercel/og` の写しを書き換える処理を保守する（ライブラリを上げるときはD9のとおり実描画で確かめる）                                                                  |
| B. Workers Free＋OGだけVercel（Hobby）に残す | $0    | 費用がかからない。OGのコードはVercelのまま                                                                  | 基盤が2つになる（Vercelの関数のデプロイ、Gitの連携、Hobbyの一時停止の仕組みが残る）。WorkerがVercelへ中継する。Vercel側の回数はOG分だけ（月2万回前後の見込み）なので上限からは遠い |
| C. Workers Free＋OGをAppView（Pi）へ移す     | $0    | 外部の基盤が1つ減る。カードはもともとAppViewのデータに依存している                                          | 別リポジトリでの実装になる。Piの負荷が増え、CPUもx86より遅い。#532の「AppViewは移行対象にしない」に照らして、オーナーの判断が要る                                                  |
| D. 生成結果を長くキャッシュする              | —     | 生成回数が減る                                                                                              | **1回あたりのCPUは減らないので、Freeの10msの問題は解決しない。** 添付つきの投稿カードは仕様上 `no-store`（SEO-03・D2）。A〜Cと組み合わせる補助策にとどまる                         |

## 4. `/api/spa` のOGP注入

- 対象ルートは6種（`/profile/:did`、`/thread/:did/:rkey`、未生成の `/blog/:did/:rkey`、`/advent`、`/wrapped/:did/:year`、`/hatsunagi/:did`）。
- スパイクでは `spa.ts` をそのまま使い、shellの取得だけを `env.ASSETS` に回した。プロフィールとスレッドで、OGPを差し替えたHTMLが200・`X-Robots-Tag: noindex, follow` で返ることを確かめた。
- メタの差し替え（文字列処理）のCPUは**中央値0.016〜0.019ms、p99でも0.4ms**（Node、14KBのshell）。ローカルworkerdでの所要時間は、ASSETSの取得を含めて10〜11msだった。**Freeの10msにも十分収まる。**
- 現行の `s-maxage=300` はVercelのエッジでだけ効いている。Workerは前段キャッシュより先に動くため、移行後この値は効かない（Worker応答をCloudflareのキャッシュに載せるには Cache API 等が要る）。shellは軽いので、キャッシュしなくてよい。

## 5. `/api/blob/*`

- Free プランの Origin Rules では、Host ヘッダーと DNS レコードの上書きが **Enterprise 限定**なので、`nagi.suibari.com/api/blob/*` を別ホストへ振り分けられない（[Origin Rules](https://developers.cloudflare.com/rules/origin-rules/)）。
- **Workerから `fetch` で `nagi-api.suibari.com` へ中継する**のが現実的。スパイクで200・`Cache-Control: public, max-age=86400, immutable` を確認した（ローカル）。
- #530で入れたCache Ruleは `nagi.suibari.com` が対象で、**Workerは前段キャッシュより先に動くため、移行後はこのルールが効かなくなる**。Workerからの `fetch` は宛先ホスト（`nagi-api.suibari.com`）のキャッシュ規則に従う（[Workers and cache](https://developers.cloudflare.com/cache/interaction-cloudflare-products/workers/)）。移行時は、Worker の `fetch` に `cf: { cacheEverything: true, cacheTtl: 86400 }` を付けるか、`nagi-api.suibari.com/api/blob/*` 向けのCache Ruleを足す。
- AppViewへ直結（クライアントが `nagi-api.suibari.com/api/blob` を直接参照する）には切り替えられない。公開済みのstandard.site記事が `https://nagi.suibari.com/api/blob/...` を本文に埋め込んでいる（`src/lib/blog/inlineImages.ts`）。外部のリーダーのためにも、このURLは残す必要がある。
- `/api/blob` はWorkerの起動回数に数える（月約7万回、§7）。302でAppViewへ転送すれば起動を避けられるが、往復が1回増え、canvasのCORSやstandard.siteのリーダーへの影響を確かめる必要がある。推奨は中継（D6）。

## スパイクで見つかった現行との差

ローカルworkerdと本番Vercelに同じパスを送り、ステータス・Location・Cache-Control・X-Robots-Tag を並べて比べた（23パス）。トップ、`/about`、`/feed`、アプリ画面（`/settings/*` など）、redirect 2件、OGP対象の6種、`/compose`・`/share-target`、`client-metadata.json`、`/_app/immutable/*` の存在するファイル・しないファイル、未知のURL、`/api/blob`、standard.siteのpublicationは一致した。`client-metadata.json` の中身はバイト単位で同じだった。

食い違いは次の2点で、どちらも対処できる。

1. **生成済みブログ記事のURL**（`/blog/did:plc:…/<rkey>`）：アセット配信がパス中の `:` を `%3A` に正規化し、生のURLに **307** を返した。canonicalとsitemapは `:` のままなので、検索とSNSのプレビューに不利になる。`run_worker_first: ["/blog/did:*"]` にして、Workerが正規化したパスで `env.ASSETS` を引くと200で返ることを確かめた。代わりに、記事の閲覧ごとにWorkerが1回起動する。本番のアセット配信でも同じ挙動かは、nagi-devで確かめる。
2. `/about.html` などの `.html` 付きURLは、Vercelの308に対して307で飛ぶ。実害は無い。

ほかに、仕様と照らして確かめた点：

- 静的アセットへのRange要求には206ではなく200（全体）を返す（[Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)）。効果音は `fetch`＋`decodeAudioData` で読むので影響しない。
- `.well-known/assetlinks.json` もアップロードされ、200で返った。
- `_headers` はredirectの応答にも付いた（`/settings/about` の308に `X-Robots-Tag`）。害は無い。
- デプロイ時に新旧のチャンクがずれる問題（#457）は、Workersでも起きうる。存在しないチャンクの no-store 404 は維持できた。Cloudflareには版ずれの対策の文書（[Version skew](https://developers.cloudflare.com/workers/versions-and-deployments/version-skew/)）がある。今回は読んでおらず、移行後の改善候補とする。

## 6. 切り替え手順と戻し方

前提：`suibari.com` のゾーンはすでにCloudflareにあり、`nagi.suibari.com` はVercelへのプロキシ付きレコードである。

1. **準備（コード）**：OpenSpecのchangeで合意したあと、Worker・`wrangler.jsonc`・ルート表・環境変数の置き換え・テストの移植を入れる。この時点では Vercel の配信は変えない（`vercel.json` は残す）。
2. **nagi-devで検証**：developを本番ブランチにした `nagi-client-dev` Worker を作り、`nagi-dev.suibari.com` をVercelからこのWorkerへ移す。OAuthのサインイン・復元・ログアウト、OGP（Blueskyのカード）、ヘッダー、`/api/blob`、共有画像の点検スクリプト（`scripts/check-share-images.mjs https://nagi-dev.suibari.com`）を1週間見る。戻すときは、nagi-devのDNSをVercelへ戻す。
3. **本番の切り替え**：**既存のプロキシ付きレコードはそのまま残し、Workerのroute `nagi.suibari.com/*` を足す**（推奨、D5）。routeはそのホストへの要求をWorkerへ回し、Vercelは使われない元のオリジンとして残る。**戻すときはrouteを消すだけで、DNSは触らない。** Custom Domain方式ではDNSレコードを置き換えるので、戻すときにもDNSの変更が要る。
4. **観察**：1〜2週間、Workersの起動回数・CPU時間・エラー（1102/1027）、Umamiの閲覧数、OAuth診断、共有画像の毎日の点検（`share-image-health.yml`）を見る。
5. **片付け**：Vercelのプロジェクトを止める（Gitの連携を外す）。AppViewのデプロイフックの差し替えは2〜3と同時に行う（さもないとブログ公開がVercel側だけを再ビルドする）。

切り戻しの目安：OAuthのサインインかトークン更新が失敗する、共有画像の点検が失敗する、5xx・1102・1027が継続して出る、未知のURLが404にならない（SEO-05）。どれか1つでも出たら戻す。

**OAuthのclient-metadataについて**：本番の `client_id` は定数の `https://nagi.suibari.com/client-metadata.json` で、ビルド時に生成する静的ファイルである。配信元が変わっても中身は同じで、スパイクでもバイト単位で一致した。originを変えないかぎり、既存のセッション（DPoPに紐づくトークン）は切り替えの影響を受けない見込みである。Previewは `NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com` を `nagi-client-dev` のビルド変数に入れれば、現行と同じ `client_id` になる。

Cache Rulesの扱い：#530の `/api/blob` のルールは移行後に効かなくなる（§5）。HTMLを長期キャッシュしない方針（#527）は、Workerが前段にいるので自然に保たれる。ゾーンの「Browser Cache TTL」はオリジンの値を尊重する設定のままにする（D8）。

## 7. 費用見積もり

移行後にWorkerが起動する要求の見積もり（#527の8日間の実測から）

| 種類                                     | 実測（8日）                                         | 1日あたり                          | 備考                                                             |
| ---------------------------------------- | --------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------- |
| `/api/blob/*`                            | 18,541                                              | 約2,300                            | #530以前は全件DYNAMICだったので、総数とみなせる                  |
| アプリ画面のHTML・`/api/spa`・ブログ記事 | 「HTML・manifest・client-metadata等」約20,000の一部 | 2,500以下                          | manifest等は静的アセットなので数えない                           |
| OGカード                                 | post-card 2,746＋他は未計測                         | 350〜700                           | 他のカードはpost-cardと同程度以下と仮定                          |
| 存在しないURL・チャンク                  | 少数                                                | —                                  | —                                                                |
| **合計**                                 | —                                                   | **約5,000〜6,000（月15〜20万回）** | Free の10万/日に対して1/15〜1/20。botの急増で3倍になっても収まる |

静的アセット（`/_app/immutable/*` の月約37万回、ハッシュなし静的ファイルの月約7.8万回など）は回数に数えず、課金もされない。#527のCDN Requestsの問題は構造的に消える。

| 案                                       | 月額      | 内訳と根拠                                                                                                                                                            |
| ---------------------------------------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 現状（Vercel Hobby）                     | $0        | 上限に到達しており、超過分は購入できない。#528〜#530の削減で月62〜72万回（プレビュー込み）に下がる見込みだが、余裕は薄い                                              |
| Vercel Pro                               | **約$40** | $20＋Flat Rate CDN 次段階 $20（10M）。現状は1Mを超えているので、最小段階では足りない                                                                                  |
| **Cloudflare Workers Paid（推奨、案A）** | **$5**    | 起動は月15〜20万回（込み枠1,000万の2%）。CPUはOGカード月1〜2万回×0.25〜0.45秒＝月300〜900万ms（込み枠3,000万の1〜3割）。Builds込み6,000分。超過料金はかからない見込み |
| Workers Free＋OGはVercel Hobby（案B）    | $0        | Workersの起動は月15〜20万回。VercelはOG分の月1〜2万回だけ                                                                                                             |
| Workers Free＋OGはAppView（案C）         | $0        | Piの電気代と負荷のみ                                                                                                                                                  |

## 工数

| 作業                                                                                                                                                | 担当                              | 目安                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- | ---------------------------- |
| OpenSpecのchange（AUTH-01・SEO-04/05/08/16/17、D3・D8〜D10、known-gaps）                                                                            | Claude→オーナーが承認             | 0.5日                        |
| Worker本体（ルート表、`_headers`/`_redirects` の生成、rewrite・ヘッダー・`/api/blob` の中継とキャッシュ、`/blog/did:*` の対処、missing-asset、spa） | Claude                            | 1日（スパイクの骨格あり）    |
| OGカードの載せ替え（`@vercel/og` 写しの生成をビルドに組み込む、変換層）                                                                             | Claude                            | 0.5日                        |
| 環境変数の置き換え（`VERCEL_ENV`・`VERCEL_BRANCH_URL`・`VERCEL_URL`）、Umamiの条件、プライバシーポリシーの確認                                      | Claude                            | 0.5日                        |
| テストの移植（`vercel-rewrites.test.ts`、`_missing-asset`、`_spa`、`_card-render` のworkerd版、点検スクリプト）                                     | Claude                            | 1日                          |
| Cloudflare側の設定（Workers Buildsの連携×2、ビルド変数、nagi-devのドメイン、本番のroute）、AppViewのデプロイフックの差し替え                        | オーナー（＋AppViewのリポジトリ） | 0.5日                        |
| nagi-devでの検証 → 本番の切り替え → 観察                                                                                                            | 両者                              | 暦で2〜3週間（作業は数時間） |

合計で実装3〜5人日。スパイクで、`api/` のコードを変えずにworkerdで動くことまでは確かめてある。

## 決めてほしいこと

### D1. 移行するか・いつ進めるか

- **(a) 推奨**：移行する。#528〜#530は独立に進め、並行してOpenSpecのchangeと実装を準備する。nagi-devで1週間検証してから本番を切り替える。
- (b) #528〜#530の効果を1週間測ってから判断する。Hobbyに収まりそうなら見送る。
- (c) 見送る（Vercelのまま）。
- 理由：削減しても月62〜72万回で余裕が薄く、利用が増えれば再び上限に当たる。移行すれば静的配信の回数の問題が構造的に消え、月額もVercel Proより安い。

### D2. OGカードをどこで動かすか（＝プラン）

- **(a) 推奨**：Workers Paid（$5/月）に全部載せる。
- (b) Workers Free＋OGだけVercel Hobbyに残す（$0、基盤が2つ）。
- (c) Workers Free＋OGをAppView（Pi）へ移す（$0、別リポジトリでの作業、Piの負荷）。
- 「長くキャッシュする」だけではFreeの10msを解決できない。

### D3. developの固定ドメイン（nagi-dev）の作り方

- **(a) 推奨**：developを本番ブランチにした2つ目のWorker `nagi-client-dev` に `nagi-dev.suibari.com` を付ける。ビルド変数で `NAGI_CLIENT_ORIGIN` を入れ、`PUBLIC_VAPID_KEY` を空にする。OAuthのclient_idは現行と同じになる。
- (b) Worker Previewsのカスタムドメイン（`develop.<任意>.suibari.com` の形）に移る。nagi-devのURLとPreviewのclient_idが変わる。

### D4. develop以外のブランチのPreviewでOAuthを使えるようにするか

現在のAUTH-01は `VERCEL_BRANCH_URL` によって、どのブランチのPreviewでもサインインできる。Workers Buildsにはこれに当たる変数が無い。

- **(a) 推奨**：OAuthはnagi-devだけにする。他のブランチのPreview（`<branch>-nagi-client.<subdomain>.workers.dev`）では未ログインの表示だけを確かめる。AUTH-01を改める。
- (b) ブランチ名とアカウントのサブドメインからPreviewのoriginをビルド時に組み立てて、OAuthを保つ。Cloudflareの別名の付け方（小文字化・記号の置換・63字の上限）と完全に一致させる必要があり、壊れやすい。
- (c) develop以外のPreviewを作らない（ビルド時間の節約にもなる）。

### D5. 本番の切り替え方式

- **(a) 推奨**：既存のプロキシ付きレコードを残し、Workerのroute `nagi.suibari.com/*` で切り替える。戻すときはrouteを消すだけ。
- (b) Worker Custom Domain に付け替える（DNSレコードが置き換わる。戻すときもDNSを変える）。

### D6. `/api/blob/*` の扱い

- **(a) 推奨**：Workerで中継し、`fetch` にエッジキャッシュ（`cacheEverything`・1日）を付ける。
- (b) `_redirects` で `nagi-api.suibari.com` へ302する（Workerを起動しないが、往復が1回増える。CORS・standard.siteのリーダーへの影響の確認が要る）。

### D7. 切り替え後のVercel

- **(a) 推奨**：2週間は戻し先としてデプロイを残し（Gitの連携は外す）、その後にプロジェクトを削除する。
- (b) 切り替えと同時に止める。

## 置かなかったこと・未確認のこと

- AppView（nagi-api）・PDSの移行、SSR化はしていない（issueの範囲外）。
- Cloudflare本番でのCPU時間・起動時間（resvgのwasm 1.4MBの初期化が起動時間の上限1秒に収まるか）は、アカウントへのデプロイが要るため測っていない。ローカルでは問題なかった。Paidに上げた後、nagi-devで確かめる。
- 同じリポジトリに2つのWorkerをつなぐ設定（D3a）、本番のアセット配信での `:` の扱い（差1）、Vercelのデプロイフックによる再ビルドがGitHubのDeployments記録に入るかは未確認。
- static assets付きWorkerをroute（D5a）で動かしたときに、アセット配信とWorkerの振り分けがCustom Domainのときと同じになるかは、文書で確かめきれていない。nagi-devをrouteで載せて先に確かめる。
- Vercelの利用規約にHobbyの商用利用制限があるかは、Fair useのページでは確認できなかった（案Bに関わる）。
- お知らせの文面は含めない。切り替えまで、利用者から見える変化は無い想定。

## 再現手順

スパイクのコードは [`spikes/cf-og/`](../spikes/cf-og/README.md) にある。本番の設定には触れない。
