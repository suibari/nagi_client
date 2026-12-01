# Proposal

## Why

Nagiの絵文字画面から「えもじあっとを開く」で移動すると、えもじあっとでもう一度ハンドルを入力してログインする必要がある。Nagi Spaceは閲覧者のDIDヒント（`?did=`）を受け取り、ハンドル入力を省いて認可画面へ進む。えもじあっとも同じ導線にして、絵文字を作り始めるまでの手間を減らす。

## What Changes

- AUTH-06でDIDヒントを付けてよいoriginに、えもじあっと（`https://emojiat.suibari.com`）を加える。SSOチケットは使わない。
- 絵文字画面の「えもじあっとを開く」と、投稿・プロフィール内のえもじあっとへのリンクに、ログイン中は閲覧者のDIDヒントを付ける。
- えもじあっと（別リポジトリ `bsky_emojiat`）は、未ログインで `?did=` 付きのURLを開かれたら、ハンドル入力を省いて認可画面へ進む。認可後は `did` を除いた元のページへ戻る。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-06の許可originにえもじあっとを加え、シナリオを追加する。

## Impact

Nagi側は `src/lib/sso/links.ts` の姉妹アプリ一覧と絵文字画面のリンク。えもじあっと側はOAuthセッションの初期化処理。AppView、SSOチケット、OAuthのscopeは変わらない。
