# Spec Delta

## ADDED Requirements

### Requirement: AUTH-24 confidential clientとしての署名

ビルド時に公開鍵（`NAGI_OAUTH_CLIENT_JWKS`）を設定したデプロイでは、クライアントはconfidential client（`private_key_jwt`）として認可サーバーへ要求しなければならない（MUST）。PAR・トークン・失効の要求を送るたびに、AppViewの署名の口（API-49）から署名（`client_assertion`）を得て、要求に付け足す。AppViewへ送るのは要求先の認可サーバーのURLだけで、トークン・認可コード・DPoP鍵を送ってはならない（MUST NOT）。認可サーバーへの要求でないものには署名を付けない。公開鍵を設定していないデプロイ（ローカル開発を含む）は公開クライアントのまま動き、署名の口を呼ばない。

#### Scenario: ログインを始める

- **WHEN** 公開鍵を設定したデプロイで、利用者がハンドルを入れてログインを押す
- **THEN** クライアントは認可サーバーのPARのURLをAppViewへ送って署名を得て、PARの要求に `client_assertion_type` と `client_assertion` を付けて送る
- **AND** AppViewへの要求には、ハンドル・DID・トークン・DPoP鍵を含めない

#### Scenario: トークンを更新する

- **WHEN** ログイン中にアクセストークンの期限が近づき、ライブラリがトークンを更新する
- **THEN** 更新の要求に署名を付けて認可サーバーへ直接送る。更新のトークンはAppViewを通らない

#### Scenario: ログアウトする

- **WHEN** 利用者がログアウトし、ライブラリがトークンを失効させる
- **THEN** 失効の要求にも署名を付ける

#### Scenario: PDSのAPIを呼ぶ

- **WHEN** ログイン中にPDSやAppViewのAPIを呼ぶ
- **THEN** 署名の口を呼ばず、要求に署名を付けない

#### Scenario: 公開鍵を設定していない

- **WHEN** `NAGI_OAUTH_CLIENT_JWKS` を設定せずにビルドしたデプロイでログイン・更新する
- **THEN** 署名の口を呼ばず、今と同じ公開クライアントとして要求する

### Requirement: AUTH-25 切り替え直後の食い違い

認可サーバーが前のmetadataを覚えている間も、クライアントはログインと更新を続けられなければならない（MUST）。署名の有無を理由に `invalid_client` で拒まれたら、署名の有無を反対にして1回だけ送り直す。署名を外して通った認可サーバーには、しばらく署名を付けずに送り、とくに直後の認可コードの交換では付けない。公開クライアントとして作られたセッションも、認可サーバーが切り替えを読み込んだ後の更新でconfidential clientのセッションへ移り、ログインし直しを求めない（2026-12-24 オーナー決定）。

#### Scenario: 認可サーバーがまだ公開クライアントとして覚えている

- **WHEN** 切り替えの直後に、Nagiのサーバーの認可サーバーが署名付きのトークンの更新を `invalid_client`（資格を送った公開クライアント）で拒む
- **THEN** 同じ更新のトークンで署名を外して1回だけ送り直し、更新に成功する。保存したセッションは消えない

#### Scenario: PARのあとの認可コードの交換

- **WHEN** PARが署名を外した送り直しで通った直後に、認可コードを交換する
- **THEN** 交換の要求には署名を付けない

#### Scenario: 認可サーバーが切り替えを読み込む

- **WHEN** 公開クライアントとして作ったセッションを、認可サーバーがconfidential clientのmetadataを読み込んだあとに更新する
- **THEN** 署名付きの更新が通り、ログインし直しを求めない

### Requirement: AUTH-26 署名を得られないとき

署名を得られないとき（通信の失敗、AppViewの429・5xxなど）は、要求を認可サーバーへ送らずに失敗としなければならない（MUST）。トークンの更新ではAUTH-23の一時的な失敗として保存したセッションを残す。ログインの開始ではAUTH-20の失敗表示で、接続できなかったサーバーとしてNagiのサーバーを名指しする（UI-26）。

#### Scenario: 更新のときにNagiのサーバーに接続できない

- **WHEN** トークンの更新のときに、署名の口へ接続できない
- **THEN** 更新の要求を認可サーバーへ送らず、保存したセッションを残して、AUTH-23の間隔で試し直す

#### Scenario: ログインの開始でNagiのサーバーに接続できない

