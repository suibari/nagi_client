# Proposal

## Why

端末のPush購読は、作ったときのVAPID公開鍵に結び付いている。VAPID鍵を入れ替えたあとも古い鍵の購読が端末に残ると、AppViewは今の鍵で送るためプッシュサービスに拒まれ、通知が届かない（issue #464）。それでも端末には購読があるので、通知設定のトグルはオンに見え、利用者は気付けない。

Service Workerの `pushsubscriptionchange` も、古い購読の鍵を引き継いで購読し直していたため、鍵の更新後に古い鍵の購読を作り直すことがあった。

## What Changes

- 起動時（セッション確立時）、通知設定の画面を開いたとき、通知をオンにしたときに、端末の購読を作ったときの公開鍵と今のVAPID公開鍵を照合する。
- 違っていれば、古い購読を外して今の鍵で購読し直し、AppViewの購読の行を新しい購読へ移す。今のアカウントは認証済みの登録で、この端末のほかのアカウントはinstallation capability（NOTIFY-05）で移す。
- 今のアカウントの意思（NOTIFY-15、issue #462）がOFFの端末と、通知の許可が無い端末では張り替えず、元の購読に触れない。意思の記録が無いアカウントは、購読があることをONの意思とみなす（NOTIFY-15の既存の扱い）。張り替える前に意思をONで残し、作り直しに失敗して購読が消えても、次の同期の自動修復（NOTIFY-16）で戻るようにする。
- 張り替えに失敗したら、通知設定の画面に「この端末の通知の受け取り設定を新しくできなかったため、通知が届きません。「もう一度試す」を押してください。」を出す。「もう一度試す」は購読を作り直す。
- ブラウザが購読の鍵を返さず照合できないときは、今までどおり張り替えない。
- Service Workerの `pushsubscriptionchange` は、今のVAPID公開鍵で購読し直す（設定が無いときだけ古い購読の鍵を使う）。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `notifications-unread` — NOTIFY-17（VAPID鍵の違う購読の張り替え）を追加。

## Impact

- クライアント：`push.svelte.ts`（照合と張り替え）、`push-key.ts`（鍵の比較）、`service-worker.ts`、通知設定の画面、i18n（日本語・英語）。
- AppView（bot-tan-core）：変更しない。既存の `registerPushSubscription`（installationごとに購読先を更新する）と `refreshPushSubscription`（capabilityで購読先を更新する）で足りる。外した古い購読の行は、配信時の404/410で止まる。
- 張り替えてよいかは、Pushの意思（NOTIFY-15）と通知の許可で決める。解除の理由（NOTIFY-14）の値は加えない。張り替えは登録を解除せず、同じ行のまま新しい購読へ移すためである。
- お知らせは同梱しない。
