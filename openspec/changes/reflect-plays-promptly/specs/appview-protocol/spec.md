# appview-protocol Delta

## MODIFIED Requirements

### Requirement: API-27 使っているアプリの取得

AppViewは `getProfile` で、その人が使っている姉妹アプリの一覧（識別子・日英の名前・リンク・アイコン・見た目の名前 `look`）を表示順に返し、1つも無ければ項目を省かなければならない（MUST）。判定のために `getProfile` の中で相手のPDSを読んではならない（MUST NOT）。中身は認証不要の `getProfileApps` で、アプリの種類に依らない部品の組み合わせとして返し、閲覧者によって変えない。クライアントは識別子で描き分けず、`look` だけで見た目を選び、知らないアプリも同じ部品で描く。リンクはhttpsのものだけを使う。本人が表示を止めているアプリは、どちらにも含めず、止めていることも示さない。

判定が1分より古ければ、応答を待たせずに裏でやり直す。

アイコンはAppViewが配り、閲覧者の端末から各アプリのサイトへ取りに行かない。本人の設定は `getPreferences`・`putPreferences` の真偽値（`showProfileApps`）で読み書きし、本人にだけ返す。

#### Scenario: 表示を止めている人

- **WHEN** 使っているアプリの表示を止めた人の `getProfile` と `getProfileApps` を、本人またはほかの人が呼ぶ
- **THEN** `getProfile` に一覧は無く、`getProfileApps` は空の一覧を返す

#### Scenario: 判定が古い

- **WHEN** 判定から1分を過ぎた人の `getProfile` を呼ぶ
- **THEN** 保存済みの判定で待たずに応答し、裏で判定をやり直す。続きの投稿を読み込むだけの呼び出しと、利用登録の無い人・表示を止めている人の分では、やり直さない

#### Scenario: 相手のPDSが応答しない

- **WHEN** 相手のPDSを読めない
- **THEN** `getProfile` は保存済みの判定で応答し、`getProfileApps` は読めなかったアプリを中身なしで返す

#### Scenario: あとから加わったアプリ

- **WHEN** クライアントの公開後にAppViewへ登録されたアプリが一覧に含まれる
- **THEN** クライアントを更新しなくても、名前・アイコン・中身を出す。`look` が無いか知らない値なら、標準の見た目で描く
