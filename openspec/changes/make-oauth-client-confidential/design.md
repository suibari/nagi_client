# Design

## Context

Nagiは公開クライアントとしてOAuthを使い、トークンとDPoP鍵はブラウザのIndexedDBにある（AUTH-02）。認可サーバーは公開クライアントのセッションを最長14日に区切る。confidential client（`private_key_jwt`）にすると、公式PDS（`@atproto/oauth-provider`）では最長2年、Nagiのサーバー（Tranquil v0.10.0）では最長730日になる（#467で確認）。

confidential clientは、PAR・トークン・失効の要求に、秘密鍵で署名したJWT（`client_assertion`）を付ける。秘密鍵はブラウザに置けないので、署名だけをサーバーで行う。#534で、署名の置き場所をAppView（nagi-api）にすると決めた（2026-12-24 オーナー承認）。

## Goals / Non-Goals

- セッションの寿命を延ばし、14日ごとのログインし直しを無くす。
- トークン・認可コード・DPoP鍵はブラウザから出さない。AppViewは署名だけを返す。
- 公開鍵を設定しないデプロイは、今と1バイトも違わない動きにする。
- 置かないもの：BFF（トークンをサーバーに保存する形）、SDKのフォーク、鍵の定期的な入れ替え、本番の切り替えの実施、お知らせ。

## Decisions

### AppViewは署名だけを返す

トークン要求をAppViewが代わりに送る案は採らない（オーナー決定）。トークンがAppViewを通ると、漏えい時の被害がサーバーにも広がる。さらに、認可サーバーから見た送信元がPiのIPに集まり、認可サーバーの回数制限に当たりやすくなる。

署名の中身は `iss`・`sub`（client_id）、`aud`（認可サーバーのissuer）、`jti`、`iat`、`exp`（60秒後）だけで、SDKが自分で署名するときと同じである（`@atproto/oauth-client` の `oauth-client-auth.js`）。この署名はトークンにもDPoP鍵にも結び付かない。署名だけを手に入れても、トークンを得るには、認可コードとPKCEの検証値、または更新のトークンとDPoP鍵が別に要る。

### SDKはフォークせず、fetchを包む

`BrowserOAuthClient` は `keyset` を `undefined` に固定し、保存層も外から差し替えられない。そこで、SDKの中は公開クライアント（`none`）のまま動かし、SDKに渡す `fetch` を包む（オーナー決定）。包んだfetchは、次をすべて満たす要求だけに署名を足す。

- POSTで、本文が `application/x-www-form-urlencoded`。
- 本文の `client_id` がこのデプロイの `client_id` と一致し、まだ `client_assertion` を持たない。

SDKは公開クライアントのとき、認可サーバーへのすべての要求（PAR・トークン・失効）の本文に `client_id` を入れ、PDSのAPI呼び出しには入れない。この形で見分ければ、要求先のURLの一覧を持たずに済む。DPoPの証明はSDKが包んだfetchの外側で付けるので、本文を書き換えても証明は変わらない。SDKの更新のたびに、`oauth-server-agent.js`（本文の組み立て）と `oauth-client-auth.js`（`none` のときの本文）の差分を確かめる。

失効の要求にも署名を付ける。オーナーが承認した計画は「PARとトークン窓口」だったが、公式PDSはconfidential clientの失効にもクライアント認証を求める。付けないと、ログアウトしてもトークンが認可サーバーで失効せず、最長2年残る。

ブラウザに保存したセッションの `authMethod` は `none` のまま変わらない。切り戻すときに保存分を書き換えずに済む。

### 署名の口の絞り込み

ブラウザそのものは認証できないので、「誰が呼んでも署名する」状態を次の3つで絞る（オーナー決定）。

1. **Origin**：AppViewが許可するクライアントのorigin（CORSと同じ `NAGI_CLIENT_ORIGIN`）のうちhttpsのものだけ。`client_id` は呼び出し側に選ばせず、Originから `<origin>/client-metadata.json` と決める。ブラウザ以外はOriginを偽れるので、これは他サイトのページから使わせないための絞り込みである。
2. **回数**：IPごとに1分30回（`NAGI_OAUTH_CLIENT_ASSERTION_RATE_LIMIT`）。Tranquilのアクセストークンは5分なので、使っている間は5分に1回ほど呼ぶ。複数のアカウントや同じIPの家族を見込んでも余裕がある。
3. **aud**：送られたURLのoriginから認可サーバーのmetadataを取り、`issuer` が一致し、URLがPAR・トークン・失効のどれかで、`private_key_jwt` に対応していることを確かめる。取得は公開のホストだけに限り（SSRF対策、AppViewの `safeFetch`）、10分覚える。

