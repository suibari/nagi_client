# Spec Delta

## ADDED Requirements

### Requirement: SEO-18 ハッシュの無い静的ファイルのキャッシュ

配信は、ファイル名に内容のハッシュを持たない次のファイルに、種類ごとに決めた期間のキャッシュを許さなければならない（MUST、2026-12-24 オーナー決定、#528）：`static/` の画像・フォント・音声、起動時に読む `theme-init.js` と `auth-init.js`、`robots.txt` とWebアプリのマニフェスト、OAuthのクライアントメタデータ（`/client-metadata.json`）とAndroidのアプリリンクの宣言（`/.well-known/assetlinks.json`）。Service Worker（`/service-worker.js`）、公開の環境変数（`/_app/env.js`）、HTMLには付けてはならない（MUST NOT）。対象のパスにファイルが無いときは、どのキャッシュにも保存させない404を返す。

同名のまま内容を差し替えると、期間が過ぎるまで古い版が届くことがある。画像・フォント・音声を差し替えるときは、ファイル名を変える。

#### Scenario: 画像を繰り返し読み込む

- **WHEN** 同じアイコンや画像を、期間内に再び読み込む
- **THEN** ブラウザと前段のCDNは保存した版を使い、配信元へ再検証しない

#### Scenario: Service Workerと環境変数

- **WHEN** 新しい版をデプロイした後に、`/service-worker.js` や `/_app/env.js` を取得する
- **THEN** 長期のキャッシュは付かず、従来どおり新しい版を検知できる

#### Scenario: 対象のパスにファイルが無い

- **WHEN** 存在しない画像のパスや、デプロイの切り替わりの間にまだ無いファイルを取得する
- **THEN** `no-store` の404を返し、その404をキャッシュに残さない

## MODIFIED Requirements

### Requirement: SEO-08 アクセス解析の送信範囲

本番環境では、Cookieを使わないアクセス解析としてUmami Cloudだけへページの閲覧を送らなければならない（MUST）。UmamiはサイトIDが設定された本番ビルドを本番ホストで開いたときだけ読み込む。Umamiへは、URLのクエリ文字列とハッシュを送ってはならない。参照元は送る。解析の訪問者を利用者のDIDやアカウントと結び付けてはならない。ブラウザがDo Not Trackを送っている場合はUmamiへ送らない。CSPは、Umamiのトラッカーの配信元だけを外部のscriptとして許可する。送信先と送信内容を変えるときは、プライバシーポリシーの記述を同時に改める。

Umamiで参加CTAと新規作成ボタンのクリック、登録先の選択、認証受付から登録完了までの各段階を集計する（MUST）。ログイン画面で経路を選んだ後のイベントには `auth_path` を付ける。許可値はハンドル経由の `existing_account` とアカウント作成経由の `create_account` とする。

#### Scenario: ほかの解析サービス

- **WHEN** 本番でページを移動する、またはOAuthやPushの診断を記録する
- **THEN** Vercel Web Analyticsなど、Umami以外の解析サービスへは送らない（2026-12-24 オーナー決定、#528）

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
- **THEN** 項目をUmamiへ送り、Umamiが読み込まれていなければ失敗せずに省く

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

### Requirement: SEO-11 OAuthセッション終了の計測

クライアントは、手動ログアウト、トークン更新拒否によるセッション喪失、その他のセッション喪失を区別して、SEO-08の送信条件でUmamiに記録しなければならない（MUST）。イベントは端末に保存されていたセッションの削除が成立した時点で、削除を実行したタブから対象の種類を1回だけ送る。イベントには固定の分類と既存の診断項目を使う。

AUTH-02とAUTH-05は認証状態の復元とサインアウトの動作を、MOD-05は日英の法的文書の更新日を定める。

#### Scenario: 手動ログアウトが成立する

- **WHEN** 利用者がログアウトを選び、端末に保存されていたセッションの削除が成立する
- **THEN** `oauth_sign_out` を送る。認可サーバーでの失効処理が失敗した場合も、端末での削除が成立すれば同じイベントを送る

#### Scenario: アカウントデータ削除に伴う終了

- **WHEN** アカウントデータの削除処理からサインアウトし、セッションが削除される
- **THEN** このサインアウトに対してセッション終了の計測イベントを送らない

#### Scenario: トークン更新拒否でセッションを失う

- **WHEN** 更新要求に対する `invalid_grant` 応答が原因で保存済みセッションが削除される
- **THEN** `oauth_session_refresh_rejected` を送る。`failure` は、同じページを開いている間に同じアカウントの更新が一時的に失敗していた（AUTH-23）なら `refresh-rejected-after-transient`、それ以外は `refresh-rejected` とする

