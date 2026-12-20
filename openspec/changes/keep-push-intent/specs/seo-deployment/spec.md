# Spec Delta

## MODIFIED Requirements

### Requirement: SEO-15 Push購読の状態遷移の計測

クライアントは、この端末のPush購読の状態遷移を、SEO-08のOAuth診断と同じ送信条件でVercelとUmamiに記録しなければならない（MUST）。イベントの種類は購読 `push_subscribed`、解除 `push_unsubscribed`、消失の検出 `push_subscription_lost`、サーバー側の無効化の検出 `push_server_invalidated`、自動の購読し直し `push_subscription_repaired` とする。各イベントには通知の許可状態 `permission`（`granted`・`denied`・`default`）と表示モード `display` を付ける。Umamiのページ欄は固定パス `/push` とする。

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
