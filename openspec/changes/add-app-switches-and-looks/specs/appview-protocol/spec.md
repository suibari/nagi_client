# Spec Delta

## RENAMED Requirements

- FROM: `### Requirement: API-28 ほかの開発元のアプリの候補と選択`
- TO: `### Requirement: API-28 アプリごとの表示の設定`

## MODIFIED Requirements

### Requirement: API-27 使っているアプリの取得

AppViewは `getProfile` で、その人が使っている姉妹アプリの一覧（識別子・日英の名前・リンク・アイコン・見た目の名前 `look`）を表示順に返し、1つも無ければ項目を省かなければならない（MUST）。判定のために `getProfile` の中で相手のPDSを読んではならない（MUST NOT）。中身は認証不要の `getProfileApps` で、アプリの種類に依らない部品の組み合わせとして返し、閲覧者によって変えない。クライアントは識別子で描き分けず、`look` だけで見た目を選び、知らないアプリも同じ部品で描く。リンクはhttpsのものだけを使う。本人が表示を止めているアプリは、どちらにも含めず、止めていることも示さない。

アイコンはAppViewが配り、閲覧者の端末から各アプリのサイトへ取りに行かない。本人の設定は `getPreferences`・`putPreferences` の真偽値（`showProfileApps`）で読み書きし、本人にだけ返す。

#### Scenario: 表示を止めている人

- **WHEN** 使っているアプリの表示を止めた人の `getProfile` と `getProfileApps` を、本人またはほかの人が呼ぶ
- **THEN** `getProfile` に一覧は無く、`getProfileApps` は空の一覧を返す

#### Scenario: 相手のPDSが応答しない

- **WHEN** 相手のPDSを読めない
- **THEN** `getProfile` は保存済みの判定で応答し、`getProfileApps` は読めなかったアプリを中身なしで返す

#### Scenario: あとから加わったアプリ

- **WHEN** クライアントの公開後にAppViewへ登録されたアプリが一覧に含まれる
- **THEN** クライアントを更新しなくても、名前・アイコン・中身を出す。`look` が無いか知らない値なら、標準の見た目で描く

### Requirement: API-28 アプリごとの表示の設定

AppViewは本人の `getPreferences` で、直近90日に使っているアプリと、本人が既定から変えたアプリを `profileAppChoices`（名前・アイコン・出る内容の説明・表示の有無・ほかの開発元のものか）として返さなければならない（MUST）。既定は、姉妹アプリが表示する、審査済みのほかの開発元のアプリが表示しない、とする。切り替えは `putPreferences` の `profileAppChoice` で1アプリずつ受け付け、ほかのアプリの状態を変えない。登録に無い識別子は400で断る。

`getProfile` と `getProfileApps` は、表示するアプリだけを返し、表示しないアプリを使っていることを示さない（MUST NOT）。

#### Scenario: 選んでいないアプリ

- **WHEN** 選んでいないほかの開発元のアプリ、または止めた姉妹アプリを使っている人の `getProfile`・`getProfileApps` を、本人またはほかの人が呼ぶ
- **THEN** そのアプリを含めず、使っていることも示さない

#### Scenario: 2つの端末で別々に切り替える

- **WHEN** 片方の端末でめやすあっとを止め、もう片方でTangledを選ぶ
- **THEN** 両方の変更が残る

#### Scenario: AppViewが未対応

- **WHEN** AppViewが `profileAppChoices` を返さない
- **THEN** クライアントはアプリごとのスイッチを出さず、全体のスイッチだけを使えるようにする
