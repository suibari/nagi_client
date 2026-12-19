# Spec Delta

## ADDED Requirements

### Requirement: API-30 位置からの時系列の取得

AppViewは、時系列の一覧（`getHomeTimeline`・`getTimeline`・`getAffirmation`・タグを指定した `searchPosts`）で、位置（`since`）より新しいカードを古い順に返さなければならない（MUST）。位置は (indexedAt, uri) の組を `cursor` と同じ `base64url(JSON [indexedAt, uri])` にしたもので、クライアントが保存した位置から組み立てられる。位置以前のカードも `trailing` 枚（0〜20）添え、上と下への続きを返す。前後はミリ秒の時刻とuriで比べる。除外（可視性・ミュート・こっそり・停止中のアカウント・成人向け）、認証、会話カードの位置は通常の取得と同じにしなければならない（MUST）。

#### Scenario: 遠い位置から1往復で届く

- **WHEN** クライアントが、1000枚前のカードの位置を `since` に、`limit=10&trailing=5` で取得する
- **THEN** 位置の直上の10枚が古い順に、位置のカードを含む5枚が新しい順に返る
- **AND** `hasNewer` が true で、`newerCursor` を次の `since` に渡すと続きの10枚が返る

#### Scenario: 応答の項目

- **WHEN** `since` を付けて取得する
- **THEN** `items` は位置より新しいカードの古い順（上限100枚）、`trailing` は位置ちょうどを含む位置以前のカードの新しい順になる
- **AND** `newerCursor` と `hasNewer` はさらに新しい側の続き、`cursor` と `hasMore` は `trailing` より古い続きを指す

#### Scenario: 除外は通常の取得と同じ

- **WHEN** 閲覧者がミュートした人・こっそり・停止中のアカウントの投稿がある一覧を、`since` で取得する
- **THEN** 通常の取得で返らないカードは返らず、通常の取得で返るカードは同じ順に返る

### Requirement: API-31 位置からの取得の検証と互換

AppViewは、`since` と `cursor` の同時指定、読めない `since`、範囲外の `trailing`、`since` の無い `trailing`、自由文検索（`q`）での `since` を、400（`invalid_request`）で断らなければならない（MUST）。`since` の無い応答と `cursor` の形は変えてはならない（MUST NOT）。

#### Scenario: 不正な指定

- **WHEN** `since` が読めない値、または `cursor` と同時に指定される
- **THEN** 500ではなく400（`invalid_request`）を返す

#### Scenario: 既存のクライアント

- **WHEN** `since` を付けずに取得する
- **THEN** 応答の項目と並びは以前と同じである
