# 利用規約・プライバシーポリシーの改定案（未承認）

> **オーナーの確認が済むまで公開しない。** `src/routes/terms` と `src/routes/privacy` は変えていない。法律の専門家の確認は受けていない。

## いまの文面と合わなくなるところ

Nagiのサーバーに登録する人については、運営者がメールアドレスとパスワードを扱い、PDSを運営することになる。次の記述が事実と合わなくなる。

| 文書               | いまの記述                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------- |
| ポリシーの要点     | 「パスワードもメールアドレスも受け取りません。」                                                           |
| ポリシー1条（PDS） | 「本サービスの運営者はこれを運営していません。」                                                           |
| ポリシー3条        | パスワードは「運営者が受け取ることはありません」、メールアドレスは「登録に必要ないため、取得していません」 |
| 規約3条            | 「運営者があなたのパスワードを受け取ることはなく、保存することもありません。」                             |
| 規約11条           | サービスが終了しても「あなたの投稿はあなたのPDSに残ります」                                                |

英語版の同じ箇所も変える。

## プライバシーポリシーの案

### 要点

> Nagiのアプリが、パスワードを受け取ることはありません。**Nagiのサーバーに登録した方については、登録とログインのために、メールアドレスなどをサーバーでお預かりします。**

> The Nagi app never receives your password. **If you create your account on Nagi’s server, that server stores your email address and the information needed to log you in.**

### 1条：PDSの説明

> あなたが選んだ事業者、または自分で運用するサーバです。登録先に「Nagi」を選んだ場合は、本サービスの運営者が運営するサーバ（以下「Nagiのサーバー」）がこれにあたります。

> It is run by a provider you choose, or by yourself. If you choose “Nagi” when you sign up, it is a server run by the operator of the Service (“Nagi’s server”).

### 2条に加える節：Nagiのサーバーで保存する情報

> 登録先に「Nagi」を選んだ方については、次の情報をNagiのサーバーに保存します。ほかの事業者のアカウントでログインしている方の分は保存しません。
>
> - **メールアドレス。** 登録の確認、ログインできなくなったときの再設定、安全に関するお知らせに使います。広告には使いません。
> - **パスワードを照合するための値。** パスワードそのものではなく、元に戻せない形に変えた値を保存します。
> - **パスキーの公開鍵。** 指紋や顔の情報、パスキーの秘密の鍵は、お使いの端末から送られません。
> - **ログインの記録。** IPアドレス、ブラウザの種類、最後に使った日時です。不正なログインを防ぐために使います。
> - **アカウントの鍵と、あなたの投稿・プロフィール・画像など。** アカウントを動かすための鍵は、暗号化して保存します。公開の投稿などは、AT Protocolの仕組みにより、だれでも取得できます。
>
> 登録すると、アカウントの識別子とハンドル、サーバーの場所が、AT Protocolの公開の台帳（plc.directory）に記録されます。この台帳の記録は、アカウントを削除しても完全には消えません。

> If you choose “Nagi” when you sign up, Nagi’s server stores the following. We do not store it for people who log in with an account from another provider.
>
> - **Your email address**, to verify your account, help you get back in, and send security notices. We never use it for advertising.
> - **A value used to check your password.** We store an irreversible form, not the password itself.
> - **The public key of your passkey.** Your fingerprint or face data and the private key never leave your device.
> - **Login records:** IP address, browser type and last use, to prevent unauthorized access.
> - **Your account keys, posts, profile and images.** Account keys are stored encrypted. Anyone can retrieve public posts because of how the AT Protocol works.
>
> When you sign up, your account identifier, handle and server location are recorded in the AT Protocol’s public directory (plc.directory). These records are not fully erased even if you delete your account.

### 3条

> - **パスワード**: Nagiのアプリは受け取りません。Nagiのサーバーに登録した方のパスワードは、登録とログインのときにそのサーバーが受け取り、照合するための値だけを保存します。
> - **メールアドレス**: Nagiのサーバーに登録した方を除き、取得していません。

> - **Passwords:** The Nagi app never receives them. If you signed up on Nagi’s server, that server receives your password when you sign up and log in, and stores only a value used to check it.
> - **Email addresses:** We do not collect them unless you signed up on Nagi’s server.

### 保存期間と削除

> 設定の「すべて削除」で消えるのは、Nagiの表示と機能のためのデータです。Nagiのサーバーのアカウントは消えません。アカウントの削除は、別に手続きが必要です。削除すると、メールアドレスやログインの情報、投稿を含むアカウントのデータをサーバーから消します。**控え（バックアップ）に残るデータは【日数を確認】日以内に消えます。**

> “Delete everything” in Settings removes the data Nagi uses for display and features. It does not delete your account on Nagi’s server, which you need to delete separately. Doing so removes your email address, login information, posts and other account data from the server. **Copies in backups are removed within [confirm] days.**

### 外部への送信先

> **【メールの送信事業者を確認】**: 確認コードなどを送るために、メールアドレスとメールの内容を渡します。

> **[confirm email provider]:** Receives your email address and the content of the email in order to deliver verification codes and similar messages.

## 利用規約の案

### 3条

> Nagiのアプリが、あなたのパスワードを受け取ることはありません。登録先に「Nagi」を選んだ場合は、運営者が運営するサーバーが、登録とログインのためにパスワードを受け取り、元に戻せない形に変えて保存します。
>
> Nagiのサーバーのアカウントを使えなくなったときのために、受け取れるメールアドレスを登録してください。

> The Nagi app never receives your password. If you choose “Nagi” when you sign up, a server run by the operator receives your password when you sign up and log in, and stores it in an irreversible form.
>
> Please register an email address you can receive mail at, so that you can get back into your account.

### 11条に加える文

> Nagiのサーバーを終了する場合は、【期間を確認】前までに告知し、ほかのサーバーへ移る方法をご案内します。移らなかった場合、そのサーバーにある投稿などは失われます。

> If we shut down Nagi’s server, we will announce it at least [confirm] in advance and explain how to move to another server. If you do not move, posts and other data on that server will be lost.

## オーナーに確認したいこと

1. メールの送信事業者の名前と、所在国
2. 控え（バックアップ）の有無と、消えるまでの日数
3. サーバーの置き場所と、アクセス記録を残す期間
4. サーバーを終了するときの告知の期間
5. アカウントを削除する窓口。Nagiの設定からは削除できないため、サーバーの画面を案内するか、問い合わせで受けるか
6. Nagiのサーバーのアカウントを止める条件（規約違反のとき、AppViewの利用停止とは別に扱うか）
7. 本番の暗号化の設定。案の「暗号化して保存」は上流の既定の動作をもとにしており、本番では未確認

## 根拠

保存する項目は、Tranquil v0.10.0 のデータベースの定義と、使い捨ての環境での登録で確認した。本番のサーバーの設定とデータは見ていない。
