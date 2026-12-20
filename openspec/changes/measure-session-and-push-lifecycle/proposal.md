# Proposal

## Why

毎日使っていても突然ログアウトされる、いつの間にか通知がOFFになっている、という報告がある（2026-12-19の調査）。ログアウトの主因は、public clientのOAuthセッション全体に約14日の上限があり、トークンを更新しても延びないことだと推定している。ただし正確な日数は確かめていない。過去の調査では、復元が成功してからの経過時間しか計測しておらず、認可からの経過が分からないため、上限による期待どおりの満了か異常かを区別できなかった。通知OFFについても、Push購読が消えた時点や経路が記録されていない。 [Issue #459](https://github.com/suibari/nagi_client/issues/459)

## What Changes

- OAuthのフル認可（認可画面を経てcallbackでセッションを得たこと）が完了した時刻を、アカウントごとに端末へ記録する。
- 既存のOAuth診断イベント（`oauth_sign_out`・`oauth_session_refresh_rejected`・`oauth_session_lost_other`・`oauth_restore_failed`・`oauth_restore_recovered`）に、認可からの経過日数 `daysSinceAuthorized` を加える。
- Push購読の状態遷移（購読・解除・消失の検出・サーバー側の無効化の検出）を、OAuth診断と同じ送信条件でイベントとして記録する。
- DID、ハンドル、Pushのendpoint・鍵、installationの識別子は送らない。
- 日英のプライバシーポリシーに追加の計測項目と端末に保存する日時を追記し、共通の更新日を改める。

ログアウトの防止、通知の自動修復、無効化の理由コード（#461）、AppView側の変更は含めない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `seo-deployment` — SEO-08のOAuth診断の送信条件に基づき、SEO-14で認可からの経過日数を、SEO-15でPush購読の状態遷移の計測を定める。

## Impact

OAuthの診断・callback処理・ログアウトとアカウントの取り外し、Push購読の操作、解析イベント、日英のプライバシーポリシーと法的文書の更新日が対象。画面の操作と表示はプライバシーポリシーの文面を除いて変わらない。Push購読の操作はNOTIFY-03・NOTIFY-05・NOTIFY-10、ログアウトはAUTH-05・AUTH-11、法的文書の更新日はMOD-05に従う。
