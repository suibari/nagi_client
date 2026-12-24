# Cloudflare移行計画：Workers Free＋OGカードはAppView（#532、2026-12-24）

親issue #527（Vercel HobbyのCDN Requestsが1M/1Mに到達）を受けた調査と計画である。

**改訂（2026-12-24）**：オーナー判断で Workers Paid（$5/月）は採用しないことになった。電気代以外の恒常的な負担は無し、が前提条件である（[#532のコメント](https://github.com/suibari/nagi_client/issues/532)）。これを受け、**Workers Free＋OGカード生成はAppView（Raspberry Pi）** の構成で移行が成り立つかを調べ直した。初版のPaid前提の比較は、本文末の「参考」に縮めて残す。

**本番のDNS・ドメイン・課金プラン・Cloudflare/Vercelの設定は一切変更していない。** スパイクはこのworktree内の `wrangler dev`（ローカルのworkerd）・`wrangler deploy --dry-run`・ローカルのNodeで行い、Cloudflareアカウントには接続していない。本番には読み取りだけを行った。内訳は次のとおり。

- 比較のためのGET
- AppViewホストでのnginxログ・journalの読み取り
- DBへの読み取り専用トランザクション（登録者数の集計）
- `~/.cache` に置いたベンチの短時間実行（`nice -n 19`、サービスには触れない）

## 判断材料の要約

| 確認したこと                                | 結果                                                                                                                                                                               | 判定                                                                                                |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| OGカードをAppViewで生成できるか             | 既存の `api/*.tsx` をそのままNodeで動かせた（`@vercel/og` のNode版はVercelの関数と同じもの）。Pi 5での描画CPUは1枚 **0.58〜1.03秒**（中央値）、プロセスの最大RSSは258MB            | 成立する                                                                                            |
| Piの負荷（現在）                            | カード生成は1日200〜400回の見込み。CPUは1日 **約5分（4コアの約0.1%）**、ピークの1時間でも1コアの約5%                                                                               | 問題ない                                                                                            |
| Piの負荷（登録1,000人）                     | 1日約3,800回、1日約50分（4コアの約0.9%）。ただし、ピークの1分間に約190枚が集中すると2.5コア分になる                                                                                | 同時描画数の上限・待ち行列・時間切れで既定画像へ逃がす設計が要る                                    |
| AppViewが落ちたとき                         | Workerが5秒で諦め、既定の共有画像（`/nagi_ogp.jpg`）への307を返す。エッジに残っているカードはそのまま返る。`/api/spa` と静的ページは影響を受けない。現行（Vercel）と同じ劣化の仕方 | 許容できる                                                                                          |
| Workers Free に残る処理のCPU                | `/api/spa` 0.10〜0.16ms、`/api/blob` の中継 0.04ms、missing-asset 0.011ms、OGの中継 0.04ms（1要求あたり、workerd内で2,000回の平均）                                                | **上限10msの1/60以下**                                                                              |
| Workerのサイズ                              | 21.87 KiB（gzip 6.05 KiB）。OGを外したので、起動時間の上限1秒は問題にならない                                                                                                      | 問題ない                                                                                            |
| 1日のWorker起動回数（現在・104人）          | 約5,000〜6,000回                                                                                                                                                                   | Free枠（10万/日）の5〜6%                                                                            |
| 1日のWorker起動回数（登録500人／1,000人）   | 人数に比例すると約2.6〜2.9万／約5.3〜5.8万回                                                                                                                                       | 収まる                                                                                              |
| 同（画像の閲覧が人数の1.5乗で増えると仮定） | 500人で約3.7万、**1,000人で約10万回（枠いっぱい）**                                                                                                                                | アプリ内の画像を `nagi-api.suibari.com` から直接読む変更（D6）で、1,000人でも約3.1〜3.6万回に下がる |
| Workers Builds（3,000分/月、同時1本）       | Vercelでの実ビルド時間は中央値106〜109秒。2コアに制限した手元の再現ではビルド81秒。月約620回×2〜3分＝**1,240〜1,860分（枠の41〜62%）**                                             | 収まる。機能ブランチのPreviewを止めると800〜1,200分                                                 |
| プレビュー                                  | developは2つ目のWorkerに `nagi-dev.suibari.com` を付ける。OAuthのサインインは現行と同じ `client_id` でできる。他のブランチのPreviewでOAuthを使うかは決めてほしい（D4）             | 成立する                                                                                            |
| 恒常費用                                    | Cloudflare $0、Vercel $0（切り替え後に停止）、Piの電気代のみ                                                                                                                       | 前提を満たす                                                                                        |
| 工数                                        | 実装 **5〜7.5人日**。暦では3〜4週間（OGを先にAppViewへ移して1週間、nagi-devで1週間、本番の切り替え後に1〜2週間の観察）                                                             | —                                                                                                   |

**結論**：Workers Free＋OGはAppViewの構成で、**移行は成り立つ**。条件は3つある。①AppViewのOG描画に同時描画数の上限と時間切れを入れる。②利用者が増えたら、アプリ内の画像をAppViewから直接読むように変える（D6）。③OGを先にAppViewへ移し、Vercelのままで1週間確かめる（D10）。一方、Vercel Hobbyに留まると、CDN Requestsは利用者数にほぼ比例して増える。#527の削減後でも月62〜72万回（登録104人時点）なので、登録140〜170人前後で再び上限に届く見込みである。移行を見送る案は、登録の伸び（直近30日で40人）に対して長くはもたない。

## 前提の再確認（Cloudflare・Vercelの上限と料金）

Cloudflare公式ドキュメントを2026-12-24に読み直した。Paidの列は参考として残す。

| 項目                                      | Free                                                                                                               | Paid（参考、採用しない） | 出典                                                                                                                                                                                                                                                           |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 静的アセットのリクエスト                  | 無料・無制限。Workerを起動しない限り課金も回数計上もしない                                                         | 同左                     | [Pricing](https://developers.cloudflare.com/workers/platform/pricing/)、[Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)、[Routing](https://developers.cloudflare.com/workers/static-assets/routing/) |
| Worker実行回数                            | 100,000/日（UTC 0時リセット）。超過すると、Workerを起動する要求は Error 1027。`run_worker_first` に当たる要求は429 | 月1,000万回込み          | [Limits](https://developers.cloudflare.com/workers/platform/limits/)、[Static assets billing](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/)                                                                                |
| route の超過時の動き                      | route ごとに fail open（Workerを飛ばして元のオリジンへ）／fail closed（1027）を選べる                              | —                        | [Limits](https://developers.cloudflare.com/workers/platform/limits/#daily-requests)                                                                                                                                                                            |
| CPU時間                                   | 10ms/回。たまの超過には余裕があるが、恒常的に超えると Error 1102                                                   | 既定30秒、最大5分        | [Limits](https://developers.cloudflare.com/workers/platform/limits/)                                                                                                                                                                                           |
| Workerのサイズ／起動時間                  | 64 MiB（非圧縮）／1秒                                                                                              | 同左                     | 同上                                                                                                                                                                                                                                                           |
| サブリクエスト／メモリ                    | 50/回／128 MB                                                                                                      | 10,000/回／128 MB        | 同上                                                                                                                                                                                                                                                           |
| アセットのファイル数                      | 20,000/版                                                                                                          | 100,000/版               | 同上                                                                                                                                                                                                                                                           |
| Workers Builds                            | ビルド時間 3,000分/月、アカウントで同時1本、1回20分まで。回数の上限は無い                                          | 6,000分/月、同時6本      | [Builds limits](https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/)                                                                                                                                                                    |
| Pages のビルド                            | 500回/月                                                                                                           | —                        | [Pages limits](https://developers.cloudflare.com/pages/platform/limits/)                                                                                                                                                                                       |
| Cache Rules                               | 10規則（Free）                                                                                                     | —                        | [Cache Rules](https://developers.cloudflare.com/cache/how-to/cache-rules/)                                                                                                                                                                                     |
| Workers Cache（Workerの手前のキャッシュ） | **有効にすると静的アセットの要求も通常料金の課金対象になる**。使わない                                             | —                        | [Workers Cache](https://developers.cloudflare.com/workers/cache/)                                                                                                                                                                                              |

キャッシュの挙動（[Cache-Control](https://developers.cloudflare.com/cache/concepts/cache-control/)、[Request の cf](https://developers.cloudflare.com/workers/runtime-apis/request/#the-cf-property-requestinitcfproperties)、[Workers and cache](https://developers.cloudflare.com/cache/interaction-cloudflare-products/workers/)）：

- Cloudflareは `s-maxage` を守る。ただし **`s-maxage` があると `stale-while-revalidate` は効かない**。`no-store` は保存しない。
- 既定のキャッシュキーにはクエリ文字列が入る。
- Workerからの `fetch` はCloudflareのキャッシュを通る。`cf.cacheEverything` を付けると、拡張子の無いURLでもオリジンの `Cache-Control` に従って保存する（GETとHEADのみ）。ゾーンのCache Ruleは、訪問者のURLではなく `fetch` 先のURLに対して評価される。

Vercel側（比較用）：Hobbyは CDN Requests 1M/月で、超過分は購入できない。Proは$20＋Flat Rate CDN の次の段階で$20、実質$40/月（[Pricing](https://vercel.com/pricing)、[Flat Rate CDN](https://vercel.com/docs/pricing/flat-rate-cdn)）。どちらも恒常費用の前提に合わないか、上限の問題が残る。

## 1. OGカード5本をAppViewで生成する構成

### 構成の全体

```
SNSのクローラー
  └─ https://nagi.suibari.com/api/post-card?…        （共有済みのURLは変えない）
       └─ Worker（Free）：中継だけ。CPU 0.04ms
            └─ fetch https://nagi-api.suibari.com/api/og/post-card?…
                 ├─ Cloudflareのエッジキャッシュ（cf.cacheEverything、AppViewのCache-Controlに従う）
                 └─ AppView（Pi）：データ取得（メインスレッド）→ 描画（worker_threads）
```

`og:image` のURL（`src/lib/og/html.ts` が組み立てる `https://nagi.suibari.com/api/<card>?…`）は変えない。公開済みの共有、Blueskyなどがキャッシュしたカード、毎日の点検（`scripts/check-share-images.mjs`）は、そのまま使える。

### 実装方式（AppView＝`suibari/bot-tan-core` の `apps/nagi_appview`）

| 項目                         | 方式                                                                                                                                                 | 根拠・注意                                                                                                                                                                |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ライブラリ                   | `@vercel/og` **1.0.1をそのまま**（Node版）。`react` を依存に足す                                                                                     | Vercelの関数と同じ実装なので、見た目は変わらない。Pi上でも10枚とも1200×630のPNGになり、バイト数はworkerd版と一致した。D9（版の固定と実描画テスト）をAppView側にも引き継ぐ |
| JSX                          | `apps/nagi_appview` は `tsc`・`.ts` のみ。OGのディレクトリだけ `.tsx`＋`"jsx": "react-jsx"` にする（`tsconfig` の `include` を広げる）               | Express 5の既存ルートとは独立に置ける                                                                                                                                     |
| ルート                       | `GET /api/og/:card`（5種）を公開アプリに足す                                                                                                         | 既存の `/api/blob` と同じ並び。`limit()` のレート制限も付ける                                                                                                             |
| 直接アクセスの防御           | Workerだけが知る共有の値（Workerのsecret）をヘッダーで送り、無い要求は既定画像への307で返す                                                          | 描画はPiのCPUを使うので、`nagi-api.suibari.com/api/og/*` を外から叩かれる経路を塞ぐ。Workerのsecretは Free でも使える                                                     |
| データ取得                   | **メインスレッドで、AppView内のクエリ関数を直接呼ぶ**（getProfile・getThread・getAdventCalendar・getWrapped・getOmikuji 相当）。HTTPで自分を呼ばない | 自分自身をHTTPで呼ぶと、`127.0.0.1` からのゲスト扱いでIP単位のレート制限を全カードで共有してしまう。DB接続をworkerへ持ち込まないためでもある                              |
| 描画                         | **worker_threads のプール**（APIプロセスごとに1本、2プロセスで最大2並列）。待ち行列は上限を設け、5秒を超えたら既定画像へ逃がす                       | 描画は同期処理で、0.6〜1秒イベントループを止める。APIと同じスレッドで描くと、その間すべてのXRPCが止まる                                                                   |
| 既存コードの持ち込み         | `api/*.tsx` を「データ取得」と「描画（JSX）」に分ける。描画部はほぼそのまま移せる                                                                    | 手直しは取得部が中心                                                                                                                                                      |
| クライアントと共有するコード | `src/lib/card/design.ts`・`card/qr.ts`・`og/html.ts` の判定関数・`og/cloud.ts`・`og/omikuji.ts`（計約460行）と型                                     | `design.ts`・`qr.ts` はアプリ内の名刺のCanvas描画（`src/lib/card/render.ts`）と共有している。AppViewへ写すと二重管理になる（D8）                                          |
| 取り除くもの（クライアント） | `api/*-card.tsx`・`@vercel/og`・`react`・`@types/react`、`api/_card-render.test.ts` はAppViewへ                                                      | クライアントの依存が軽くなる                                                                                                                                              |

### フォント・画像取得の扱い

| 取得                                                  | 現在                                                                                             | AppViewでの扱い                                                                                                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| フォント（Noto Sans JP 400/700、Shippori Mincho 600） | 1枚ごとにGoogle Fontsから、載せる文字だけのサブセットを取得（`loadFont`、CSS＋TTFで2〜4往復）    | **同じ方式のまま**にする。サブセットなので転送は小さく、全文字のフォントを持つより描画が軽い。取れなければ既定フォントで描く（現行どおり）。同じ文面の再描画は少ないので、キャッシュは入れなくてよい |
| アバター                                              | `nagi-api.suibari.com/api/blob/…` をHTTPで取得。WebPなら Bluesky CDN のJPEGで代替（SEO-04）      | AppView内のblob取得処理を直接呼ぶ。Bluesky CDNによる代替はそのまま                                                                                                                                   |
| 投稿の添付画像・動画サムネイル（post-card）           | AppViewのblob・動画プロキシ、`video.bsky.app` から取得し、**描かずにそのまま返す**（`no-store`） | 同じ。この経路はPiのCPUをほとんど使わない                                                                                                                                                            |
| 自サイトの画像（`/nagi_ogp.jpg`、カードの絵柄）       | `https://nagi.suibari.com/...` から取得                                                          | 同じ（静的アセットなのでWorkerの回数に数えない）。AppViewに写しを置けばネットワーク取得も無くせる                                                                                                    |
| Twemoji（ふりかえり）                                 | jsDelivr から取得                                                                                | 同じ                                                                                                                                                                                                 |

### Cloudflare側のキャッシュ設計

- **Workerの `fetch` に `cf: { cacheEverything: true }` を付け、AppViewの `Cache-Control` に従わせる。** Cache Ruleを1枠も使わない。`nagi-api.suibari.com/api/og/*` 向けのCache Rule（「Eligible for cache」「cache-control があれば従う」）でも同じことができ、その場合はWorkerを通らない直接アクセスにも効く。どちらでもよい。
- エッジのTTLは、AppViewが返す `s-maxage` で決まる。現行の値をそのまま移すと、次のとおりになる。

| カード                            | 現行の Cache-Control                                                                | Cloudflareでの実効                                                            |
| --------------------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| profile、post（添付なし・ブログ） | `public, max-age=300, s-maxage=3600, stale-while-revalidate=86400`                  | エッジ1時間。**`s-maxage` があるので SWR は効かない**（Vercelでは効いていた） |
| post（添付あり、`v=` 付き）       | `no-store`                                                                          | 保存しない（SEO-03・D2：要求ごとに公開条件を確かめる）                        |
| advent                            | `public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400`（定型文は5分） | エッジ1日                                                                     |
| wrapped、omikuji                  | `public, max-age=0, s-maxage=300, stale-while-revalidate=600`                       | エッジ5分                                                                     |

- SWRが効かなくなっても、TTLが切れた後の最初の1回がPiで描き直されるだけで、見た目は変わらない。Vercelと同じ挙動にしたい場合は、AppView側で `s-maxage` を外し、`max-age` と `stale-while-revalidate` の組み合わせにする。これは実装時の細部なので、changeの設計で扱う。
- キャッシュはデータセンターごとに持つ。クローラーが別の地域から来ると、同じカードを複数回描くことがある。Free でも使える Tiered Cache で減らせる（任意）。
- 毎日の点検は、キャッシュを避けるために `check` パラメータを付けている。点検の要求は、毎回Piで描画される（1日10枚）。

### 生成回数の見積もりとPiの負荷

生成回数は、Vercelの関数がAppViewへ取りに来た回数から推定した。nginxのアクセスログでUser-Agentが `node` の要求を、12/17〜23の7日分数えた。

| 取得（Vercelの関数 → AppView）                                | 1日あたり                                              |
| ------------------------------------------------------------- | ------------------------------------------------------ |
| `getThread`（投稿のURI、post-card）                           | 106〜262                                               |
| `getProfile?…&limit=1&lang=`（profile-card・post-cardの作者） | 128〜196                                               |
| `getAdventCalendar`（advent-card）                            | 1〜17                                                  |
| 参考：Cloudflare側の `/api/post-card`（#527）                 | 343（2,746回/8日）                                     |
| ピーク                                                        | 1分間に20回（12/22 20:57）、1時間に206回（12/18 13時） |

Vercelのエッジキャッシュを通った後の数なので、Cloudflareのキャッシュでもおおむね同じになると見て、**現在は1日200〜400枚**とした。

Pi 5（4コア・8GB、Node 22）での描画CPU（`nice -n 19`、外部取得を除いた2回目以降の10回）

| カード             | CPU 中央値 / p90（ms）     |
| ------------------ | -------------------------- |
| profile（ja / en） | 722 / 824、663 / 778       |
| post（ja / en）    | 600 / 737、580 / 676       |
| advent（ja / en）  | 1,025 / 1,115、949 / 1,005 |
| wrapped（ja / en） | 649 / 725、645 / 809       |
| omikuji（ja / en） | 867 / 965、858 / 977       |

手元のx86（中央値78〜188ms）の約5〜6倍だった。外部取得を含む初回は0.7〜3.3秒。10種を描いたプロセスの最大RSSは258MBだった。

| 規模                | 1日の生成        | 1日のCPU                           | ピーク時                                                      |
| ------------------- | ---------------- | ---------------------------------- | ------------------------------------------------------------- |
| 現在（登録104人）   | 200〜400枚       | 約160〜320秒（4コアの0.05〜0.09%） | 1時間206枚で約165秒＝1コアの4.6%。1分20枚で約16秒＝1コアの27% |
| 登録500人（×4.8）   | 約1,000〜1,900枚 | 約13〜25分（0.2〜0.4%）            | 1分約100枚＝1.3コア分                                         |
| 登録1,000人（×9.6） | 約1,900〜3,800枚 | 約25〜50分（0.4〜0.9%）            | 1分約190枚＝2.5コア分                                         |

- 1日の総量は小さい。問題は短時間の集中だけである。プールを2並列にすると、Piの4コアのうち2コアまでに抑えられ、APIとindexerの処理が残る。それを超えた分は待ち行列で待ち、5秒を超えたら既定画像になる。
- Piの現状：load average 約1.2（4コア）、空きメモリ約4.2GB、**swap（200MB）は使い切り**、CPU温度は70〜74℃。描画のworkerを2本足すと常駐メモリが数百MB増えるので、切り替え前にメモリの余裕を確かめる。ベンチの直後、1分間のload averageは1.0から4.0へ上がった。
- 季節カード（ふりかえり・おみくじ）は年末年始に共有が集中する。おみくじはエッジに5分しか残らないので、元日の集中時に描画が増える。

### AppViewが落ちたときのOGの劣化

スパイク（`worker-free.ts`）で、AppViewの代役を止めて確かめた。

| 状況                                                        | 結果                                                                                   |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| AppViewが応答しない・5xx・5秒を超える                       | Workerが `/nagi_ogp.jpg` への307（`no-store`）を返す。共有先にはサイト共通の画像が出る |
| エッジにカードが残っている                                  | TTL内はキャッシュから返る                                                              |
| `/profile/…`・`/thread/…` などのOGPの差し替え（`/api/spa`） | AppViewに依存しないので、通常どおり200                                                 |
| トップ・生成済みの記事・静的ファイル                        | 影響なし                                                                               |

現行のVercelでも、カードの関数はAppViewのデータが取れなければ同じ既定画像へ逃げる（`fallback()`）。AppViewの停止時の劣化は、**移行前と変わらない**。違いは「Piが混んでいるときにも既定画像になりうる」点だけである。

## 2. Workers Free に残る動的処理のCPU時間

### 測り方

- 最初は `wrangler dev` のinspectorにCDPでつなぎ、CPUプロファイルを取った。しかし、workerdのプロファイラは `fetch` の往復の待ち時間までJSの実行として数えた。`/api/blob` の中継で「JS 882ms」と所要時間897msがほぼ一致し、プロファイラの数字はCPU時間として使えなかった（`spikes/cf-og/cdp-profile.mjs` に残す）。
- そこで、Worker内に計測専用の経路を作った。ASSETSとAppViewへの `fetch` をメモリ上の偽物に差し替え、同じ処理（ルーティング、rewrite、ヘッダーの付与、spaの差し替え、応答の読み切り）を2,000回まわして、1回あたりの時間を測った。ローカルのworkerdでは計算中も時計が進む（2,000万回のループで27ms）ことを先に確かめた。I/Oを含まないので、この時間がCPU時間にあたる。

### 結果（1要求あたり、3回の測定）

| 経路                                              | ms/要求      |
| ------------------------------------------------- | ------------ |
| `/profile/:did`（`/api/spa`）                     | 0.102〜0.162 |
| `/thread/:did/:rkey`（`/api/spa`）                | 0.096〜0.101 |
| `/advent?day=`（`/api/spa`）                      | 0.134〜0.141 |
| `/wrapped/:did/:year`（`/api/spa`）               | 0.132〜0.136 |
| `/settings/*`（`/200` のshell）                   | 0.019〜0.042 |
| `/blog/did:…/:rkey`（生成済み記事、`:` の正規化） | 0.015〜0.017 |
| `/_app/immutable/*` の欠け（missing-asset）       | 0.011        |
| 未知のURL（404）                                  | 0.006〜0.007 |
| `/api/blob/:did/:cid` の中継（60KB）              | 0.038〜0.050 |
| OGカードの中継（AppViewへ）                       | 0.037〜0.039 |
| standard.site の publication の中継               | 0.035〜0.037 |

- **どれも上限10msの1/60以下**だった。収まらない処理は無いので、代替案は要らない。
- 中継の本文はストリームでそのまま流すので、画像が大きくてもJSの処理は増えない。
- Worker全体は21.87 KiBで、起動時の評価もわずかである。
- 応答の正しさは、初版と同じ23パスを本番Vercelと比べて確かめた。違いは「現行との差」の2点だけだった。OGの中継では、200のPNG、引数なしのときの既定画像への307、AppView停止時の307を確かめた。

## 3. 動的リクエスト回数（Free枠100,000回/日）

Workerが起動するのは、静的アセットに一致しない要求だけである。現在の内訳は #527 の8日間の実測とnginxのログから見積もった。登録者数はAppViewのDBで数え、**104人**（直近30日の新規40人、7日で8人、最初の登録は2026-07-18）だった。

| 種類                                         | 現在（1日）        | 増え方                          | 500人                         | 1,000人                        |
| -------------------------------------------- | ------------------ | ------------------------------- | ----------------------------- | ------------------------------ |
| `/api/blob/*`（アプリ内の画像）              | 約2,300            | 人数に比例（悲観：人数の1.5乗） | 1.1万（悲観2.4万）            | 2.2万（悲観6.8万）             |
| アプリ画面のHTML・`/api/spa`・生成済みの記事 | 2,500以下          | 人数＋botに比例                 | 1.2万                         | 2.4万                          |
| OGカードの中継                               | 350〜700           | 共有の数に比例                  | 1,700〜3,400                  | 3,400〜6,700                   |
| 未知のURL・欠けたチャンク                    | 数百               | botに比例                       | 〜2,000                       | 〜3,000                        |
| **合計**                                     | **約5,000〜6,000** |                                 | **約2.6〜2.9万（悲観3.7万）** | **約5.3〜5.8万（悲観約10万）** |

- 人数に比例すると見れば、1,000人でも枠の6割弱に収まる。
- 画像の要求は「人数×見る投稿の数」で増える。投稿の数も人数とともに増えるので、比例より速く伸びうる。悲観的な1.5乗で見ると、**1,000人前後で枠に届く**。
- 対策は、アプリ内で表示する画像を `nagi-api.suibari.com/api/blob/…` から直接読むことである（D6）。AppViewはすでにブラウザから直接呼ばれており（CORS・CSPの `img-src https:` は許可済み）、新しい送信先は増えない。公開済みのstandard.site記事に埋め込まれた `nagi.suibari.com/api/blob/…` のURLだけは、Workerで中継し続ける。これで1,000人でも約3.1〜3.6万回になる。
- 枠を超えたときの動き：Workerを起動する要求（アプリ画面、カード、画像の中継）が Error 1027 になり、UTC 0時（日本時間9時）まで戻らない。route方式（D5）で fail open にすると、超過分はWorkerを飛ばして元のオリジンへ行く。Vercelを戻し先として残していれば、Vercelが返す（そのぶんVercelのCDN Requestsが戻る）。
- bot：ChromeHeadlessだけで全リクエストの12.8%ある（#529）。急増すると、アプリ画面の要求を押し上げる。Cloudflareのダッシュボードで、Worker起動数の推移に通知を付けておく（無料）。

## 4. Workers Builds（3,000分/月、同時1本）とプレビュー

### ビルド時間の実測

| 測ったもの                                                                      | 結果                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercelでの実ビルド（GitHubのコミットステータス「Vercel」のpending→successの差） | Preview：中央値106秒・p90 147秒・最大208秒（81件）。Production：中央値109秒（10件、待ち行列が入った1件は23分）                                                                                    |
| 手元で2コアに制限して再現（Workers Builds Freeは2 vCPU・8GB）                   | `npm ci`（キャッシュ無し）5秒、`vite build` 81秒（大半はプリレンダー時のAppView取得）、`wrangler` のバンドル3秒。成果物2,275ファイル                                                              |
| Workers Buildsでの1回の見込み                                                   | 2〜3分（クローン・依存の導入・ビルド・アセットの差分アップロード・起動の待ち）。npmのキャッシュは使える（[Build caching](https://developers.cloudflare.com/workers/ci-cd/builds/build-caching/)） |

### 月の消費見込み（11/24〜12/24の実績から）

| ビルドの種類                                               | 回数/月   | 数え方                                                    |
| ---------------------------------------------------------- | --------- | --------------------------------------------------------- |
| 本番（main）                                               | 約173     | Production の Deployments 173件＝mainの更新173回          |
| デプロイフックによる再ビルド（ブログ公開時、最短30分間隔） | 約45      | AppViewのjournalで12/8〜24に23回（1日平均1.4回、最多7回） |
| develop（nagi-dev）                                        | 最大185   | developの更新回数                                         |
| 他のブランチのPreview                                      | 約220     | Preview 406件からdevelop分を引いた推定                    |
| **合計**                                                   | **約620** | —                                                         |

- 全部を作ると **1,240〜1,860分（枠の41〜62%）**、他のブランチのPreviewを止めると約400回・**800〜1,200分（27〜40%）**。
- 同時1本はアカウント全体の制限で、本番とdevの2つのWorkerで共有する。多い日（52回）でも1日130分程度なので、待ちは数分の範囲に収まる。ただし、ブログ公開の再ビルドがPreviewの後ろに並ぶことはある。
- オーナーのCloudflareアカウントで、ほかにWorkers Buildsを使っていれば枠を共有する。
- ビルド回数を減らす手段：機能ブランチのPreviewを止める（[Enable Preview Builds](https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/)）、[ビルドの対象パス](https://developers.cloudflare.com/workers/ci-cd/builds/build-watch-paths/)で文書だけの変更を飛ばす。

### プレビューの作り方とOAuth

| 環境                              | 作り方                                                                                                                                                  | OAuthのサインイン                                                                                  |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| 本番（`nagi.suibari.com`）        | Worker `nagi-client`。本番ブランチmain。route `nagi.suibari.com/*`                                                                                      | 現行と同じ（`client_id` は定数、`client-metadata.json` はバイト単位で一致を確認済み）              |
| develop（`nagi-dev.suibari.com`） | 2つ目のWorker `nagi-client-dev`。本番ブランチdevelop。ビルド変数に `NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com`、`PUBLIC_VAPID_KEY` は空（SEO-17） | **できる**（静的な `client-metadata.json` がnagi-devのoriginで生成される。現行と同じ `client_id`） |
| 他のブランチ                      | `nagi-client` のPreview（`<ブランチ>-nagi-client.<サブドメイン>.workers.dev`）                                                                          | 現行の `VERCEL_BRANCH_URL` に当たる変数が無いので、そのままではできない（D4）                      |

- 同じリポジトリに複数のWorkerをつなぐことは、公式文書のmonorepoの例で示されている（[Advanced setups](https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/)）。ただし「Workerごとに別の本番ブランチ」は明記されていない。だめな場合は、developだけGitHub Actionsから `wrangler deploy` する。リポジトリは公開なのでActionsの実行時間は無料で、Workers Buildsの枠も使わない。
- Workerの名前は、ダッシュボードとWrangler設定の `name` を一致させる必要がある。2つのWorkerには、別々の設定ファイル（または `--env`）を用意する。

## 5. `/api/blob/*`

- Free の Origin Rules では、Hostヘッダーの上書きとDNSレコードの上書きがEnterprise限定なので、パス単位で別ホストへ振り分けられない（[Origin Rules](https://developers.cloudflare.com/rules/origin-rules/)）。Workerで中継する。
- Workerは前段キャッシュより先に動くので、#530の `nagi.suibari.com/api/blob/*` 向けのCache Ruleは移行後に効かなくなる。中継の `fetch` に `cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '404': 60, '500-599': 0 } }` を付けて、エッジに載せる（スパイクで実装済み）。
- 回数の最大要因なので、利用者が増えたらアプリ内の表示をAppViewから直接読む（§3・D6）。

## 6. Vercel固有部分の棚卸し（初版から変わらない部分）

### `api/` のエンドポイント

| エンドポイント                                                                 | 移行先                                                                        |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `profile-card` / `post-card` / `advent-card` / `wrapped-card` / `omikuji-card` | **AppViewへ**（§1）。Workerは中継だけ                                         |
| `spa`                                                                          | Workerで `env.ASSETS.fetch('/200')` に置き換える（`VERCEL_URL` が不要になる） |
| `missing-asset`                                                                | Workerで同じno-store 404を返す                                                |

### `vercel.json`

| 種類        | 件数               | 移行先                                                                                                                  |
| ----------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| headers     | 28規則（展開後36） | 静的アセットには `_headers`（上限100）。Workerの応答には同じ表をWorker側で当てる（`_headers` はWorkerの応答に付かない） |
| redirects   | 2                  | `_redirects`                                                                                                            |
| rewrites    | 32                 | Workerで扱う（`_redirects` の200は、ファイルの有無にかかわらず先に効くため）                                            |
| `cleanUrls` | —                  | `html_handling: auto-trailing-slash`（既定）                                                                            |

### 環境変数

| 変数                                                                                         | 移行時の扱い                                                                                                                         |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `PUBLIC_APPVIEW_URL`・`PUBLIC_APPVIEW_DIRECT`・`PUBLIC_VAPID_KEY`・`PUBLIC_UMAMI_WEBSITE_ID` | Workers Buildsのビルド変数へ写す（nagi-devのVAPIDは空）                                                                              |
| `NAGI_CLIENT_ORIGIN`                                                                         | `nagi-client-dev` にだけ設定する                                                                                                     |
| `VERCEL_ENV`                                                                                 | 独自の変数（例：`NAGI_DEPLOY_ENV`）へ置き換える（`vite.config.ts` のUmamiの条件、`deployment.ts`）                                   |
| `VERCEL_BRANCH_URL`                                                                          | 代わりが無い（D4）                                                                                                                   |
| `VERCEL_URL`（実行時）                                                                       | 不要になる                                                                                                                           |
| AppView側 `NAGI_CLIENT_DEPLOY_HOOK_URL`                                                      | Workers Buildsのデプロイフック（POST、10回/分まで）のURLに差し替える。AppViewは任意のURLへPOSTするだけなので、コードの変更は要らない |
| AppView側（新規）                                                                            | OGの共有の値（Workerのsecretと同じ値）                                                                                               |

本番・PreviewでVercelに入っている値はリポジトリから見えないので、切り替えの準備でオーナーが写す。

## 7. スパイクで見つかった現行との差（初版から）

本番Vercelと23パスを比べ、次の2点以外は一致した。

1. 生成済みブログ記事 `/blog/did:plc:…/<rkey>`：アセット配信がパス中の `:` を `%3A` に正規化し、生のURLに307を返す。`run_worker_first: ["/blog/did:*"]` で、Workerが正規化したパスでASSETSを引くと200になる（CPU 0.016ms）。記事の閲覧ごとにWorkerが1回起動する。
2. `.html` 付きのURLが、308ではなく307で飛ぶ。実害は無い。

ほかの確認：

- Range要求には206でなく200を返す。効果音は `fetch`＋`decodeAudioData` なので影響しない。
- `.well-known/assetlinks.json` は200で返る。
- `client-metadata.json` はバイト単位で一致した。

## 8. 切り替え手順と戻し方

1. **OGをAppViewへ（Vercelのまま）**：AppViewに `/api/og/*` を入れてデプロイする。Vercelの `api/*-card.tsx` を、共有の値を付けてAppViewへ中継するだけの関数に置き換える。`vercel.json` の外部rewriteではリクエストヘッダーを足せないので、関数で中継する。回数は現行と同じで、描画のCPUだけがPiへ移る。1週間、毎日の点検・Piの負荷・Blueskyのカードを見る。戻すときは関数を元に戻す（D10）。
2. **Workerの準備**：OpenSpecのchangeで合意してから、Worker・`wrangler.jsonc`・ルート表・環境変数の置き換え・テストの移植を入れる。この時点でも、Vercelでの配信は変えない。
3. **nagi-devで検証**：`nagi-client-dev` を作り、`nagi-dev.suibari.com` をVercelからこのWorkerへ移す。OAuthのサインイン・復元・ログアウト、OGP、ヘッダー、`/api/blob`、点検スクリプト（`scripts/check-share-images.mjs https://nagi-dev.suibari.com`）を1週間見る。route方式でも試し、アセット配信の振り分けを確かめる。
4. **本番の切り替え**：既存のプロキシ付きレコードを残し、Workerのroute `nagi.suibari.com/*` を足す（D5）。戻すときはrouteを消すだけで、DNSは触らない。超過時の動きは fail open にしておけば、枠を超えた分はVercelへ流れる。AppViewのデプロイフックのURLも同時に差し替える。
5. **観察**：1〜2週間、Workerの起動数（10万/日に対する割合）、エラー（1027・1102）、Piのload・メモリ・温度、OGの待ち行列と時間切れの件数、Umami、OAuth診断、毎日の点検を見る。
6. **片付け**：Vercelのプロジェクトを止める（D7）。

切り戻しの目安：次のどれか1つでも出たら戻す。

- OAuthのサインインかトークン更新が失敗する
- 共有画像の点検が失敗する
- 5xx・1027・1102が継続して出る
- 未知のURLが404にならない（SEO-05）
- OGの時間切れが継続して出る

## 9. 費用

| 構成                                    | 恒常費用           | 備考                                                          |
| --------------------------------------- | ------------------ | ------------------------------------------------------------- |
| **Workers Free＋OGはAppView（本計画）** | **$0＋Piの電気代** | 描画で増える電力はわずか（1日数分〜1時間弱のCPU）             |
| Workers Free＋OGはVercel Hobby          | $0                 | 基盤が2つ残る。VercelのCDN RequestsはOGの分だけ（月1〜2万回） |
| Vercel Hobbyのまま（#527の削減のみ）    | $0                 | 登録140〜170人前後で再び上限に届く見込み                      |
| Vercel Pro／Workers Paid                | $40／$5            | 前提条件により不採用                                          |

## 工数（Free＋OGはAppViewの構成）

| 作業                                                                                                                                                                 | 担当                   | 目安                             |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- | -------------------------------- |
| OpenSpecのchange（SEO-03/04/05/08/16/17・AUTH-01・D2/D3/D8〜D10、OGの置き場所の変更、known-gaps）                                                                    | Claude→オーナーが承認  | 0.5〜1日                         |
| AppViewのOG：ルート、データ取得のクエリ直呼び、worker_threadsのプールと待ち行列・時間切れ、共有の値の確認、レート制限、Cache-Control、共有コードの写し、実描画テスト | Claude（bot-tan-core） | 2〜3日                           |
| Worker本体（ルート表、`_headers`/`_redirects` の生成、rewrite・ヘッダー、OG・blob・publicationの中継とキャッシュ、`/blog/did:*`、missing-asset、spa）                | Claude                 | 1日（スパイクの骨格あり）        |
| クライアント：環境変数の置き換え、`api/*-card.tsx` と依存の削除、テストの移植（`vercel-rewrites`・`_missing-asset`・`_spa`）、点検スクリプトの調整                   | Claude                 | 1〜1.5日                         |
| （利用者が増えたら）アプリ内画像のAppView直接参照（D6）                                                                                                              | Claude                 | 0.5〜1日                         |
| Cloudflareの設定（Workers Builds×2、ビルド変数・secret、nagi-devのドメイン、route）、AppViewの環境変数（フックURL・共有の値）                                        | オーナー               | 0.5〜1日                         |
| 検証：OGのAppView化（1週間）→ nagi-dev（1週間）→ 本番の切り替えと観察（1〜2週間）                                                                                    | 両者                   | 暦で3〜4週間（作業は数時間ずつ） |

合計で実装5〜7.5人日。初版（Paid前提）の3〜5人日より、AppView側のOGの分だけ増える。

## 決めてほしいこと

### D1. 移行するか

- **(a) 推奨**：移行する（Workers Free＋OGはAppView）。#528〜#530は独立に進める。手順は §8 のとおり、OGのAppView化 → nagi-dev → 本番の順にする。
- (b) 見送り、#527の削減でVercel Hobbyに留まる。
- (c) Workers Freeへ移し、OGだけVercel Hobbyに残す。
- 理由：§2〜§4で、Freeの3つの枠（CPU・回数・ビルド時間）にはどれも余裕をもって収まった。Vercel Hobbyは登録140〜170人前後で再び上限に届く見込みで、見送りは長くもたない。(c) は実装が軽い。ただ、Vercelの運用とHobbyの一時停止の心配が残り、恒常費用ゼロの前提には合うが基盤が2つになる。

### D2. 課金プラン（確定）

Workers Paidは使わない（2026-12-24 オーナー決定）。Workers Cacheも、有効にすると静的アセットが課金対象になるので使わない。

### D3. nagi-devの作り方

- **(a) 推奨**：developを本番ブランチにした2つ目のWorker `nagi-client-dev` に `nagi-dev.suibari.com` を付ける。Workers Buildsでつなげない場合は、GitHub Actionsから `wrangler deploy` する。
- (b) Worker Previewsのカスタムドメイン（`develop.<任意>.suibari.com`）へ移る（nagi-devのURLと `client_id` が変わる）。

### D4. develop以外のブランチのPreviewとOAuth

- **(a) 推奨**：他のブランチのPreviewは作らない（Enable Preview Buildsを切る）。確かめたいものはdevelopへ入れて、nagi-devで確かめる。ビルド時間が月約440〜660分減る。AUTH-01を改める。
- (b) Previewは作るが、OAuthは使わない（未ログインの表示だけを確かめる）。
- (c) ブランチ名からPreviewのoriginを組み立ててOAuthを保つ（Cloudflareの別名の規則に合わせる必要があり、壊れやすい）。

### D5. 本番の切り替え方式

- **(a) 推奨**：既存のプロキシ付きレコードを残し、Workerのroute `nagi.suibari.com/*` で切り替える。超過時は fail open にする（観察期間はVercelが受け皿になる）。
- (b) Worker Custom Domainに付け替える。

### D6. `/api/blob/*` とアプリ内の画像

- **(a) 推奨**：移行時はWorkerで中継し、エッジに載せる。登録が増えて1日のWorker起動数が5万回（枠の半分）を超えたら、アプリ内の表示をAppViewの直接参照へ変える。
- (b) 移行と同時に直接参照へ変える（回数の余裕は最も大きいが、移行時の変更が増える）。
- (c) ずっと中継のみ（1,000人前後で枠に届くおそれ）。

### D7. 切り替え後のVercel

- **(a) 推奨**：2週間は戻し先（fail openの受け皿）として残し、Gitの連携は外す。その後プロジェクトを削除する。
- (b) 切り替えと同時に止める。

### D8. OGとアプリ内の名刺で共有しているコードの持ち方

`card/design.ts`・`card/qr.ts` などは、アプリ内の名刺のCanvas描画と共有している。

- **(a) 推奨**：AppViewへ写す（約460行）。写した元のコミットを記録し、どちらかを変えたら両方を直す決まりにする。共有画像と名刺の見た目は、点検とレビューで揃える。
- (b) 小さなnpmパッケージにして両方から使う（`@suibari/nagi-passport` と同じ形）。二重管理は無くなるが、公開と版上げの手間が増える。

### D9. AppViewのどこで描くか

- **(a) 推奨**：APIプロセスの中のworker_threads（各1本、計2並列）。デプロイと監視の仕組みは既存のまま。
- (b) OG専用のsystemdのサービスを足す。APIと切り離せるが、`deploy.sh` とインストール手順に手が入る。

### D10. 進める順番

- **(a) 推奨**：先にOGだけAppViewへ移し、Vercelのまま1週間確かめる。その後にWorkersへ移る。Piの負荷と見た目を、配信の切り替えと分けて確かめられる。
- (b) Workersへの移行と同時に行う。

## 未確認のこと

- **本番のCloudflareでの実測**：アカウントへのデプロイが要るため測っていない。Worker起動のCPU時間、route方式でのアセット配信の振り分け、本番での `:` の扱い、Workers Buildsでの実ビルド時間が含まれる。nagi-devで確かめる。
- **Workers Buildsの設定**：同じリポジトリの2つのWorkerに、別の本番ブランチを設定できるか。
- **Piの描画中のAPI応答**：worker_threadsで描いている間のAPIの応答時間。メモリの余裕（swapは使い切り）。OGを移す段階（D10a）で確かめる。
- **生成回数の分母**：カードの生成回数は、Vercelの関数がAppViewへ取りに来た回数からの推定。プロフィールカードとプレビューのカードは、取得の形から分けきれていない。
- **悲観的な見積もりの根拠**：画像の要求が人数の1.5乗で増えるという仮定は、計測ではなく見積もり。
- **範囲外**：AppView・PDSの移行とSSR化はしていない（issueの範囲外）。お知らせの文面は含めない。切り替えまで、利用者から見える変化は無い想定。

## 参考：Workers上でOGを描く場合（初版、Paid前提、採用しない）

`@vercel/og` 1.0.1のedge版（トップレベルの `fetch(import.meta.url)` と `process.env` の2か所を書き換えた写し）で、5種ともworkerdで描けた。

- 描画のCPU：ローカルworkerdの所要時間で250〜420ms。Freeの10msの25〜40倍で、Freeには載らない。
- バンドル：2,426 KiB（gzip 809 KiB）。
- 見た目：Node版との差は輪郭のアンチエイリアスだけ（知覚できる差は0.39%以下）。

コードは `spikes/cf-og/worker.ts`・`wrangler.jsonc` に残す。

## 再現手順

スパイクのコードは [`spikes/cf-og/`](../spikes/cf-og/README.md) にある。本番の設定には触れない。
