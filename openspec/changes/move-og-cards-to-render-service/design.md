# Design

## Context

共有画像は `@vercel/og`（1.0.1固定、seo-deployment D9）で描くVercelの関数だった。Workers Freeの10ms CPUには収まらず、Paidは使わない。調査メモ（`docs/cloudflare-migration-plan.md`、#533）では、Pi 5で1枚580〜1,025ms、Zorinで78〜188msのCPUだった。オーナーは描画をZorinの別サービスに置くと決めた（2026-12-24、#532のD9）。

## Goals / Non-Goals

- 描画の結果を1画素も変えずに、描画の場所だけを移す。
- Zorinが止まっても、Nagi本体（静的配信・`/api/spa`・AppView）は止めない。共有画像は既定の画像に劣化してよい。
- Vercelのまま24時間観察してから、Workersへ移る（#532のD10）。
- 置かないもの：AppViewの変更、Workersの実装、描画の見た目の変更。

## Decisions

- **置き場所はnagi_clientの `og/`。** AppView（bot-tan-core）とは切り離す（オーナー決定）。カードの描画は `src/lib/card` などクライアントのデザインの定数と、`src/lib/og` の判定を共有するので、同じリポジトリに置けば写しを作らずに済み（#532のD8で懸念した約460行の写しが要らない）、カードの見た目の変更とテストが1つのPRで済む。別リポジトリ（例：`suibari/nagi-og`）にする案は、共有コードをnpmで配るか写すかが要るので採らない。Vercelはリポジトリ直下の `api/` だけを関数にするので、`og/` は配信されない。
- **サービスは素のNodeのHTTPサーバーとworker_threads。** カードの関数はVercelの req/res の形（`status`・`setHeader`・`end`）のまま、worker の中で応答を写し取る response を渡して呼ぶ。描画のCPUでHTTPの受け付けを止めないよう、描画は必ずworkerで行う。サービスはDBもAppViewの内部も触らず、データはAppViewの公開APIから取る（従来と同じ取得先・同じ上限）。
- **同時2枚・待ち16件・4.5秒で諦める。** 調査メモの設計を維持する。待ちが上限なら即座に503、受け付けから4.5秒で描画の途中でも503を返す。satoriの描画は途中で止められないので、諦めた描画は枠の中で最後まで続け、結果を捨てる。外部の取得が戻らないなどで30秒を超えた描画は、workerを作り直して枠を取り戻す。Zorinでの1枚は約1.1秒（AppView・フォント・画像の取得を含む。本番Vercelは2.6〜3.7秒）なので、2枠で毎分100枚前後を描ける。現在の山（毎分20枚）の5倍。値は環境変数で変えられる。
- **既定画像への切り替えは前段（中継）が行う。** OGサービスは混雑・時間切れ・失敗を `no-store` の503で返し、中継が `/nagi_ogp.jpg` への307にする。中継の時間切れは5秒（サービスの4.5秒より長くし、サービスが先に返す）。前段のCloudflareは `.png` のURLを既定でキャッシュするので、劣化の307には `Cache-Control`・`CDN-Cache-Control`・`Cloudflare-CDN-Cache-Control` の `no-store` を付ける（missing-assetと同じ扱い）。カードの関数自身が返す既定画像への307（不正な引数・非公開の投稿など）は、従来どおりそのまま返す。
- **鍵はヘッダーで渡す。** `vercel.json` の外部rewriteではリクエストヘッダーを足せないので、関数で中継する。鍵は32文字以上、比較は `timingSafeEqual`。鍵が無いと描かずに403を返すので、公開のホスト名に直接来た要求でZorinのCPUを使わせない。Workersへ移ったあとはWorkerが同じヘッダーで中継する。
- **キャッシュは前段だけ。** カードの `Cache-Control`（`s-maxage` など）をそのまま返し、Vercel（移行後はCloudflare）のCDNが保持する。`nagi-og.suibari.com` のURLは拡張子が無く、Cloudflareは既定でキャッシュしない。OGサービス側にキャッシュ層は置かない。
- **ログは1要求1行のJSON。** カード名・状態・結果（rendered・queue_full・timeout・worker_error・forbidden）・待ち時間・描画時間だけを journald に出す。DIDなどの問い合わせ内容は残さない。`/stats`（鍵が要る）は直近500件の描画時間のp50・p90と件数を返す。`/healthz` は鍵なしで `ok` だけを返す。

## Risks / Trade-offs

- **Zorinの停止・再起動・回線断。** その間に作られた共有カードは既定の画像になり、Blueskyなどがカードを保存した場合は戻らない。受け入れる（オーナー決定）。
- **AppViewのゲスト用レート制限。** 描画のための取得がすべてZorinの1つのIPから来る。xrpcのゲスト枠は毎分60回で、現在の山（毎分20枚、1枚1〜3回の取得）では収まる見込みだが、観察で429を確かめる。超えるならAppViewで許可の仕組みを足すかを別に判断する（AppViewのリポジトリの変更になる）。
- **Zorinの他のサービスとの競合。** GPU・音声のサービスと同居する。systemdのユニットで `Nice=10`・`CPUQuota=200%`・`MemoryMax=1500M` にする。
- **Vercelの関数の時間。** 中継はZorinの応答を待つだけで、CPUはほぼ使わない。呼び出し回数は従来と同じ。
