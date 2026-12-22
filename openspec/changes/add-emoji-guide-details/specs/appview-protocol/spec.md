# Spec Delta

## ADDED Requirements

### Requirement: API-40 えもじずかんの絵文字の詳細の取得

AppViewは詳細（EMOJI-16）のため、絵文字1つを指定すると材料を1回で返さなければならない（MUST、2026-12-22 オーナー決定）。材料は絵文字（`EmojiView`）・作者情報・解説（API-32・API-35）・似た絵文字5個までとする。

作者情報は対象の作者のみ、`did`・`handle`・`displayName`・`avatar`・`accountStatus` だけとし、説明文・称号・レベル等や回数・順位を含めてはならない（MUST NOT）。似た絵文字には付けない。停止・凍結等の返し方はシナリオのとおり。

似た絵文字は埋め込みの近傍から選び、自身を含めず、`allow`（API-17）のみとする。判定待ち・`label`・`reject`・成人向け・全体非表示（API-19・API-20）は含めない。各要素は絵文字と解説（あれば）を持ち、無ければ空で返す。指定絵文字が `allow` でない・全体非表示・存在しないときは見つからないものとして断る。回数・順位・重みを含めてはならない（MUST NOT）。

#### Scenario: 照会の形

- **WHEN** クライアントが `com.suibari.nagi.getEmojiCard` を、絵文字の `blue.moji.collection.item` の URI を `uri` に入れて GET する（認証は任意）
- **THEN** 応答は `emoji`・`author`・`explanation`（解説がある場合だけ）・`similar`（各要素は `emoji` と、あれば `explanation`）からなり、ミュートは除かれていない（クライアントが除く、PROFILE-05）

#### Scenario: 1枚分が1回で揃う

- **WHEN** 絵文字1つの詳細を照会する
- **THEN** その絵文字・作者情報・解説・似た絵文字が1つの応答で返る

#### Scenario: 作者情報は必要部分のみ

- **WHEN** 絵文字1つの詳細を照会する
- **THEN** 作者情報は対象絵文字の作者についてのみ、`did`・`handle`・`displayName`・`avatar`・`accountStatus` のみを含み、説明文・称号・レベル等を含まず、似た絵文字の各件には作者が付かない

#### Scenario: 作者が停止・凍結している

- **WHEN** 作者が停止（`deactivated`）・凍結（`takendown` / `suspended`）している絵文字の詳細を照会する
- **THEN** 作者情報は `displayName` と `avatar` を含まず、`accountStatus` を含む

#### Scenario: 作者が削除済み・handle未解決

- **WHEN** 作者が削除済み・アカウント行が無い・handle未解決の絵文字の詳細を照会する
- **THEN** 作者情報は `did` のみで、`handle` / `displayName` / `avatar` を含まない

#### Scenario: 回数を返さない

- **WHEN** 詳細を照会する
- **THEN** 似た絵文字の各要素は、回数・順位・重みを持たない

#### Scenario: 判定がlabelの似た絵文字

- **WHEN** 意味の近い絵文字の判定が `label` である
- **THEN** 似た絵文字に含めない
