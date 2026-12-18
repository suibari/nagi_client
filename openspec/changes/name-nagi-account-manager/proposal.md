# Proposal

## Why

本番の `https://pds.nagi.nexus` を直接開くと、ログイン画面の見出しの下に「ログイン先：Tranquil PDS Account Manager」と表示される（2026-12-18、本番で確認）。[Issue #438](https://github.com/suibari/nagi_client/issues/438)。

「ログイン先：」の後ろはサーバーの名前ではなく、ログインを求めているアプリの名前（OAuthのクライアントの `client_name`）である。Nagiから来た場合は「Nagi」と出るが、直接開いた場合はサーバーの画面の中のアカウント管理がログイン先になり、その名前が上流の初期値のままになっている。サーバーの名前を「Nagi」にしても、この表示は変わらない。

## What Changes

- サーバーの画面が配るアカウント管理のクライアント情報（`oauth-client-metadata.json`）の `client_name` を「Nagi」にする。ほかの項目は上流と同じに保つ。
- 組み立てるときに、`client_name` 以外が上流と同じかを確かめ、違えば止める。

「ログイン先」の行は残す。Nagiアプリのクライアント名、パスキーの作成画面に出るサービス名、メールの差出人の名前、サーバーの名前は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session`：AUTH-16に、アカウント管理のログイン先の名前を加える。

## Impact

- サーバーの画面：`pds-ui/overlay/public/oauth-client-metadata.json`（追加）、`pds-ui/build.sh`、テスト。クライアント（`src/`）は変えない。
- 本番への反映は、組み立てた画面を配置し直して再起動したときに行われる。このchangeでは配置しない。
- お知らせは同梱しない。