DPoP鍵との結び付けはできない。署名の中身にDPoP鍵を入れる仕組みがRFC 7523に無いためである。

confidential clientにすると、公式PDSは同意画面を省くことがあり、`prompt=none` も許す。戻り先は `nagi.suibari.com` に固定のままなので、第三者が認可コードを受け取ることはない。受け入れるリスクは「盗まれたトークンの寿命が延びる」「同意画面が省かれる」の2点である。

### 切り替えはビルド時の公開鍵で行う

`NAGI_OAUTH_CLIENT_JWKS` があるビルドだけ、metadataを `private_key_jwt` にし、ブラウザの署名も有効にする。metadataとブラウザのコードは同じビルドで配るので、片方だけが切り替わることはない。本番もこの値を読み、切り替えと切り戻しはCloudflare Workers Buildsのビルド変数の設定と再デプロイで行う。値に秘密鍵の成分（`d` など）があればビルドを止め、秘密鍵の誤配信を防ぐ。

署名の口のURLは既定でAppViewのURL（`PUBLIC_APPVIEW_URL`）から作る。検証用に `PUBLIC_OAUTH_CLIENT_ASSERTION_URL` で差し替えられる。

### 切り替え直後の食い違い

認可サーバーはclient metadataを覚えている（公式PDSは約10分、Tranquilは1時間）。その間の2つの実装の動きを、ソースで確かめた。

| 状況                                                   | 公式PDS（oauth-provider 0.31）                 | Tranquil（v0.10.0）                              |
| ------------------------------------------------------ | ---------------------------------------------- | ------------------------------------------------ |
| まだ公開クライアントと覚えている所へ署名を付けて送る   | 署名を見ずに公開クライアントとして通す         | `invalid_client`（資格を送った公開クライアント） |
| confidentialと覚えた所へ署名なしで送る                 | `invalid_request`（`client_assertion` が要る） | `invalid_client`                                 |
| 更新でクライアント認証が通らない                       | 更新のトークンを消費する前に拒む               | 更新のトークンを消費する前に拒む                 |
| 認可コードの交換でクライアント認証が通らない           | コードを消費する前に拒む                       | **コードを消費してから拒む**                     |
| 公開クライアントで作ったセッションを署名付きで更新     | 格上げを許す                                   | 格上げを許す                                     |
| 切り戻した後に、格上げ済みのセッションを署名なしで更新 | `invalid_grant`（トークンは消える）            | `invalid_grant`                                  |

ここから次のようにした。

- 署名を付けた要求が、公開クライアントに資格を送ったことを理由に `invalid_client` で拒まれたら、署名を外して1回だけ送り直す。更新とPARでは、送り直しで更新のトークンを失わない。
- 送り直したら、その認可サーバーをしばらく（10分）「公開クライアントと覚えている」とみなし、署名を付けずに送る。Tranquilでは認可コードの交換の失敗がコードを消費するので、PARの直後の交換で署名を付けないことが要る。PARと交換の間にmetadataの覚えが切り替わると、そのログインは失敗し、もう一度ログインすれば通る。
- 切り替え前に読み込んだ古いタブは、署名を付けずに送り続ける。認可サーバーがconfidentialと覚えた後は、そのタブのトークンの更新が `invalid_client`・`invalid_request` で失敗する。更新のトークンは消費されず、ライブラリも保存したセッションを消さない（`invalid_grant` でないため）。読み込み直せば通る。
- 公式PDSの格上げは `compareClientAuth` の `none` の分岐、Tranquilは `ensure_client_auth_binding` で許されている。

### 鍵の入れ替えは全員のログアウトを伴う

格上げ後のセッションは、どちらの実装でも署名した鍵（`kid`・鍵の指紋）に結び付く。別の鍵で署名すると `invalid_grant` になり、セッションが消える。Tranquilは、metadataから鍵が消えたセッションを更新のときに取り消す。したがって鍵を入れ替えると、格上げ済みの全員が一度ログインし直しになる。鍵の定期的な入れ替えはせず、漏えいしたときだけ入れ替える。

