# Proposal

## Why

NagiのOAuthは公開クライアント（`token_endpoint_auth_method: none`）で、認可サーバーはセッションの寿命を最長14日に区切る。毎日使っていても14日で一度ログインし直しになる。confidential client（`private_key_jwt`）にすると、公式PDSでは最長2年、Nagiのサーバー（Tranquil）では最長730日に延びる。

#467（2026-12-20）では、署名をVercel Functionに置く前提で呼び出し回数と費用が読めず、見送った。#534では、署名を既存のAppView（nagi-api）に置けることを前提に検討し直した。2026-12-24、オーナーが計画の推奨案どおりの実装を承認した。

## What Changes

- AppViewに、Nagiのクライアントであることを示す署名（`client_assertion`、60秒有効）だけを返す口を足す。トークン・認可コード・DPoP鍵はAppViewへ送らない。
- クライアントは `@atproto/oauth-client-browser` をフォークせず、渡す `fetch` を包む。認可サーバーへの認可要求の登録（PAR）・トークン・失効の要求にだけ、AppViewで得た署名を付け足す。PDSへのAPI呼び出しには付けない。
- 公開鍵をビルド時の環境変数 `NAGI_OAUTH_CLIENT_JWKS` で受け取り、設定したデプロイだけ `/client-metadata.json` を `private_key_jwt` と `jwks` にする。未設定なら今と同じ公開クライアントのまま動く。
- 同じ `client_id` で一斉に切り替える。認可サーバーが切り替え前のmetadataを覚えている間に署名を拒んだら、署名を外して1回だけ送り直す。この送り直しで更新のトークンが消費されないことを、両方の認可サーバーで確かめる。
- 署名を得られないときは、一時的な失敗としてセッションを残す（AUTH-23）。ログインの開始なら、Nagiのサーバーに接続できなかったと伝える（AUTH-20・UI-26）。
- 切り戻しは片道になる（戻すと格上げ済みの全員がログアウトする）ことを受け入れ、鍵の控えを必須にする。
- プライバシーポリシーに、ログインの開始と更新のときにNagiのサーバーが署名だけを行い、トークンを受け取らないことを書き足す。文面はオーナーの承認待ち。

置かないもの：トークンをサーバーに集める形（BFF）、SDKのフォーク、本番の切り替えの実施、鍵の定期的な入れ替え、お知らせ。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-24（confidential clientとしての署名）・AUTH-25（切り替え直後の食い違い）・AUTH-26（署名を得られないとき）を加える。AUTH-01のmetadataのシナリオを足す。
- `appview-protocol` — API-49（署名の口）・API-50（署名する前の確認）を加える。
- `moderation-privacy` — MOD-05は変えない。プライバシーポリシーの本文を書き足し、更新日を上げる。

## Impact

- クライアント：`src/lib/oauth/deployment.ts`（metadata）、`src/lib/oauth/client.ts`（fetchの差し込み）、新しい `src/lib/oauth/client-assertion.ts`、プライバシーポリシー（日英）、`src/lib/legal/meta.ts`。
- AppView（bot-tan-core）：署名の口、鍵と許可する呼び出し元の設定、IPごとの回数制限、鍵の生成スクリプト。
- 運用：AppViewに秘密鍵（`NAGI_OAUTH_CLIENT_PRIVATE_JWK`）、Vercelに公開鍵（`NAGI_OAUTH_CLIENT_JWKS`）。切り替え・鍵の控え・漏えい時の手順はdesign.mdに書く。
- 端末に保存するデータは増やさない。AppViewは署名の要求を保存しない。
- お知らせは同梱しない（UI-22）。
