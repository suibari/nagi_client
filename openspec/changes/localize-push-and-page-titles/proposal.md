# Proposal

## Why

英語表示の利用者から「一部英語じゃない」と報告があった。調べたところ、画面の文言は辞書で日英が揃っている一方、辞書を通らない2か所が日本語に固定されていた。

- **Push通知**：文面をAppViewが作るが、AppViewは受信者の言語を知らないため、すべて日本語で届く（「〇〇さんが返信しました」など）。
- **タブのタイトルと説明**：検索向けの公開ページ（トップ・about・みんなの投稿・ニュース・ブログ・利用規約・プライバシーポリシー、ニュースとブログの個別ページ）は、各ページが固定の日本語タイトルを返し、表示言語を英語にしてもタブ名が日本語のまま残る。

どちらも英語の利用者が日常的に目にする。オーナーの決定（2026-12-15）に従い、表示言語に合わせる。

## What Changes

- Push購読をAppViewへ登録するとき、クライアントは今のUI言語（`ja`・`en`）を送る。AppViewは購読ごとに言語を保存し、その言語で通知の題と本文を作る。言語を送らない旧クライアントの購読は、これまでどおり日本語で送る。
- UI言語を変えたら、Pushを購読している端末は今のアカウントの購読を登録し直し、以後の通知の言語を追従させる。
- 公開ページのタブのタイトルと説明（`<title>`・`description`・OGP/Twitterのタイトルと説明）は、英語表示では英語にする。検索エンジン向けの初期HTMLは日本語のままとし、ブラウザで表示言語が決まってから切り替える。

## Capabilities

### New Capabilities

### Modified Capabilities

- `notifications-unread`：Push通知の文面の言語（NOTIFY-12）を加える。
- `i18n-theme`：公開ページのタイトルと説明の表示言語（I18N-06）を加える。

## Impact

- Nagiクライアント：`registerPushSubscription` に `locale` を加え、UI言語の変更で再登録する（`push.svelte.ts`・`+layout.svelte`）。`PageSeo` に英語の文言の指定を加え、レイアウトが表示言語で選ぶ（`seo.ts`・各 `+page.ts`・辞書）。
- AppView・lexicon（bot-tan-core）：`nagi.push_subscriptions` に `locale` 列を加える（`0118_push_subscription_locale.sql`）。`registerPushSubscription` の入力に任意の `locale` を加える。通知の文面を日英で作り、購読の言語ごとに送る。
- 反映順：AppViewが先でもクライアントが先でも壊れない。AppViewだけ先なら言語を送らない購読は日本語、クライアントだけ先ならAppViewは未知の `locale` を無視する。
