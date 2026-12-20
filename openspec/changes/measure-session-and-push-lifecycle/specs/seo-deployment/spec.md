# Spec Delta

## ADDED Requirements

### Requirement: SEO-14 OAuth診断の認可からの経過日数

クライアントは、OAuthのフル認可が完了した時刻をアカウントごとに端末へ記録し、OAuth診断イベント（`oauth_sign_out`・`oauth_session_refresh_rejected`・`oauth_session_lost_other`・`oauth_restore_failed`・`oauth_restore_recovered`）に、対象アカウントの認可からの経過日数を `daysSinceAuthorized` として付けなければならない（MUST）。値は0.1日単位で切り捨て、365日を上限とする。記録が無い場合は `null` とする。フル認可はcallbackでセッションを得たときとし、保存済みセッションの復元やトークンの更新では記録を改めない。

#### Scenario: 認可を経てセッションを得る

- **WHEN** 利用者が認可画面で許可し、callbackでセッションを得る（ログイン、アカウント作成、権限の追加の同意を含む）
- **THEN** そのアカウントの認可完了時刻を現在時刻で記録し直す

#### Scenario: 復元とトークン更新

- **WHEN** 保存済みセッションを復元する、またはトークンを更新する
- **THEN** 認可完了時刻を変えない

#### Scenario: 認可から13日後に更新が拒否される

- **WHEN** 認可から13.5日後に、更新要求への `invalid_grant` 応答で保存済みセッションが削除される
- **THEN** `oauth_session_refresh_rejected` に `daysSinceAuthorized: 13.5` を付けて送る

#### Scenario: 記録より前に認可したセッション

- **WHEN** この記録を始める前に認可したセッション、または記録を保存できなかったセッションで診断イベントを送る
- **THEN** `daysSinceAuthorized` を `null` として送る

#### Scenario: callbackでの失敗

- **WHEN** callbackの処理に失敗して `oauth_restore_failed` を送る
- **THEN** 以前のアカウントの記録を使わず、`daysSinceAuthorized` を `null` とする

#### Scenario: ログアウトと端末からの取り外し

- **WHEN** 利用者がログアウトする、アカウントデータの削除でサインアウトする、またはアカウントを端末の一覧から外す
- **THEN** 終了の計測を送った後に、そのアカウントの認可完了時刻を端末から消す

#### Scenario: 経過日数の送信項目

- **WHEN** 認可からの経過日数を付けて診断イベントを送る
- **THEN** 経過日数の数値だけを送り、認可の時刻、DID、ハンドルは送らない

### Requirement: SEO-15 Push購読の状態遷移の計測

クライアントは、この端末のPush購読の状態遷移を、SEO-08のOAuth診断と同じ送信条件でVercelとUmamiに記録しなければならない（MUST）。イベントの種類は購読 `push_subscribed`、解除 `push_unsubscribed`、消失の検出 `push_subscription_lost`、サーバー側の無効化の検出 `push_server_invalidated` とする。各イベントには通知の許可状態 `permission`（`granted`・`denied`・`default`）と表示モード `display` を付ける。Umamiのページ欄は固定パス `/push` とする。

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

#### Scenario: Pushの計測項目

- **WHEN** Push購読の状態遷移のイベントを送る
- **THEN** DID、ハンドル、Pushのendpointと鍵、installationの識別子とcapability、エラー原文は送らない
