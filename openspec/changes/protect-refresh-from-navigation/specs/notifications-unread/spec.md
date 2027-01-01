# Spec Delta

## MODIFIED Requirements

### Requirement: NOTIFY-05 installation capabilityと遷移

SWの購読更新はDIDを変更できない端末固有capabilityを使い、失敗時はブラウザの認証済み修復へ引き継がなければならない（MUST）。capabilityはアカウント（DID）ごとに持ち、購読鍵が変わったときはこの端末の全アカウントの購読を更新する。クリック時は既存windowへfocusし、読み込み直さずに画面の中で遷移する（AUTH-27）。画面の中の遷移を受け付けられないときだけ、進行中の更新の完了を上限つきで待ってから読み込み直す。既存windowが無ければ新規に開く。通知の宛先が今のアカウントと違えば、宛先のアカウントへ切り替えてから遷移する（NOTIFY-10）。通知種別とsubjectに応じて記事・日記・年表・カード等の正しい画面へ送る。

#### Scenario: 購読鍵の更新

- **WHEN** SWだけでpushsubscriptionchangeを受ける
- **THEN** この端末の各アカウントについて、同じ受取人の購読だけを更新する

#### Scenario: 無関係の付随post

- **WHEN** 通知subjectと別postが付く
- **THEN** そのpostの記事属性でsubjectの遷移先を変えない

#### Scenario: 開いている画面で通知を開く

- **WHEN** アプリの画面が開いているときに通知を開く
- **THEN** 画面は読み込み直されず、通知の対象へ画面の中で遷移する
