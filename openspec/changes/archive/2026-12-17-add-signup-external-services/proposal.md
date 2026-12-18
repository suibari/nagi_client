# Proposal

## Why

Nagiのサーバーに登録するには、パスキーかパスワードを作り、メールに届く確認コードを入力する必要がある。ふだん使っているサービスのアカウントで始められれば、手軽に登録できる。 [Issue #409](https://github.com/suibari/nagi_client/issues/409)

オーナーは2026-12-17に、無料で使えるGoogle・Discord・GitHub・GitLabをすべて有効にすると決めた。Appleは有料のため対象外とする。

## What Changes

- Nagiのサーバーの登録画面とログイン画面に、外部サービスのボタンを加える。GoogleとDiscordを前に出し、GitHubとGitLabは「ほかの方法」にまとめる。パスキーとパスワードは残す。
- 外部サービスから戻ったあとの画面をNagi用にする。入力はハンドルとメールアドレスだけとし、連絡手段の選択とアプリパスワードの控えは出さない。
- 取り消しや失敗のときの画面を、日本語と英語の分かる言葉にする。
- クライアントIDの取得から有効化までの、オーナー向けの手順書を置く。
- プライバシーポリシーの改定案に、外部サービスから受け取る情報を加える。**未承認であり、公開中の文面は変えない。**

サーバー本体は変えない。本番の設定と、各サービスへの登録は含めない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session`：AUTH-15を追加する。

## Impact

- サーバーの画面：`pds-ui/`。クライアント（`src/`）は変えない。
- [add-nagi-signup-server](../2026-12-17-add-nagi-signup-server/proposal.md) の画面を前提とする。
