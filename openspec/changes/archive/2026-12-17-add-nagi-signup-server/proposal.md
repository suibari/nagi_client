# Proposal

## Why

Nagiでアカウントを作るには、いまはBlueskyを登録先に選ぶしかない。Nagiが運営するサーバーはあるが、標準の登録画面は専門的な選択が多く、初めての人には難しい。 [Issue #409](https://github.com/suibari/nagi_client/issues/409)

## What Changes

- ログイン画面の登録先に、Nagiのサーバーを「おすすめ」付きで先頭に加える。Blueskyは2番目に残す。リスト投稿を使えないことを一言添える。
- Nagiは、サーバーが招待コードなしで登録を受け付けているときだけ表示する。
- Nagiのサーバーの登録画面を、Nagiの見た目と言葉に変える。「パスキーで登録」を主なボタン、「パスワードで登録する」をその下の小さなリンクにする。サーバー本体は変えない。
- サーバーから届くメールを日英併記にする。
- 登録先の選択の計測に `nagi` を加える。
- 利用規約とプライバシーポリシーの改定案を [legal-draft.md](legal-draft.md) に置く。**未承認であり、公開中の文面は変えない。**

招待コードの配布、告知、既存の利用者の引っ越しの促進は行わない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session`：AUTH-05、AUTH-07を変更し、AUTH-14を追加する。
- `seo-deployment`：SEO-08の `hosting_provider` の許可値に `nagi` を加える。

## Impact

- クライアント：ログイン画面、OAuthの開始、計測、日英の文言。
- サーバーの画面：`pds-ui/`（上流のAGPL-3.0-or-laterの画面への差分）。本番への反映はこの変更に含めない。
