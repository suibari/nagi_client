# Spec Delta

## MODIFIED Requirements

### Requirement: SEO-08 アクセス解析の送信範囲

本番環境では、Cookieを使わないアクセス解析としてUmami Cloudへページの閲覧を送らなければならない（MUST）。Vercelで配信するビルドでは、Vercel Web Analyticsへも送る。Vercel以外（Cloudflare Workers）で配信するビルドはVercel Web Analyticsを読み込まない（2026-12-24、#532。読み込み先の `/_vercel/insights` がVercelにしか無いため）。UmamiはサイトIDが設定された本番ビルド（AUTH-01の本番の判定）を本番ホストで開いたときだけ読み込む。Umamiへは、URLのクエリ文字列とハッシュを送ってはならない。参照元は送る。解析の訪問者を利用者のDIDやアカウントと結び付けてはならない。ブラウザがDo Not Trackを送っている場合はUmamiへ送らない。CSPは、Umamiのトラッカーの配信元だけを外部のscriptとして許可する。送信先と送信内容を変えるときは、プライバシーポリシーの記述を同時に改める。

Umamiで参加CTAと新規作成ボタンのクリック、登録先の選択、認証受付から登録完了までの各段階を集計する（MUST）。ログイン画面で経路を選んだ後のイベントには `auth_path` を付ける。許可値はハンドル経由の `existing_account` とアカウント作成経由の `create_account` とする。

#### Scenario: 検索結果ページの閲覧

- **WHEN** 本番で `/search?q=...` を開く
- **THEN** Umamiへは `/search` のパスと参照元だけを送り、検索語は送らない

#### Scenario: Googleからニュースへ来て別のページへ移る

- **WHEN** Google検索の結果からニュース記事を開き、続けて別のページへ移動する
- **THEN** Umamiで、同じ訪問の中の入口ページ・移動先・滞在時間を確認できる

#### Scenario: サイトIDが無い・開発環境・プレビュー

- **WHEN** サイトIDが未設定、開発サーバ、または本番以外のホスト名で開く
- **THEN** Umamiへは何も送らない

#### Scenario: Do Not Trackが有効なブラウザ

- **WHEN** Do Not Trackを送るブラウザで本番を開く
- **THEN** Umamiへは何も送らない

#### Scenario: ログイン中の閲覧

- **WHEN** ログインした利用者がページを移動する
- **THEN** UmamiへDIDやハンドルを訪問者の識別子として送らない

#### Scenario: OAuth診断

- **WHEN** OAuthの復旧結果を診断イベントとして記録する
- **THEN** 同じ項目をVercelとUmamiの両方へ送り、Umamiが読み込まれていなければ失敗せずに省く

#### Scenario: ゲスト向け参加CTA

- **WHEN** 未ログインの閲覧者が参加CTAを押す
- **THEN** Umamiに `signup_cta_click` を送る

#### Scenario: アカウント作成ボタンのクリック

- **WHEN** 未ログインが確定した利用者が「アカウント作成」を押して登録先の選択欄を開く
- **THEN** `signup_create_account_click` を `auth_path=create_account` 付きで1回送る。認証操作受付とOAuth開始はこの時点では送らず、「戻る」自体も計上しない

#### Scenario: 登録先の選択

- **WHEN** 未ログインが確定した利用者の登録先の選択を受け付ける
- **THEN** `signup_hosting_provider_select` を `auth_path=create_account` と許可値の `hosting_provider` 付きで1回送る。許可値は `nagi` と `bluesky` とする。認可URL取得の成否にかかわらず選択を計上する

#### Scenario: 認証操作の受付

- **WHEN** 未ログインが確定した利用者のハンドル入力によるログイン操作（ボタンまたはEnter）、または登録先を選んで認可へ進む操作を受け付ける
- **THEN** 認可URLの取得を始める前に `signup_auth_submit` を経路付きで1回送る。空欄や処理中の重複操作など、受け付けない操作は計上しない

#### Scenario: 登録OAuth開始

- **WHEN** 受け付けた認証操作で認可URLを取得できる
- **THEN** OAuthへ移動する直前に `signup_oauth_start` を同じ経路付きで送る。認可URLの取得に失敗した場合、OAuth開始は計上しない

#### Scenario: OAuth成功

