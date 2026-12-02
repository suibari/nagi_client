# Tasks

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate add-account-switcher --strict` で検証する。

## 2. AppView（別リポジトリ、bsky-affirmative-bot）

- [x] 2.1 `nagi.push_subscriptions` の主キーを `(endpoint, recipient_did)` にするmigrationを作る。
- [x] 2.2 `upsertSubscription` で、同じendpointの別DIDの行を衝突として扱わないようにする。`refreshSubscription`・`deletePushInstallation`・`deletePushSubscription` をinstallation／認証したDIDの行に限る。テストを足す。
- [x] 2.3 `pushPayload.ts` に `recipientDid`・`recipientHandle` を加える。
- [x] 2.4 `deletePushInstallation` がcapabilityだけで認可されるかを確かめる（認可される）。
- [x] 2.5 Postgresを通すテスト（`pushSubscriptions.postgres.test.ts`）で、同じ端末の複数アカウントの登録・鍵の更新・解除・失効、旧クライアントの登録を確かめる。`drizzle-kit push` が主キーを付け替えることも確かめた。

## 3. クライアント：アカウントの切り替え

- [x] 3.1 登録済みアカウントの一覧（localStorage）を作り、ログイン・切り替えで追加・更新、ログアウト・セッション削除で外す。
- [x] 3.2 `switchAccount(did)` を作る（AUTH-12）：`restore` → 目印の差し替え → ホームの読み込み直し。失敗したらDIDで `signIn`。
- [x] 3.3 `signOut` を今のアカウントだけを対象にし、一覧から外して未ログインにする（AUTH-05）。
- [x] 3.4 `AccountCard` のログアウトボタンをサブメニューにする（AUTH-11。一覧・追加・ログアウト、Esc・外側クリック・フォーカスの戻し）。
- [x] 3.5 設定画面の「アカウント操作」に同じ一覧・追加・ログアウトを置く。
- [x] 3.6 「アカウントを追加」で戻り先をホームにしてログイン画面へ移る（AUTH-13）。ログイン画面はログイン中でも入力できたので変更不要だった。
- [x] 3.7 i18n（日本語・英語）を足す。

## 4. クライアント：Push

- [x] 4.1 installationをDIDごとに保存し、旧形式の `current` を移す。
- [x] 4.2 ログアウトでは今のDIDのinstallationだけを消し、ほかが残ればブラウザの購読を外さない。設定のオフでは全installationを消す。
- [x] 4.3 SWの `pushsubscriptionchange` で全installationを更新する。
- [x] 4.4 SWで、installationが2件以上なら宛先のハンドルを表示する。`data` に `recipientDid` を入れる。
- [x] 4.5 通知を開いたとき、宛先が今のアカウントと違えば切り替えてから移動する。登録済みでなければログイン画面を開く。
- [x] 4.6 単体テスト（登録済みアカウントの一覧、installationの保存・移行、宛先の表示と開き先の判定）とE2E（`account-menu.spec.ts`：メニューの並び・Escでのフォーカスの戻し・設定画面の一覧）。ログアウト時の解除範囲はService Workerを伴うため自動テストしていない。
- [x] 4.7 通知から開くときの入口 `/switch-account` を作り、`vercel.json` にrewriteとnoindexを足す。

## 5. 仕上げ

- [x] 5.1 主仕様（auth-session・notifications-unread）と各 `design.md` を実装に合わせる。
- [x] 5.2 `pnpm check`・単体テスト・`openspec validate --all --strict` を通す。
- [ ] 5.3 AppView（2.1〜2.3）が本番に出てからクライアントを出す。
