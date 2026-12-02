# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: API-18 本人の非表示`
- TO: `### Requirement: API-18 投稿・リアクション・絵文字のミュート`

## MODIFIED Requirements

### Requirement: API-18 投稿・リアクション・絵文字のミュート

AppViewは、ミュートの種類として投稿・リアクション・絵文字を受け付けなければならない（MUST）。対象は、投稿はURI、リアクションは送り手のDIDと投稿のURIの組、絵文字はBluemojiのURIとする。保存先がNagiの人の `setMute` と、spaceのミュートのレコード（`com.suibari.nagi.private.mute`）の取り込みの両方で検証し、ユーザー・ハッシュタグのミュートと同じく移行・戻す・退会時の削除の対象にする。保存したものは、本人への応答でミュートと同じ経路（API-15）の除外の条件に使い、本人以外の応答に含めてはならない（MUST NOT）。`getMutes` は本人に、投稿・リアクション・絵文字の一覧を表示用の情報付きで返す。絵文字の通報も受け付け、対象のURIと作者を運営への通知に含める。

#### Scenario: 通知の失敗

- **WHEN** 通報の運営への通知が失敗する
- **THEN** エラーを返し、ミュートは保存されない（クライアントは通報が届いたときだけ保存を求める）

#### Scenario: 他人の応答

- **WHEN** 通報者以外が、通報者が非表示にした投稿を取得する
- **THEN** 本人の非表示の影響を受けずに返す

#### Scenario: spaceのミュートの取り込み

- **WHEN** 保存先が自分のPDSの人のspaceに、`subjectType: "reaction"` のミュートのレコードがある
- **THEN** 取り込んで、その送り手がその投稿に付けたリアクションを本人の表示から除く

#### Scenario: 移行

- **WHEN** 投稿のミュートを持つ人が、保存先を自分のPDSへ移す
- **THEN** ユーザーのミュートと同じく、投稿のミュートもspaceのレコードへ書き出す
