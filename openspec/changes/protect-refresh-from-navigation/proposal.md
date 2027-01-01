# Proposal

## Why

PR①（#565）の分類で、`reason: replayed` の再発が3件確認できた（2026-12-31 16:58、2027-01-01 17:39・20:47。いずれも standalone PWA、`stage: token`、`oauthError: invalid_grant`、`storedSession: false`、認可から0〜0.8日、[issue #564](https://github.com/suibari/nagi_client/issues/564)）。設計D20の表のとおり、前の更新が認可サーバーに届いてトークンが消費された後、新しいトークンを保存する前にページが終わり、次回の起動で使い終えたトークンを送って再利用の検知で失効している。

ページが終わる経路のうち、クライアントが自分で起こすものは止められる。いまは通知を押すと SW が開いている画面を `client.navigate` で読み込み直し、アカウントの切り替えと姉妹アプリへの移動も全面遷移する。どれも進行中の更新を途中で終わらせうる。また、更新の試し直しと復元のやり直しは、画面が見えていない間にもタイマーで始まる。見えていない画面は終了と重なりやすい。

## What Changes

- 通知を開くとき、開いている画面には SPA 遷移を依頼し、読み込み直さない。応答が無いとき（古い画面・固まった画面）だけ、更新の完了を上限つきで待ってから従来の遷移に落とす。
- アカウントの切り替えと姉妹アプリへの移動では、進行中の更新の完了を上限つきで待ってから全面遷移する。
- 画面が見えていない間は、更新の試し直しと復元のやり直しを新しく始めない。見えるようになったら待たずに始める。

アプリの終了（利用者が閉じる、OSがプロセスを止める）と、応答そのものが届かない場合は、この変更でも防げない。再利用の検知は弱めず、トークンの保存先も増やさない。効果は `reason: replayed` の件数の変化で測る。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-27を追加し、AUTH-23に見えていない間の試し直しの扱いを加える。
- `notifications-unread` — NOTIFY-05の通知クリック時の遷移を、読み込み直さない形に変える。

## Impact

- `src/service-worker.ts`、`src/lib/notifications/push-navigation.ts`（新規）、`src/routes/+layout.svelte`、`src/routes/switch-account/+page.svelte`、`src/lib/oauth/`（`client.ts`・`refresh-inflight.ts`（新規）・`refresh-retry.ts`・`restore-retry.ts`・`session.svelte.ts`）、`src/lib/sso/links.ts`、単体テスト・E2E。
- 端末に保存するデータ、AppView、認可の範囲、計測の項目は変えない。新しい個人データは送らない。
- お知らせは同梱しない。プライバシーポリシーは変えない（新しいデータの送信が無いため）。
