# Spec Delta

## ADDED Requirements

### Requirement: NOTIFY-14 Push登録を解除する理由の記録

クライアントは、AppViewのPush登録を解除するとき、解除した経路を表す固定の理由コードを送らなければならない（MUST）。値は経路ごとに下のシナリオで定める。AppViewは解除した購読の行に理由を保存し、理由が無い・未知の値のときは `explicit_unsubscribe` とする。プッシュサービスが購読を失効させたときは、AppViewが `push_service_404`・`push_service_410` を保存する。理由コードにDID・endpoint・鍵を含めてはならない（MUST NOT）。

端末全体の購読が無効になった理由（`explicit_unsubscribe`・`subscription_lost`・`permission_revoked`）は、理由と時刻だけを端末に保存し、AppViewへの登録が成功したら消さなければならない（MUST）。アカウント単位の解除は端末の記録を変えない。

#### Scenario: 設定でオフにする

- **WHEN** アカウントA・BのPushを登録した端末で、利用者が設定画面のPushをオフにする
- **THEN** A・B両方の解除に `explicit_unsubscribe` を送り、端末に `explicit_unsubscribe` を残す

#### Scenario: ブラウザが購読を消した

- **WHEN** 通知の許可が残っている端末で、起動時にAppViewへ登録したのにブラウザの購読が無い
- **THEN** 登録した各アカウントの解除に `subscription_lost` を送り、端末に `subscription_lost` を残す

#### Scenario: 通知の許可を取り消した

- **WHEN** 通知の許可が取り消された端末で、起動時にブラウザの購読が無い
- **THEN** 解除に `permission_revoked` を送り、端末に `permission_revoked` を残す

#### Scenario: 登録の無い端末

- **WHEN** この端末に登録したアカウントが無く、ブラウザの購読も無い
- **THEN** 解除も記録もしない

#### Scenario: ログアウト・データ削除・一覧から外す

- **WHEN** アカウントをログアウトする、データ削除でログアウトする、または一覧から外す
- **THEN** そのアカウントの解除にそれぞれ `sign_out`・`data_deletion`・`account_removed` を送り、端末の記録は変えない

#### Scenario: 登録し直す

- **WHEN** 端末に理由が残っている状態で、AppViewへの登録が成功する
- **THEN** 端末の記録を消す

#### Scenario: 理由を送らない旧クライアント

- **WHEN** 理由を送らないクライアントが登録を解除する
- **THEN** AppViewは `explicit_unsubscribe` を保存する
