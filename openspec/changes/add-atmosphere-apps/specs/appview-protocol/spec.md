# Spec Delta

## ADDED Requirements

### Requirement: API-28 ほかの開発元のアプリの候補と選択

AppViewは本人の `getPreferences` で、審査済みのほかの開発元のアプリのうち、直近90日に使っているものと選択済みのものを `optionalProfileApps`（名前・アイコン・出る内容の説明・選択の有無）として返さなければならない（MUST）。選択は `putPreferences` の `profileAppSelection` で1アプリずつ受け付け、ほかのアプリの選択を変えない。審査済みの一覧に無い識別子は400で断る。

`getProfile` と `getProfileApps` は、選んだものだけを返し、選んでいないアプリを使っていることを示さない（MUST NOT）。

#### Scenario: 選んでいないアプリ

- **WHEN** 選んでいないアプリを使っている人の `getProfile`・`getProfileApps` を、本人またはほかの人が呼ぶ
- **THEN** そのアプリを含めず、使っていることも示さない

#### Scenario: 2つの端末で別々に選ぶ

- **WHEN** 片方の端末でブログを、もう片方でTangledを選ぶ
- **THEN** 両方とも選択済みになる

#### Scenario: AppViewが未対応

- **WHEN** AppViewが `optionalProfileApps` を返さない
- **THEN** クライアントは候補の欄を出さず、全体のスイッチだけを使えるようにする
