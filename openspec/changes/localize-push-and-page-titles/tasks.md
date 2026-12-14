# Tasks

## 1. 仕様

- [x] 1.1 NOTIFY-12・I18N-06を加える差分仕様を書き、厳格検証する。

## 2. AppView・lexicon（bot-tan-core）

- [x] 2.1 `nagi.push_subscriptions` に `locale` 列を加える（スキーマ・`0118_push_subscription_locale.sql`）。
- [x] 2.2 `registerPushSubscription` で `locale` を受け取って保存し、lexiconと `docs/nagi-api.md` を更新する。
- [x] 2.3 通知の文面（Nagi・Bluesky）を日英で作り、購読の言語ごとに送る。
- [x] 2.4 単体テストとPostgresのテストで、言語の保存と英語の文面を確かめる。
- [x] 2.5 ドラフトPRを作る。

## 3. クライアント

- [x] 3.1 購読の登録で `locale` を送り、UI言語の変更で再登録する。
- [x] 3.2 `PageSeo` に辞書のキーを持たせ、レイアウトで表示言語の文言を出す。公開ページとニュース・ブログの個別ページに適用する。
- [x] 3.3 主仕様・設計・既知の不整合を実装と一致させる。

## 4. 検証

- [x] 4.1 単体テスト・E2E・型チェックを通す。
- [x] 4.2 英語表示のタブタイトルを確かめる。
- [ ] 4.3 AppViewの反映後、英語表示の端末で通知が英語で届くことを確かめる。
