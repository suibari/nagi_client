# Design

## Context

配信はVercel（静的ファイル＋Functions）で、前段にCloudflareのプロキシがある。`vercel.json` に headers 28規則・redirects 2・rewrites 32がある。Workers Freeは1日10万回の起動・1回10msのCPUまで。静的アセットへの要求は起動に数えない。調査メモの実測では、Workerに残る処理は1回0.006〜0.16msで、起動は今の規模で1日5,000〜6,000回だった。

## Goals / Non-Goals

- Vercelで返していたのと同じ状態・ヘッダーで返す。Vercelでの配信は、このchangeでは変えない。
- 本番の切り替えと戻しを、routeの追加と削除だけで済ませる。
- 置かないもの：Worker専用の表への書き換え、Preview環境の追加、課金プラン。

## Decisions

- **表は `vercel.json` の1つだけ。** Workerはビルド時に `vercel.json` を取り込み、rewrite・redirect・headersを同じ意味で解釈する（`worker/routes.ts`）。静的アセット向けには `_headers`（36規則、上限100）と `_redirects` を作る。rewriteを `_redirects` の200に写さないのは、`_redirects` が実ファイルの有無にかかわらず先に効き、Vercelの「ファイルが無いときだけrewrite」と意味が変わるため。Vercelを止めた後に、Worker専用の表へ移すかを決める。
- **アセットが先、Workerは残りだけ。** `not_found_handling: none` にして、アセットに無い要求だけをWorkerへ回す。`_headers` はWorkerの応答に付かないので、Workerの応答には同じheadersの規則をWorkerが付ける。応答が自分で付けた `Cache-Control` を規則より優先するのは、Vercelと同じ（D8）。
- **`/blog/did:*` だけWorkerを先に通す。** アセットの配信はパスの `:` を `%3A` に直して307を返すので、Workerが直したパスで記事を引く。記事が無いときは、直す前のパスで転送やrewriteを当てる（直したパスのまま転送すると、転送先に `%3A` が残る）。記事を開くたびに起動を1回使う。
- **カードはOGサービスへ中継し、取得側でエッジに保存する。** Workerの応答はCloudflareのキャッシュに載らないので、OGサービスへの取得に `cacheEverything` を付け、カードの `s-maxage` で保存させる。3xx〜5xxには負のTTLを付けて保存しない。保存した画像は `nagi-og.suibari.com` のURLでも返るが、公開している画像と同じもので、Zorinを描かせない。`/api/blob` はCIDで中身が決まるので、2xxを1日、404を60秒保存し、5xxは保存しない。
- **デプロイ先の判定は `NAGI_DEPLOY_ENV`。** Workers Buildsには `VERCEL_ENV` が無い。`WORKERS_CI` があるのに `NAGI_DEPLOY_ENV` が無いビルドは止める。指定を忘れたnagi-devのビルドが本番の `client_id` を名乗るのを防ぐ。Vercelでは従来どおり `VERCEL_ENV` を使う。
- **Vercel Web AnalyticsはVercelのビルドだけ（`VERCEL=1`）。** Workersでは `/_vercel/insights/script.js` が404になる。そのうえ、ページを開くたびにWorkerの起動を使う。`track()` の呼び出しは、スクリプトが無ければ何も送らない。
- **routeとカスタムドメインはダッシュボードで付ける。** 設定ファイルに書くと、デプロイのたびに切り替えが起き、戻しにもデプロイが要る。本番のrouteは失敗時の扱いを「Vercelへ流す（fail open）」にする。Freeの上限を超えた分は、Vercelを残している間（D7）はVercelが返す。
- **ビルドはWorkers Builds、2つのWorker。** 本番 `nagi-client` はmain、`nagi-client-dev` はdevelopをビルドする（D3）。develop以外のPreviewは作らない（D4）。Workers Buildsは依存を自動で入れないので、ビルドのコマンドで `npm ci` する。

## Risks / Trade-offs

- **ゾーンのキャッシュ設定。** 本番では `/robots.txt`・`/client-metadata.json`・画像などに、ゾーンの設定によるブラウザ向けの長いCache-Controlが付いている（Vercelの応答には無い）。Workersの静的アセットに同じ設定が効くかは確かめていない。効かなくても、静的アセットは起動に数えないので費用は増えない。nagi-devで確かめる。
- **ダッシュボードで付けたroute・ドメインと `wrangler deploy`。** 設定ファイルにrouteが無いときに、デプロイがダッシュボードのrouteを消すかは公式文書に書かれていない。nagi-devで、カスタムドメインを付けた後にデプロイして確かめる。消える場合は、nagi-devのカスタムドメインを設定ファイルに書く。
- **Worker専用の差。** `.html` 付きURLの転送が308でなく307になる。転送とWorkerの応答に、Vercelのときは付かなかったセキュリティのヘッダーが付く。どちらも害は無い。Range要求には206でなく200を返す。
- **Vercel Web Analyticsの記録が止まる。** 移行後の数字はUmamiだけになる。プライバシーポリシーの記述は、Vercelを止めるときに改める（オーナーが判断する）。