鍵の控えは必須とする（オーナー決定）。秘密鍵を失うと、新しい鍵へ入れ替えるしかなく、全員がログインし直しになる。

### 切り戻しは片道

公開クライアントへ戻すと、格上げ済みのセッションは署名なしの更新で `invalid_grant` になり、全員がログアウトする。これを受け入れる（オーナー決定）。戻すのは、署名の口が長く止まり、直せないときに限る。

### 署名を得られないとき

署名を得られなければ、認可サーバーへ要求を送らずに失敗とする。署名なしで送っても、confidentialと覚えた認可サーバーは拒むだけで、Tranquilの認可コードの交換ではコードを失う。失敗は、要求先を署名の口のURLにした `FetchRequestError` として投げる。SDKはこれを `invalid_grant` と見なさないので保存したセッションを消さず、AUTH-23の判定は一時的な失敗として試し直す。失敗の表示（UI-26）は、宛先がAppViewなのでNagiのサーバーを名指しする。

AppViewが止まると、新しいログインとトークンの更新も止まる。Piは単一障害点になる。アクセストークンが切れるまで（公式PDSは数十分、Tranquilは5分）は使い続けられる。

### プライバシーポリシー

ログインの開始・更新・ログアウトのときに、Nagiのアプリが要求先の認可サーバーのURLをNagiのサーバーへ送り、署名を受け取ることを書き足す。Nagiのサーバーはトークンを受け取らず、URLも保存しない。IPアドレスは既存の記述どおり、回数制限のためにメモリ上で扱う。文面はオーナーの承認を得てから公開する。

## 運用の手順

### 鍵を作る

AppViewのリポジトリで `pnpm --filter nagi-appview oauth-client:key` を実行する。秘密鍵（`NAGI_OAUTH_CLIENT_PRIVATE_JWK`）と公開鍵（`NAGI_OAUTH_CLIENT_JWKS`）を出力する。秘密鍵はAppViewの `.env` と、運営者のパスワード管理の2か所に置く。公開鍵は秘密鍵から作り直せる（`--public`）。

### 本番を切り替える

1. AppViewに `NAGI_OAUTH_CLIENT_PRIVATE_JWK` を設定してデプロイし、`curl -X POST -H 'Origin: https://nagi.suibari.com' -H 'content-type: application/json' -d '{"endpoint":"https://bsky.social/oauth/token"}' https://nagi-api.suibari.com/api/oauth/client-assertion` で署名が返ることを確かめる。
2. Cloudflare Worker nagi-client のBuild variablesに `NAGI_OAUTH_CLIENT_JWKS` を設定し、再デプロイする。
3. `https://nagi.suibari.com/client-metadata.json` が `private_key_jwt` と同じ `kid` の公開鍵を返すことを確かめる。
4. 1時間（Tranquilの覚えの長さ）の間、ログインと更新が通ることを見る。計測の `oauth_session_lost_other`・`oauth_session_refresh_rejected` が増えていないかも見る。

### 漏えいしたとき

1. 新しい鍵を作り、AppViewの秘密鍵とCloudflare側の公開鍵（Build variables）を同時に差し替えて、両方をデプロイする。
2. 古い鍵で作られたセッションは更新できなくなり、格上げ済みの全員がログインし直しになる。

### 切り戻すとき

CloudflareのBuild variablesから `NAGI_OAUTH_CLIENT_JWKS` を消して再デプロイする。格上げ済みの全員がログアウトする。

## Risks / Trade-offs

- 鍵を失う・誤って差し替えると、全員が一斉にログアウトする。
- 切り戻すと、格上げ済みの全員がログアウトする。
- AppViewが止まると、新規ログインとトークンの更新が止まる。
- XSSで盗まれたトークンの被害期間が延びる。
- SDKの本文の組み立てが変わると、署名を付ける要求の見分けが外れることがある。外れると要求が公開クライアントとして届き、認可サーバーに拒まれる（トークンは失わない）。
- 公式PDSの本番の版とmetadataの覚えの長さは、外から確かめた範囲に限る。
- 切り替え前に読み込んだ古いタブは、読み込み直すまで、APIを呼ぶたびに拒まれる更新を認可サーバーへ送り続ける（実機でおよそ6秒ごと）。トークンは失わない。
- Tranquilでは、ログアウトしてもサーバー側のセッションが残る（失効をアクセストークンで送るため、既存の不整合）。confidential clientでは残る期間が延びる。