#### Scenario: その他の理由でセッションを失う

- **WHEN** 手動ログアウト、データ削除に伴うサインアウト、または更新拒否に該当しない理由で保存済みセッションが削除される
- **THEN** `oauth_session_lost_other` を送る

#### Scenario: 通知の受信または既に削除済み

- **WHEN** 別タブでの削除通知を受け取る、または競合した処理が保存済みセッションの消失を後から検出する
- **THEN** 該当タブの認証状態を同期し、セッション終了の計測イベントを追加しない

#### Scenario: セッションの削除に至らない

- **WHEN** トークン更新が通信障害から復旧する、保存済みセッションが最初から存在しない、または削除が成立しない
- **THEN** セッション終了の計測イベントを送らない

#### Scenario: 計測項目と旧イベント

- **WHEN** クライアントがセッション終了の計測イベントを送る
- **THEN** DID、ハンドル、トークン、エラー原文、新たな識別子を含めず、旧 `oauth_session_deleted` の追加送信もしない

### Requirement: SEO-13 投稿インテントの文面を解析へ送らない

投稿インテント（POST-14）の `/compose` を開いたとき、アクセス解析へクエリ文字列とハッシュを送ってはならない（MUST NOT）。

#### Scenario: 文面付きで開く

- **WHEN** 本番で `/compose?text=...` を開く
- **THEN** 解析にはページのパスだけを送り、文面は送らない

### Requirement: SEO-15 Push購読の状態遷移の計測

クライアントは、この端末のPush購読の状態遷移を、SEO-08のOAuth診断と同じ送信条件でUmamiに記録しなければならない（MUST）。イベントの種類は購読 `push_subscribed`、解除 `push_unsubscribed`、消失の検出 `push_subscription_lost`、サーバー側の無効化の検出 `push_server_invalidated`、自動の購読し直し `push_subscription_repaired` とする。各イベントには通知の許可状態 `permission`（`granted`・`denied`・`default`）と表示モード `display` を付ける。Umamiのページ欄は固定パス `/push` とする。

#### Scenario: Pushをオンにする

- **WHEN** 設定画面でPushをオンにし、AppViewへの登録まで成功する
- **THEN** `push_subscribed` を送り、ブラウザの購読を新しく作ったかどうかを `created` に付ける

#### Scenario: 設定でPushをオフにする

- **WHEN** 設定画面でPushをオフにし、ブラウザの購読が外れる
- **THEN** `push_unsubscribed` を `trigger: 'settings'` で送る

#### Scenario: ログアウトや取り外しで購読が外れる

- **WHEN** ログアウトまたはアカウントの取り外しで、この端末に登録が残らなくなり、ブラウザの購読が外れる
- **THEN** `push_unsubscribed` を `trigger: 'account_removed'` で送る。ほかのアカウントの登録が残り、購読を外さない場合は送らない

#### Scenario: ブラウザの購読が消えている

- **WHEN** 起動・復帰時の確認で、この端末にAppViewへ登録したアカウントの記録があるのに、ブラウザの購読が無い
- **THEN** 登録の解除を始める前に `push_subscription_lost` を1回送り、登録していたアカウント数（5を上限）を `installations` に付ける。登録の記録も無い場合は送らない

#### Scenario: サーバー側で購読が無効になっている

- **WHEN** 端末固有のcapabilityで購読を更新したとき、AppViewが `invalid_capability` として拒否する
- **THEN** `push_server_invalidated` を送り、従来どおり認証済みの経路で登録し直す

#### Scenario: 消えた購読を自動で購読し直す

- **WHEN** 同期で、ブラウザの購読が無い端末をPushの意思（NOTIFY-15）にもとづいて購読し直し（NOTIFY-16）、AppViewへの登録まで成功する
- **THEN** `push_subscription_repaired` を1回送る。項目は `permission` と `display` だけとし、同期の契機（起動・ログイン・アカウントの切り替え・画面の復帰）は区別しない

#### Scenario: 購読し直しに失敗する

- **WHEN** 購読し直しか、その後のAppViewへの登録が失敗する
- **THEN** `push_subscription_repaired` を送らない。失敗は計測しない

#### Scenario: Pushの計測項目

- **WHEN** Push購読の状態遷移のイベントを送る
- **THEN** DID、ハンドル、Pushのendpointと鍵、installationの識別子とcapability、エラー原文は送らない
