# Design

## Context

AppViewの `nagi.push_subscriptions` は、行を消さずに `invalidated_at` と `invalidation_reason` を付けて無効にする。プッシュサービスの404/410ではAppViewが理由を入れるが、クライアントからの解除（`deletePushInstallation`・`deletePushSubscription`）はどれも `explicit_unsubscribe` になる。クライアントがAppViewの登録を解除するのは次の4か所で、ここ以外に無効化の経路は無い。

- 設定画面でPushをオフにする（`disablePush`）。この端末の全アカウント。
- ログアウト（`signOut`）。データ削除の後のログアウトも同じ経路。
- 使用中でないアカウントを一覧から外す（`forgetAccount`）。
- 起動・復帰時の読み直し（`refreshPushState`）で、ブラウザの購読が無い。登録したアカウントの全部。

## Goals / Non-Goals

- 目標：AppViewの記録から、無効化がどの経路で起きたかを判別できる。「Push意思と自動修復」（#462）が端末で修復するかを判断できる。
- 対象外：自動修復そのもの（#462）、VAPID鍵の不一致の検出（#464）、個人を特定できる情報の記録。

## Decisions

### 理由は経路ごとの固定の値にする

AppViewが既に使う `explicit_unsubscribe` を設定でのオフに残し、今までの行と意味を揃える。ブラウザの購読が無い場合は、通知の許可で `subscription_lost` と `permission_revoked` に分ける。許可が無いときは、#462 が許可のダイアログを勝手に出さずに設定画面で案内する必要があるため。ログアウトは `SignOutReason` の `data-deletion` を `data_deletion` に分け、それ以外を `sign_out` とする。

VAPID鍵の不一致は、今はクライアントもAppViewも無効化の経路にしていない（AppViewはプッシュサービスの403を失敗として記録するだけ）。経路が無い値は加えず、#464 で張り替えを作るときに加える。

### 端末の記録は端末全体の理由だけにし、アカウントを持たない

#462 が起動時に知りたいのは「この端末の購読は本人がオフにしたのか、消えたのか」で、端末全体の性質である。そこで `localStorage` の `nagi.push.disable-reason` に、理由と時刻だけを1件置く。ログアウトや一覧から外したアカウントのDIDを端末に残すと、AUTH-11の「この端末から外す」と合わなくなるので、アカウント単位の解除は端末に残さない。AppView側の行には理由が残る。

記録はAppViewへの登録が成功したら消す。登録できている間は、古い理由で修復の判断をしないため。

### 登録が無い端末では解除も記録もしない

起動時にブラウザの購読が無いのは、一度もPushを使っていない端末でも同じである。登録が無ければ無効になったものが無いので、記録すると #462 が「消えた」と誤って判断する。

### AppViewの対応は別に進め、どちらが先でも壊れないようにする

AppViewは本文の未知の項目を無視するので、クライアントだけ先に出しても今までどおり `explicit_unsubscribe` が入る。AppViewの変更は [bot-tan-core#340](https://github.com/suibari/bot-tan-core/issues/340) で扱う。

あわせて `deletePushInstallation` の本文を明示した項目だけにし、端末の内部で使う `recipientDid` を送らないようにした。AppViewは読んでいなかった。

## Risks / Trade-offs

- AppViewの反映まで、AppViewの記録では経路を判別できない。
- 起動時の判定は `Notification.permission` を使うので、許可を取り消してから戻した後に初めて開いた場合は `subscription_lost` になる。どちらも #462 の修復対象であることは変わらない。
- `localStorage` が使えない環境では端末の記録は残らない。AppViewの記録は残る。