- **WHEN** ログインを押したときに、署名の口が503を返す
- **THEN** ログインボタンの直下に、Nagiのサーバーに接続できなかったことを示す文言と、ステータスページへのリンクを出す

## MODIFIED Requirements

### Requirement: AUTH-01 正規originと遅延初期化

クライアントは本番では https://nagi.suibari.com をOAuthの基準にしなければならない（MUST）。本番の基準はコード内の定数とし、環境変数で変えない。Vercel Previewでは、環境変数 NAGI_CLIENT_ORIGIN があればそのoriginを、無ければ VERCEL_BRANCH_URL の固定ブランチoriginを基準にする（2026-12-22 オーナー決定）。NAGI_CLIENT_ORIGIN は `develop` ブランチのPreviewにだけ設定し、ブランチ名では判定しない。client_idは /client-metadata.json、callbackは /oauth/callback とし、ビルドに埋め込むOAuth設定とmetadataは同じoriginから組み立てる。Previewのoriginが無い・不正なら構成エラーとする。IndexedDBを開くOAuthクライアントはブラウザ内だけで生成し、共有する。

#### Scenario: Previewの固有URLから開く

- **WHEN** loopback以外の非正規originで認証を開始する
- **THEN** pathname・query・hashを保って正規originへ移動する

#### Scenario: 静的生成

- **WHEN** ブラウザのlocationが無い
- **THEN** OAuthクライアントを生成しない

#### Scenario: developのPreviewをnagi-devで開く

- **WHEN** NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com を設定したPreviewを、固定ブランチURLやコミット固有URLで開く
- **THEN** pathname・query・hashを保って https://nagi-dev.suibari.com へ移動する
- **AND** /client-metadata.json は client_id `https://nagi-dev.suibari.com/client-metadata.json`、client_uri `https://nagi-dev.suibari.com`、redirect_uris `["https://nagi-dev.suibari.com/oauth/callback"]`、client_name `Nagi Preview`、本番と同じscopeを返す

#### Scenario: develop以外のPreview

- **WHEN** NAGI_CLIENT_ORIGIN を設定していないPreviewをビルドする
- **THEN** 従来どおり VERCEL_BRANCH_URL の固定ブランチoriginを基準にする

#### Scenario: 本番に環境変数が残っている

- **WHEN** 本番のビルドに NAGI_CLIENT_ORIGIN が設定されている
- **THEN** 値を読まず、https://nagi.suibari.com のmetadataとcallbackを使う

#### Scenario: Previewに本番originを設定した

- **WHEN** Previewのビルドで NAGI_CLIENT_ORIGIN が https://nagi.suibari.com か、httpやパス・クエリ・ポート付きなどhttpsのoriginでない値になっている
- **THEN** 構成エラーとしてビルドを止める

#### Scenario: Previewの値を消した

- **WHEN** Previewのビルドで NAGI_CLIENT_ORIGIN が空白だけになっている
- **THEN** 未設定とみなし、固定ブランチoriginを基準にする

#### Scenario: 公開鍵を設定したデプロイのmetadata

- **WHEN** `NAGI_OAUTH_CLIENT_JWKS` にES256の公開鍵を1つ入れてビルドする
- **THEN** /client-metadata.json は `token_endpoint_auth_method: private_key_jwt`、`token_endpoint_auth_signing_alg: ES256`、その公開鍵だけを持つ `jwks` を返し、ほかの項目は公開クライアントのときと同じにする

#### Scenario: 公開鍵の形が違う

- **WHEN** `NAGI_OAUTH_CLIENT_JWKS` がES256（P-256）の公開鍵でない、または `kid` の無い鍵を含む
- **THEN** 構成エラーとしてビルドを止める

#### Scenario: 本番で切り替える・切り戻す

- **WHEN** 本番のVercelの設定で `NAGI_OAUTH_CLIENT_JWKS` を足す、または消して再デプロイする
- **THEN** コードを変えずに、metadataとブラウザの署名が同じビルドでconfidential clientと公開クライアントの間を切り替わる

#### Scenario: 秘密鍵を貼った

- **WHEN** `NAGI_OAUTH_CLIENT_JWKS` の鍵に秘密鍵の成分 `d` が入っている
- **THEN** 構成エラーとしてビルドを止め、秘密鍵をmetadataに載せない
