# Spec Delta

## ADDED Requirements

### Requirement: API-27 使っているアプリの取得

AppViewは `getProfile` で、その人が使っている姉妹アプリの識別子の一覧を表示順に返し、1つも無ければ項目を省かなければならない（MUST）。判定のために `getProfile` の中で相手のPDSを読んではならない（MUST NOT）。中身は認証不要の `getProfileApps` で返し、閲覧者によって変えない。本人が表示を止めているときは、どちらも何も返さず、止めていることも示さない。クライアントは知らない識別子のアプリを無視する。

本人の設定は `getPreferences`・`putPreferences` の真偽値（`showProfileApps`）で読み書きし、本人にだけ返す。

#### Scenario: 表示を止めている人

- **WHEN** 使っているアプリの表示を止めた人の `getProfile` と `getProfileApps` を、本人またはほかの人が呼ぶ
- **THEN** `getProfile` に一覧は無く、`getProfileApps` は空の一覧を返す

#### Scenario: 相手のPDSが応答しない

- **WHEN** 相手のPDSを読めない
- **THEN** `getProfile` は保存済みの判定で応答し、`getProfileApps` は読めたアプリだけを返す

#### Scenario: 知らないアプリ

- **WHEN** クライアントの知らない識別子が一覧に含まれる
- **THEN** そのアプリだけを出さず、ほかのアプリは出す
