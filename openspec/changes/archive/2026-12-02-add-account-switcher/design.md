# Design

## Context

OAuthセッションは `@atproto/oauth-client-browser` がIndexedDBにDIDごとに保存する。Nagiは `nagi.did`（localStorage）を今のアカウントの目印として持ち、起動時に `restore(did)` で復元する（AUTH-02）。この目印を差し替えれば、保存済みの別のセッションへ切り替えられる。

Pushは、端末のブラウザ購読（endpoint）1つを、AppViewの `nagi.push_subscriptions` に1行として登録している。主キーは `endpoint` で、`upsertSubscription` は別DIDが同じendpointやinstallationを持つと `endpoint_conflict`／`installation_conflict` を返すか、`recipient_did` を上書きする。クライアントはinstallation capabilityを、IndexedDB `nagi-push-installation` に `current` の1件だけ保存している。

一般的なサービスの調査（2026-12-02）：Bluesky公式アプリ（social-app）は、アカウントが今のアカウントになったときにpush tokenを登録し、切り替えでは解除しない。解除はアカウントのログアウトと削除のときだけ（`state/session/reducer.ts`）。通知の `recipientDid` が今のアカウントと違えば、そのアカウントへ切り替えてから開く（`useNotificationHandler.ts`）。Misskeyは同じendpointをユーザーごとに別の行で登録し（`sw/register`）、SWが通知の `userId` で `loginId` 付きのURLを開いて切り替える。Instagramも、通知をオンにした全アカウントの通知が届く。

## Decisions

### 切り替えは目印の差し替えと全体の読み込み直し

切り替えでは `restore(did)` で対象のセッションを確かめてから `nagi.did` を差し替え、`location.assign('/')` でホームを読み込み直す。Nagiのstore（自分のプロフィール、通知件数、設定同期、ブックマーク、非公開データの状態など）は1つのセッションを前提に組まれており、`session` storeの差し替えだけで済ませると、前のアカウントの値が残る箇所を漏れなく直す必要がある。全体を読み込み直せば、起動時の復元と同じ経路を通るので確実である。

下書きはDIDごとにIndexedDBへ保存されているので、切り替えで混ざらない。

`restore` が失効などで失敗したら、そのDIDを識別子にして `signIn` する。DIDから認可サーバーを解決できるので、ハンドルの入力は要らない。通信だけの失敗（`isTransientOAuthFailure`）では認可へ進まず、今のアカウントのまま理由を示す。

ライブラリの `restore(did)` は成功すると「最後に使ったアカウント」の記録（`@@atproto/oauth-client-browser(sub)`）も書き換え、次の起動の `init()` はそれを復元する。Nagiの目印 `nagi.did` も合わせて書き換える。

### 登録済みアカウントの一覧はlocalStorageに持つ

OAuthライブラリのセッションストアは列挙APIを公開していない。表示用に、DID・ハンドル・表示名・アバターのURLをlocalStorageへ保存する。ログイン・切り替えの成功時に追加し、自分のプロフィールを取得したときに表示名などを更新する。外すのは利用者がログアウトしたときだけにする。ライブラリはrefreshの失敗などでもセッションを削除する（`onOAuthSessionDeleted`）が、そこで外すと失効したアカウントが一覧から消え、AUTH-12の「選ぶと認可し直す」ができなくなる。一覧は表示と切り替え先の候補にだけ使い、実際に切り替えられるかは `restore` で決める。

### 追加はログイン画面を再利用する

ログイン画面はログイン中でもハンドルを入力できるので、「アカウントを追加」は戻り先をホームにしてログイン画面へ移るだけでよい。OAuthの戻りでは、ライブラリが新しいアカウントを「最後に使ったアカウント」として記録し、`initOAuth` がそのセッションを今のアカウントにする。

端末のオプトイン（クロスポストなど）はlocalStorageの端末単位のフラグで、アカウント間で共有される。有効になるのはフラグと実際の付与scopeの両方がそろったときなので（AUTH-04）、付与の無いアカウントで機能が有効になることはない。アカウントごとのフラグにする変更は今回しない。

### Pushは端末とアカウントの組で登録する

AppViewの主キーを `(endpoint, recipient_did)` に変える。installationはDIDごとに作り、`installation_id` の一意性は保つ。`upsertSubscription` は、同じendpointの別DIDの行を衝突として扱わず、その行に触れない。`refreshSubscription` はinstallationの行だけを更新する。`deletePushInstallation` は自分のinstallationの行だけ、旧来の `deletePushSubscription`（endpoint指定）は認証したDIDの行だけを消す。配信先が404/410を返したときは、endpointの全行を消してよい（ブラウザの購読そのものが無効なため）。

クライアントは、installationをDIDをキーにして保存する。起動時に旧形式の `current` があれば、その `recipientDid` のキーへ移す。

- 起動・切り替え：ブラウザの購読があり通知が許可されていれば、今のDIDについて登録する（今の `refreshPushState` と同じ）。
- ログアウト：今のDIDのinstallationだけをAppViewとIndexedDBから消す。ほかのinstallationが残っていればブラウザの購読は外さない。
- 設定でオフ：全installationについて削除を試み、ブラウザの購読を外す。ほかのアカウントのinstallationはcapabilityで消せるので、セッションの復元は要らない。
- SWの `pushsubscriptionchange`：保存されている全installationについて `refreshPushSubscription` を呼ぶ。

`deletePushInstallation` はOAuthなしにcapabilityだけで認可される（AppViewで確認済み）ので、ほかのアカウントのinstallationもセッションを復元せずに消せる。installationを持たない旧クライアントの行は、認証済みの `deletePushSubscription` で今のアカウントの分だけ消す。

### 宛先の表示と開いたときの切り替えはSWが決める

配信内容（`PushPayload`、AppViewの `pushPayload.ts` と対）に、optionalな `recipientDid` と `recipientHandle` を加える。2つ以上のアカウントを登録しているかを知っているのは端末なので、SWがIndexedDBのinstallationの件数を見て、2件以上なら本文の前に宛先のハンドルを付ける。旧サーバーの配信には `recipientDid` が無いので、今までどおり表示する。

通知の `data` に `recipientDid` を入れる。SWはクリック時、宛先が分かる通知なら `/switch-account?did=<did>&next=<url>` を開く（開いているwindowがあればそこで移動する）。このページが、宛先が今のアカウントなら `next` へ移り、違えば切り替え、登録済みでなければログイン画面を開く。SWからOAuthセッションは扱えないので、切り替えはアプリが行う。メッセージで渡す方式より、windowの有無で経路が分かれない。

宛先の表示と開き先の判断は `notifications/push-display.ts` に置き、単体テストする。

### 他のタブ

あるタブで切り替えても、ほかのタブは前のアカウントのまま動き続ける。前のアカウントのセッションは有効なままなので、操作は前のアカウントとして正しく行われる。次に読み込み直したときに切り替え後のアカウントになる。タブ間で揃える処理は今回入れない。

## Risks

- AppViewの主キーの変更は既存の行を移す必要がある。今は1 endpoint 1行なので、そのまま新しい主キーで一意になる。
- クライアントをAppViewより先に出すと、2つ目のアカウントの登録が衝突して失敗するか、前のアカウントの購読を上書きする。AppViewを先に出す。
- 切り替えのたびにホームを読み込み直すので、SPA内の遷移より遅い。切り替えの頻度は低いので許容する。
