# Spec Delta

## MODIFIED Requirements

### Requirement: AUTH-06 姉妹アプリへのヒントとチケット

閲覧者DIDのヒントは許可したcanonical originだけに付け、既存didを尊重しなければならない（MUST）。許可するoriginは、botたんのお部屋（https://room.bot-tan.com）、Nagi Space（https://nagi-space.suibari.com）、えもじあっと（https://emojiat.suibari.com）とする。TriLinesAt（https://trilinesat.suibari.com）へは、3行日記の♡のラベル（DIARY-12）のリンクにだけ付け、本文やリンクカードなどその他のTriLinesAtのリンクには付けない。60秒有効のSSOチケットは、チケットだけでサインインが完結する姉妹アプリ（現在はbotたんのお部屋）にだけ使い、受け口のパスはアプリごとに持つ（MUST）。それ以外の姉妹アプリへはチケットを取得せず、DIDヒント付きのリンクで移動する。チケットはクリック時に取得し、失敗時はDIDヒント付きの通常OAuth導線へ戻す。修飾キー操作はブラウザに任せ、新規タブは同期で開いてopenerを切る。

#### Scenario: 無関係な外部リンク

- **WHEN** 許可origin以外へ移動する
- **THEN** 閲覧者DIDを付加しない

#### Scenario: TriLinesAtの♡のラベル

- **WHEN** ログイン中の閲覧者が、3行日記ポストの「♡ TriLinesAtより」のラベルを開く
- **THEN** URL に閲覧者の DID ヒント（`?did=`）が付き、SSOチケットは取得せずに新しいタブで移動する
- **AND** 本文やリンクカードにある TriLinesAt の URL には DID ヒントを付けない

#### Scenario: チケット取得の403

- **WHEN** permission setの反映待ちで取得できない
- **THEN** 元のリンクを壊さずDIDヒント経路で移動する

#### Scenario: Nagi Space へのリンク

- **WHEN** ログイン中の閲覧者が、投稿内の Nagi Space の URL（リンクカードや本文のリンク）を開く
- **THEN** URL に閲覧者の DID ヒント（`?did=`）が付き、SSOチケットは取得せずにそのまま移動し、Nagi Space はハンドルの入力を省いて認可へ進む

#### Scenario: えもじあっとを開く

- **WHEN** ログイン中の閲覧者が、絵文字画面の「えもじあっとを開く」または投稿・プロフィール内のえもじあっとの URL を開く
- **THEN** URL に閲覧者の DID ヒント（`?did=`）が付き、SSOチケットは取得せずに新しいタブで移動する。えもじあっとは未ログインならハンドルの入力を省いて認可へ進み、認可後は `did` を除いた元のページへ戻る

#### Scenario: えもじあっとで既にログインしている

- **WHEN** えもじあっとに既にログインしている閲覧者が、DID ヒント付きの URL を開く
- **THEN** ヒントが別アカウントの DID でも認可へ進まず、ログイン中のまま表示する。アドレスバーからは `did` を消す

#### Scenario: えもじあっとでヒントを使えない

- **WHEN** DID ヒントの形が不正、または認可の開始に失敗する
- **THEN** えもじあっとはエラーを出さずに通常の未ログイン表示にし、ハンドル入力でログインできる
