# Design

## Context

OAuthのstateとIndexedDBのセッションはoriginごとに保存され、認可サーバーはclient metadataをキャッシュする。そのためPreviewでもOAuthの正規originを1つに固定し、別のoriginで開いたらパス・クエリ・ハッシュを保って正規originへ移している（AUTH-01、auth-session D2）。正規originはビルド時に `vite.config.ts` でクライアントへ埋め込み、`/client-metadata.json` もビルド時の環境変数から同じ関数で組み立てる。

`develop` のPreviewを `nagi-dev.suibari.com` で開けるようにするには、その環境だけ正規originを差し替える必要がある。

## Goals / Non-Goals

- `develop` のPreviewを `https://nagi-dev.suibari.com` でサインインできるようにし、本番の挙動は1バイトも変えない。
- 他のブランチのPreviewは従来どおり固定ブランチURLで動かす。
- 置かないもの：本番originの環境変数化、常設のPreview AppView、OGP・canonicalの切り替え。

## Decisions

- **判定はブランチ名ではなく環境変数 `NAGI_CLIENT_ORIGIN` で行う（2026-12-22 オーナー決定）。** issueでは `VERCEL_GIT_COMMIT_REF === 'develop'` を想定していたが、Vercelの環境変数はPreviewのブランチ単位で設定できる。ドメイン名をコードに持たず、割り当てを変えるときにコードを変えずに済む。ブランチ名の判定だと、Vercel側でドメインを割り当てていないのにoriginだけが切り替わる、といった食い違いも起こりうる。
- **本番では `NAGI_CLIENT_ORIGIN` を読まない。** 本番originはコード内の定数のまま（オーナー決定）。誤って全環境に設定しても本番のmetadataとcallbackは変わらない。
- **値はhttpsのoriginだけを受け付け、本番originは拒む。** パス・クエリ・ポート・資格情報付きや `http:` は構成エラーとしてビルドを止める。本番originを入れたPreviewは本番の `client_id` を名乗り、Previewから本番へ移す動きになるので止める。空白だけの値は未設定として扱う（Vercelの画面で値を消したときと同じにするため）。
- **noindexは `vercel.json` のホスト条件付きヘッダーで付ける。** `nagi-dev.suibari.com` へのすべてのパスに `X-Robots-Tag: noindex, nofollow` を付ける。本番ホストには効かない。同じキーが重なったときの優先はVercelの文書に書かれていないので、X-Robots-Tagを返す規則がすべてnoindexを含むことをテストで固定し、どれが勝ってもnoindexになるようにする。`noindex` はアクセス制限ではなく、Previewは公開で到達できる。
- **Pushは環境変数で止める。** Previewの `PUBLIC_VAPID_KEY` を空にすると、既存の判定（Pushが使えない環境）で購読そのものを作らない。本番の購読を上書き・重複させず、通知のリンクもPreviewへ向かない。コードは変えない。
- **共有URLはnagi-devになってよい（2026-12-22 オーナー決定）。** シェア・名刺・ふりかえりなどの共有URLは開いているoriginから作るので、Previewでは `nagi-dev.suibari.com` になる。Preview用の動作として許容する。canonical・OGPの画像・sitemap・お知らせの絶対URLは定数の本番originなので変わらない。
- **アクセス解析は既存の条件のまま。** Umamiは本番ビルドを本番ホストで開いたときだけ読み込む（SEO-08）ので、Previewは数えない。Vercel Web AnalyticsはPreviewのデプロイを本番と別の環境として記録する。
- **後方互換の原則の正本はこのリポジトリのOpenSpec（API-37・API-38）に置く（2026-12-22 オーナー決定）。** 常設のPreview AppViewを作らず、`nagi-dev` は本番AppViewへ接続する。運用の手順（AppViewを先にデプロイする等）は appview-protocol の design.md に書き、READMEから参照する。AppViewの実装はbot-tan-coreにあり、そちらのAPI仕様書へ正本を移すかは別issueで判断する。

## Risks / Trade-offs

- `nagi-dev` からの操作は本番のデータに書き込まれる。テスト用のDBは用意しない。
- 初回は再同意が要り、セッションは本番originと別になる。
- AppViewのCORSが `nagi-dev.suibari.com` を許していないと、直接呼ぶAPIが失敗する。AppView側の設定はこのリポジトリから確かめられないので、デプロイ後に確認する。
- VercelのDeployment Protectionが有効だと、認可サーバーが `/client-metadata.json` を読めない。設定はデプロイ後に確認する。
