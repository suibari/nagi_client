# Proposal

## Why

「いつの間にか通知がOFFになっている」問題の調査（2026-12-19）で、Push購読が無効になった理由を後から追えないことが分かった（issue #461）。AppViewの購読行には無効化の理由の列があるが、クライアントから解除した行は、経路にかかわらず `explicit_unsubscribe` になる。起動時にブラウザの購読が見つからずに解除した場合も、本人が設定でオフにした場合と区別できない。

「Push意思と自動修復」（issue #462）は、本人がオフにした端末を勝手に戻さず、ブラウザ・OSの都合で消えた購読だけを戻す必要がある。その判断に使える理由が端末にも無い。

## What Changes

- クライアントは、AppViewのPush登録を解除するとき、経路を表す理由コードを送る（NOTIFY-14）。設定でオフ（`explicit_unsubscribe`）、ログアウト（`sign_out`）、データ削除（`data_deletion`）、一覧から外す（`account_removed`）、起動・復帰時の購読消失（`subscription_lost`）、通知の許可の取り消し（`permission_revoked`）を分ける。
- 端末全体の購読が無効になった3つの理由は、端末にも理由と時刻だけを残し、AppViewへの登録が成功したら消す。アカウントを識別する情報は残さない。
- 起動・復帰時に購読が無くても、この端末に登録が1件も無ければ解除も記録もしない（今までも送る相手が無かった）。
- installationの解除で、端末の内部で使うDIDを本文に含めて送っていたのをやめ、識別子・capability・理由だけを送る。

## Capabilities

### New Capabilities

### Modified Capabilities

- `notifications-unread`：Push登録を解除する理由の記録（NOTIFY-14）を加える。

## Impact

- Nagiクライアント：`deletePushInstallation`・`deletePushSubscription` に理由を加える（`appview.ts`）。解除の各経路で理由を渡し、端末の記録を読み書きする（`push.svelte.ts`・`push-disable-reason.ts`・`session.svelte.ts`）。
- AppView・lexicon（bot-tan-core）：両APIで理由を受け取り、既存の `invalidation_reason` 列へ保存する。対応は [bot-tan-core#340](https://github.com/suibari/bot-tan-core/issues/340)。DB移行は不要。
- 反映順：どちらが先でも壊れない。クライアントだけ先ならAppViewは未知の `reason` を無視して今までどおり `explicit_unsubscribe` を保存し、AppViewだけ先なら理由を送らない旧クライアントの解除を `explicit_unsubscribe` とする。
- 画面の表示は変わらない。
