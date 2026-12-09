# Spec Delta

## ADDED Requirements

### Requirement: PROFILE-09 全データ削除の対象と一覧

全データ削除は、本人のデータを保存先ごとにすべて消さなければならない（MUST）。保存先は、Nagiのサーバ（AppView）、本人のPDSの公開repoにあるNagiのレコード（Bluemojiとstandard.siteはNagiが作った分だけ）、本人のPDSのspace（`com.suibari.nagi.private`）、端末である。削除対象は保存先ごとに [削除対象の一覧](../../../../specs/preferences-profile/data-deletion.md) に記し、一覧と実装が消す対象が食い違ったら単体テストを失敗させる。Bluesky連携で作ったBlueskyのレコード（クロスポスト・Bluesky投稿への返信と引用・いいね・リポスト・返信と引用の許可）は、Blueskyのデータとして全データ削除の対象にしてはならない（MUST NOT）。

#### Scenario: 一覧に無いレコードの種類を足す

- **WHEN** 開発者がNagiの新しいレコードの種類をソースに足し、削除対象の一覧に載せない
- **THEN** 単体テストが失敗する

#### Scenario: クロスポストした利用者が全データを削除する

- **WHEN** Nagiの投稿をBlueskyへクロスポストしていた利用者が全データを削除する
- **THEN** Nagiの投稿は消えるが、BlueskyのクロスポストはBlueskyに残る

### Requirement: PROFILE-10 全データ削除でのspaceのデータ

全データ削除は、本人のPDSのspaceにある本人のレコードを、種類を問わずすべて消さなければならない（MUST）。保存先が今は自分のPDSの人だけでなく、移した後でNagiに戻した人も対象とする。spaceにデータがありうるか（AppViewに保存先の記録があるか）を削除の最初に確かめ、ありうるのに今のセッションにspaceの権限が無いときは、何も消さずに、削除画面に再認可が必要なことと、spaceの権限を含めて再認可する操作を示す（AUTH-09）。

保存先の状態を確かめられないとき、またはspaceの削除に失敗したときは、公開repoとAppViewの削除へ進まずに失敗を示す。spaceが無い、またはPDSがSpacesに対応していないときは、消すものは無いものとして進める。space自体（入れ物）は消さなくてよい。

#### Scenario: 自分のPDSへ移した人が全データを削除する

- **WHEN** 保存先が自分のPDSで、spaceの権限があるセッションの利用者が全データを削除する
- **THEN** spaceのミュート・ホームリスト・ブックマーク・下書き・設定・リアクションなど本人のレコードがすべて消え、公開repoのNagiのレコードとAppViewのデータも消える

#### Scenario: Nagiに戻した人が全データを削除する

- **WHEN** 自分のPDSへ移した後でNagiに戻し、spaceの権限があるセッションの利用者が全データを削除する
- **THEN** 戻す前にspaceへ書いたデータとリアクションも消える

#### Scenario: spaceの権限が無いセッションで削除する

- **WHEN** AppViewに保存先の記録がある利用者が、spaceの権限の無いセッションで全データの削除を確定する
- **THEN** 何も消さずに、自分のPDSのデータも消すには許可の更新が必要なことと、許可を更新する操作を削除画面に示す
- **AND** 許可を更新して戻った後、もう一度削除すればspaceのデータも消える

#### Scenario: 移行したことのない人が削除する

- **WHEN** AppViewに保存先の記録が無い利用者が全データを削除する
- **THEN** spaceの権限を求めず、spaceにも問い合わせずに削除を進める

#### Scenario: spaceの削除に失敗する

- **WHEN** spaceのレコードの削除が通信エラーで失敗する
- **THEN** 公開repoとAppViewのデータは消さずに失敗を示し、もう一度実行できる