- **WHEN** 計測対象の認証操作に対応するOAuthコールバックが成功し、Nagiのセッションを得る
- **THEN** `signup_oauth_success` を同じ経路付きで1回送る。既存のNagiプロフィールの有無や、初回保存の成否にかかわらず計上する

#### Scenario: 登録完了

- **WHEN** 計測対象のOAuthコールバックで得たセッションが、PDS上のNagiプロフィールの初回保存に成功する
- **THEN** `signup_complete` を同じ経路付きで1回送る。旧版の登録用OAuth状態で戻った場合は `create_account` として初回保存の完了だけを計上する

#### Scenario: 完了を計上しないプロフィール処理

- **WHEN** 既存プロフィールを確認する、または初回保存に失敗する（他のタブによる先行保存を含む）
- **THEN** `signup_complete` を送らない

#### Scenario: 対象外の認証と失敗

- **WHEN** ログイン済みの状態での操作、設定画面などからの再認可、セッション復元、コールバックの再訪、またはOAuthの拒否や失敗が起こる
- **THEN** その操作を `signup_oauth_success` や `signup_complete` に計上しない。設定画面などからの再認可を経路別の認証操作受付やOAuth開始にも計上しない

#### Scenario: 計測情報が欠けているか無効なコールバック

- **WHEN** アプリ用OAuth状態に認証経路の計測情報がないか、許可された値に一致しない
- **THEN** 登録イベントを送らず、OAuthとプロフィール処理は通常どおり行う。有効な旧版の登録用OAuth状態には登録完了の互換条件を適用する

#### Scenario: トラッカーが使えない認証操作

- **WHEN** トラッカーが読み込まれていない、またはイベント送信に失敗する
- **THEN** OAuthとプロフィール処理を継続する

#### Scenario: 登録イベントの送信項目

- **WHEN** Umamiに登録イベントを送る
- **THEN** イベント名、固定ページ種別、外部参照元のHTTP(S)オリジン、既存の端末等の統計項目を送る。DID、ハンドル、トークン、ページタイトル、URLのクエリとハッシュ、動的パスの値は送らない

#### Scenario: Cloudflare Workersで配信する本番

- **WHEN** Workers Buildsで作った本番ビルドを本番ホストで開く
- **THEN** Umamiへページの閲覧を送り、Vercel Web Analyticsのスクリプトは読み込まない

## ADDED Requirements

### Requirement: SEO-20 Cloudflare Workersでの配信

Cloudflare Workers（Freeプラン）で配信するときも、Vercelで配信していたときと同じURL・状態・ヘッダーで応答しなければならない（MUST、2026-12-24 オーナー決定、#532）。移行の間は `vercel.json` の rewrites・redirects・headers を唯一の表とし、静的アセットには `_headers`・`_redirects` に写し、アセットに無い要求はWorkerが同じ表で扱う。Workerの応答にも同じheadersの規則を付ける。生成済みのファイルは常にrewriteより優先する。ビルドに無い `/_app/immutable/` のファイルは、保存させない404にする。生成済みのブログ記事は、パスに `:` を含んだまま開ける。

Workerは描画を行わず、共有画像はSEO-19の描画サービスへ中継する。Workerから描画サービスとAppViewのblobへの取得は、画像だけをエッジに保存し、失敗と既定画像への307は保存しない。Workers Paid・Workers Cacheは使わない（2026-12-24 オーナー決定）。本番の切り替えはWorkerのroute（失敗時はVercelへ流す設定）で行い、DNSは変えない。

#### Scenario: アプリ専用ルート

- **WHEN** Workersで配信している本番で /feed を開く
- **THEN** 200.html を返し、Vercelのときと同じ X-Robots-Tag とセキュリティのヘッダーが付く

#### Scenario: 生成済みのブログ記事

- **WHEN** /blog/did:plc:…/<rkey> の生成済み記事を開く
- **THEN** 転送なしで生成済みのHTMLを返す。生成されていない記事は /api/spa と同じOGP付きのshellを返す

#### Scenario: デプロイの切り替わり中に古いチャンクを読む

- **WHEN** ビルドに無い /_app/immutable/ のファイルを要求する
- **THEN** Cache-Control・CDN-Cache-Control・Cloudflare-CDN-Cache-Control が no-store の404を返す

#### Scenario: Freeの上限を超えた

- **WHEN** その日のWorkerの起動回数がFreeプランの上限を超える
- **THEN** routeの設定により、要求はWorkerを通らずにVercelの配信へ流れる（Vercelを残している間）
