# Spec Delta

## ADDED Requirements

### Requirement: API-49 OAuthのクライアントの署名

AppViewは `POST /api/oauth/client-assertion` で、Nagiのクライアントの `client_assertion`（RFC 7523のJWT、ES256、60秒有効）を返さなければならない（MUST、AUTH-24）。本文は `{ "endpoint": "<認可サーバーのURL>" }` だけを受け取り、トークン・認可コード・DPoP鍵・DIDを受け取らない。応答は `{ "clientAssertionType": "urn:ietf:params:oauth:client-assertion-type:jwt-bearer", "clientAssertion": "<JWT>" }` とし、キャッシュさせない。署名した内容・送り先を保存しない。秘密鍵（`NAGI_OAUTH_CLIENT_PRIVATE_JWK`）が無い・不正なときは、AppView全体を止めずに署名だけを止め、501を返す。

#### Scenario: Nagiのクライアントから署名を求める

- **WHEN** `Origin: https://nagi.suibari.com` で、`endpoint` に `https://bsky.social/oauth/token` を送る
- **THEN** `iss`・`sub` が `https://nagi.suibari.com/client-metadata.json`、`aud` が `https://bsky.social`、`exp` が60秒後のJWTを返す

#### Scenario: 鍵を設定していない

- **WHEN** 秘密鍵を設定していないAppViewに求める
- **THEN** 501を返す。ほかのAPIは動き続ける

### Requirement: API-50 署名する前の確認

AppViewは、API-49で署名する前に呼び出し元と送り先を確かめ、満たさなければ署名してはならない（MUST NOT）。`Origin` は許可するクライアントのorigin（`NAGI_CLIENT_ORIGIN`）のうちhttpsのものに限り、`iss`・`sub` はそのoriginの `client_id`（`<origin>/client-metadata.json`）にして、呼び出し側に選ばせない。`endpoint` はhttpsで、そのoriginの `/.well-known/oauth-authorization-server` が実在し、`issuer` がそのoriginと一致し、`endpoint` がPAR・トークン・失効のどれかのURLで、`private_key_jwt` に対応していなければならない。`aud` はその `issuer` にする。metadataは公開のホストからだけ取得し、しばらく覚える。同じIPからの回数は既定で1分に30回までとする。

#### Scenario: 許可していないoriginから求める

- **WHEN** `Origin` が無い、または許可していないoriginから求める
- **THEN** 403を返し、署名しない

#### Scenario: 認可サーバーでないURLを送る

- **WHEN** `endpoint` のoriginに認可サーバーのmetadataが無い、`endpoint` がmetadataのPAR・トークン・失効のURLでない、または非公開のアドレスを指す
- **THEN** 400を返し、署名しない

#### Scenario: 同じIPから繰り返し求める

- **WHEN** 同じIPから1分に上限を超えて求める
- **THEN** 429と待つ秒数を返す
