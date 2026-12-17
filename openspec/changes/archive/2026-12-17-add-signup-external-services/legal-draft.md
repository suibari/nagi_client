# プライバシーポリシーの改定案への追記（未承認）

> **オーナーの確認が済むまで公開しない。** `src/routes/privacy` は変えていない。法律の専門家の確認は受けていない。

[add-nagi-signup-server の改定案](../2026-12-17-add-nagi-signup-server/legal-draft.md)に加える文である。

## 「Nagiのサーバーで保存する情報」に加える項目

> - **外部サービスのアカウントの情報。** Google・Discord・GitHub・GitLabのアカウントで登録またはログインした方については、そのサービスでの識別番号、名前またはユーザー名、メールアドレス、最後にログインした日時を保存します。ログインの確認に使い、公開しません。そのサービスのパスワードを受け取ることはなく、投稿や連絡先なども取得しません。

> - **Information from other services.** If you sign up or log in with Google, Discord, GitHub or GitLab, we store your ID number on that service, your name or username, your email address, and when you last logged in. We use these to confirm it is you and do not make them public. We never receive your password for that service, and we do not access your posts or contacts there.

## 「外部への送信先」に加える項目

> **Google・Discord・GitHub・GitLab：** これらのサービスで登録またはログインすることを選んだときだけ、そのサービスの画面へ移ります。そのサービスには、Nagiを利用することと、IPアドレスなどが伝わります。情報の扱いは、各サービスのプライバシーポリシーに従います。

> **Google, Discord, GitHub and GitLab:** Only if you choose to sign up or log in with one of them, you are taken to that service. It learns that you are using Nagi, along with details such as your IP address, and handles them under its own privacy policy.

## 根拠

保存する項目は、Tranquil v0.10.0 のデータベースの定義と処理で確かめた。外部サービスから受け取ったトークンは、確認に一度使うだけで保存しない。
