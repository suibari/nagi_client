# Design

## Context

現状は投稿バブルの返信・引用・絵文字追加と、共通リアクション部品の既存絵文字ボタンが、セッションなしでは `/login` を開く。共通リアクション部品はニュースやブログ記事でも使われる。ログイン画面は見出し下に短い説明欄を持つ。 [調査時点の投稿バブル](https://github.com/suibari/nagi_client/blob/73818a74f85cbb882b4d846fa160890ab6ed1a3c/src/lib/components/ChatBubble.svelte) [調査時点のリアクション部品](https://github.com/suibari/nagi_client/blob/73818a74f85cbb882b4d846fa160890ab6ed1a3c/src/lib/components/ReactionBar.svelte)

## Goals / Non-Goals

案内はログイン画面への移動に付随する表示情報とする。OAuthに渡す情報や認可後の遷移先は既存の認証フローで扱う。

## Decisions

- SvelteKitの画面遷移時の状態に `reaction`、`reply`、`quote` のいずれかを渡す。URLを共有した場合は通常のログイン画面を表示できる。状態の値は固定の操作種別だけとし、投稿IDや本文、ハンドルは含めない。
- 投稿バブル内のリアクションに限って遷移理由を渡す。共通部品の他の呼び出し元は既存のログイン遷移を使う。
- 文言は日本語・英語の辞書に置き、見出し下の既存の説明欄に表示する。説明欄の差し替えでスマホでもログインと新規登録の順序を保ち、縦方向に案内欄を増やさずに済む。

## Risks / Trade-offs

- 遷移状態が無い場合や未知の値の場合は、通常の説明「BlueskyなどAT Protocolのアカウントで使えます」を表示する。
- 投稿から進む場合と参加ボタンから進む場合を同じブラウザで続けてテストし、案内が別のログイン入口へ引き継がれないことを確かめる。

## Migration Plan

Webクライアントの通常のリリースに含める。データ移行は発生しない。

## 参照資料

- ログイン画面の表示順と初期表示の条件を確認する。 [AUTH-07](../../../specs/auth-session/spec.md#auth-07)
- リアクションと返信ボタンの表示・操作条件を確認する。 [FEED-07](../../../specs/feed-thread/spec.md#feed-07) [FEED-11](../../../specs/feed-thread/spec.md#feed-11)
