# 外部サービスでの登録を有効にする手順

Google・Discord・GitHub・GitLabのアカウントで、Nagiのサーバーに登録・ログインできるようにする手順。どれも無料で使える。Appleは年99ドルの加入が必要なため、対象にしていない。仕様は [AUTH-15](../openspec/specs/auth-session/spec.md#auth-15)、理由は [D12](../openspec/specs/auth-session/design.md) にある。

管理画面の項目は、2026-12-17に各社の公式資料で確かめた。実際の管理画面では試していないため、名前が少し違うことがある。「★」は公式資料で名前を確かめられなかった項目。

## はじめに

- **先に [README.md](README.md) の手順で、新しい画面を反映する。** 上流の画面のまま有効にすると、専門的な選択やアプリパスワードの控えが表示される。
- 設定は1つずつでもよい。設定したサービスのボタンだけが表示される。
- シークレットは、パスワードと同じように扱う。チャット・Issue・リポジトリに貼らず、サーバーの環境変数にだけ置く。
- 各サービスの管理に使うアカウントは、2段階認証を有効にしておく。

どのサービスにも、同じ値を登録する。

| 項目                              | 値                                          |
| --------------------------------- | ------------------------------------------- |
| 名前                              | `Nagi`                                      |
| ホームページ                      | `https://nagi.suibari.com`                  |
| **戻り先**（Redirect / Callback） | `https://pds.nagi.nexus/oauth/sso/callback` |
| プライバシーポリシー              | `https://nagi.suibari.com/privacy`          |
| 利用規約                          | `https://nagi.suibari.com/terms`            |
| アイコン                          | リポジトリの `static/nagi_icon.png`         |

戻り先は1文字でも違うと動かない。末尾に `/` を付けず、そのまま貼り付ける。

## 1. Google

[Google Cloud Console](https://console.cloud.google.com/) を使う。

### プロジェクトと名前

1. 画面上部のプロジェクトの選択から、`Nagi` という名前で新しいプロジェクトを作り、選ぶ。
2. [Google Auth Platform](https://console.cloud.google.com/auth/overview) を開き、**Get started** を押す。
3. **App name** に `Nagi`、**User support email** に問い合わせを受けるアドレスを選ぶ。このアドレスは利用者に見える。
4. **Audience** は **External** を選ぶ。Internalでは、自分の組織の人しか使えない。
5. **Contact Information** に、Googleからの連絡を受けるアドレスを入れて作成する。

### 許可する範囲

6. **Data Access** で `openid`、`userinfo.email`、`userinfo.profile` の3つを加える。ほかは加えない。ほかの範囲を加えると、審査が必要になることがある。

### クライアントID

7. **Clients** → **Create client** を押す。
8. 種類は **Web application**、名前は `Nagi PDS` とする。
9. **Authorized redirect URIs** に、戻り先を加える。「JavaScript origins」は空でよい。
10. **Create** を押し、**Client ID** と **Client secret** を控える。**シークレットは、このときしか表示されない。** 控え損ねたら、クライアントの画面の **Add Secret** で作り直す。

### 公開

11. **Branding** に、ホームページ、プライバシーポリシー、利用規約のURLを入れる。**Authorized domains** には `suibari.com` と `nagi.nexus` を加える。
12. **Audience** で **Publish app** を押し、**In production** にする。「Testing」のままだと、登録した100人までしか使えない。
13. [Search Console](https://search.google.com/search-console) で、`suibari.com` と `nagi.nexus` の所有を確認する。プロジェクトのオーナーと同じGoogleアカウントで行う。
14. **Branding** の **Verify Branding** を押す。終わったら **Publish branding** を押す。多くは数分で終わるが、人の確認になると2〜3営業日かかる。

13と14を終えなくても登録には使えるが、Googleの画面に「Nagi」ではなくドメイン名が表示される。

設定の反映には、5分から数時間かかることがある。6か月使われないクライアントは自動で削除され、その30日前にメールが届く。

## 2. Discord

1. [Developer Portal](https://discord.com/developers/applications) を開き、新しいアプリを作る。名前は `Nagi` とし、**Create** を押す。
2. **General Information** で、アイコンを設定する。利用規約とプライバシーポリシーのURLの欄★があれば入れる。
3. 左の **OAuth2** を開く。
4. **Redirects**★ に戻り先を加え、保存する。
5. **Client ID** を控える。**Reset Secret**★ を押し、表示された **Client Secret** を控える。

「Bot」の画面のトークンは別のものなので、使わない。URLを作るための「URL Generator」の設定も要らない。

## 3. GitHub

1. 右上のアイコン → **Settings** → 左下の **Developer settings** → **OAuth apps** を開く。組織のものにするときは、組織の設定から同じ項目を開く。
2. **New OAuth App** を押す。はじめてのときは **Register a new application** と表示される。
3. **Application name** に `Nagi`、**Homepage URL** にホームページ、**Authorization callback URL** に戻り先を入れる。**Enable Device Flow** は選ばない。
4. **Expire user access tokens** は、選んだままでよい。Nagiのサーバーは、ログインの瞬間に一度だけトークンを使う。
5. **Register application** を押し、**Client ID** を控える。
6. **Generate a new client secret**★ を押し、表示された値をすぐに控える。

「GitHub Apps」は別のものなので、選ばない。

## 4. GitLab

1. [GitLab.com](https://gitlab.com/) で、右上のアイコン → **Edit profile** → 左の **Access** → **Applications** を開く。
2. **Add new application** を押す。
3. **Name** に `Nagi`、**Redirect URI** に戻り先を入れる。
4. 「Confidential」の欄★があれば、選んだままにする。
5. **Scopes** は `openid`、`profile`、`email` の3つだけを選ぶ。細かい権限（fine-grained permissions）は空にする。
6. **Save application** を押し、**Application ID** と **Secret** を控える。**シークレットは、このときしか表示されない。** 控え損ねたら **Renew secret** で作り直す。

## 5. サーバーに設定する

サーバーの環境変数に次を加える。使わないサービスの行は書かない。

```sh
SSO_GOOGLE_ENABLED=true
SSO_GOOGLE_CLIENT_ID=（GoogleのClient ID）
SSO_GOOGLE_CLIENT_SECRET=（GoogleのClient secret）

SSO_DISCORD_ENABLED=true
SSO_DISCORD_CLIENT_ID=（DiscordのClient ID）
SSO_DISCORD_CLIENT_SECRET=（DiscordのClient Secret）

SSO_GITHUB_ENABLED=true
SSO_GITHUB_CLIENT_ID=（GitHubのClient ID）
SSO_GITHUB_CLIENT_SECRET=（GitHubのClient secret）

SSO_GITLAB_ENABLED=true
SSO_GITLAB_ISSUER=https://gitlab.com
SSO_GITLAB_CLIENT_ID=（GitLabのApplication ID）
SSO_GITLAB_CLIENT_SECRET=（GitLabのSecret）
```

`SSO_GITLAB_ISSUER` は末尾に `/` を付けない。`PDS_HOSTNAME` は `pds.nagi.nexus` のままにする。この値から戻り先が決まる。

サーバーを再起動し、設定した数だけサービスが返ることを確かめる。

```sh
curl https://pds.nagi.nexus/oauth/sso/providers
```

## 6. 公開の前に確かめる

招待制のまま、サービスごとに次を確かめる。

1. 登録画面でボタンを押し、招待コードを入れて登録できる。確認済みのメールアドレスなら、確認コードを求められない。
2. Nagiに戻り、投稿できる。
3. ログアウトし、同じボタンでログインできる。新しいアカウントは作られない。
4. 外部サービスの画面で取り消すと、「取り消しました」と表示され、選び直せる。

iPhone・Android・PCのほか、ホーム画面に加えたNagiからも試す。

**プライバシーポリシーの改定が先になる。** 外部サービスから受け取る情報を加えた[改定案](../openspec/changes/archive/2026-12-17-add-signup-external-services/legal-draft.md)は、まだ承認されていない。Googleなどの登録にもこのページを使うため、公開の前に改定する。

## うまくいかないとき

| 症状                                               | 確かめること                                                                  |
| -------------------------------------------------- | ----------------------------------------------------------------------------- |
| ボタンが出ない                                     | `SSO_…_ENABLED=true` の行と再起動。GitLabは `SSO_GITLAB_ISSUER`               |
| サーバーが起動しない                               | 有効にしたサービスのIDとシークレットが、両方そろっているか                    |
| 外部サービスの画面で「redirect_uri」のエラーになる | 登録した戻り先が、上の表と1文字も違わないか。Googleは反映まで待つ             |
| 戻ったあと「接続がうまくいきませんでした」と出る   | シークレットの写し間違い。サーバーのログの `SSO token exchange failed` を見る |
| Googleが「安全でないブラウザ」などと断る           | XやLINEなどのアプリの中のブラウザでは使えないことがある。Safariなどで開き直す |
| Googleの画面にNagiではなくドメイン名が出る         | Brandingの確認（手順13と14）が終わっていない                                  |

## 止める・作り直す

- **止める**：`SSO_…_ENABLED` の行を外して再起動する。**そのサービスだけで登録した人は、ボタンからログインできなくなる。** 「パスワードを忘れた方」からパスワードを設定してもらう必要があるので、先に知らせる。
- **シークレットが漏れたとき**：各サービスで作り直し、環境変数を変えて再起動する。登録済みのアカウントには影響しない。
- **登録したアプリを消さない。** 消すと、そのサービスでのログインができなくなる。
