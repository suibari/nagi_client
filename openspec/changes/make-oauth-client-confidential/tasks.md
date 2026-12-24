# Tasks

## 1. 仕様

- [x] 1.1 AUTH-24〜26・AUTH-01・API-49・API-50を差分仕様に書き、厳格検証する。要件IDはすべてのoriginブランチで未使用を確かめた（AUTH-23・API-48まで使用済み。長さの警告を受けてAUTH-24とAPI-49を分けた）。
- [x] 1.2 公式PDS（`@atproto/oauth-provider` 0.31.0）とTranquil（v0.10.0）のソースで、クライアント認証の失敗と更新のトークン・認可コードの消費の順序、格上げの可否を確かめ、design.mdに表で残す。

## 2. AppView（bot-tan-core）

- [x] 2.1 `POST /api/oauth/client-assertion`：Origin・IPごとの回数・認可サーバーのmetadataを確かめて署名する。鍵が無ければ501。
- [x] 2.2 秘密鍵の設定（`NAGI_OAUTH_CLIENT_PRIVATE_JWK`）と回数の枠（`NAGI_OAUTH_CLIENT_ASSERTION_RATE_LIMIT`）、`.env.example`。
- [x] 2.3 鍵の生成と、秘密鍵からの公開鍵の作り直しのスクリプト。
- [x] 2.4 単体テスト（署名の中身と検証、Origin、送り先、metadataの覚え、501）。

## 3. クライアント

- [x] 3.1 `NAGI_OAUTH_CLIENT_JWKS` を読み、metadataを `private_key_jwt` と `jwks` にする。秘密鍵の成分があればビルドを止める。
- [x] 3.2 SDKに渡すfetchを包み、PAR・トークン・失効の要求に署名を足す。切り替え直後の `invalid_client` では1回だけ形を変えて送り直し、公開クライアントと分かった認可サーバーを10分覚える。
- [x] 3.3 署名を得られないときは、署名の口を宛先にした一時的な失敗として投げる。
- [x] 3.4 ライブラリの `OAuthServerAgent` を実物で使う単体テスト。e2eのライブラリの差し替えに `FetchRequestError` を足す。
- [x] 3.5 プライバシーポリシー（日英）に追記し、更新日を上げる。文面はオーナーの承認待ち。

## 4. 実機での確認

- [x] 4.1 Previewで、公開クライアントのまま公式PDSとNagiのサーバーのアカウントでログインする。nagi-devは署名の口が本番のAppViewに無いため使わず、このブランチのPreviewと、トンネル越しの検証用の署名の口で行った。
- [x] 4.2 公開鍵を入れて再デプロイし、認可サーバーが前のmetadataを覚えている間の更新（Tranquilの送り直し）が、同じ更新のトークンで通ることを確かめる。
- [x] 4.3 認可サーバーが切り替えを読み込んだ後の更新で、セッションが格上げされることを確かめる（Tranquilはデータベースで期限を見る。14日→90日、`client_auth` が `private_key_jwt`）。
- [x] 4.4 古いタブ（署名を付けない）の更新が拒まれても、更新のトークンが消費されず、読み込み直したタブで通ることを確かめる（Tranquilで確認。公式PDSは未確認）。
- [x] 4.5 confidential clientとしての新規ログインと、ログアウト時の失効。Tranquilの失効はアクセストークンではセッションを消さない（既存の不整合、known-gaps）。

## 5. 同期

- [x] 5.1 主仕様（auth-session・appview-protocol）・design.md・known-gaps.mdを実装に合わせる。
- [x] 5.2 本番の切り替え手順をPR本文に書く（実施しない）。
