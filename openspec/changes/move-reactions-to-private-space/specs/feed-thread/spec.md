# Spec Delta

## ADDED Requirements

### Requirement: FEED-13 リアクションの保存先

保存先が自分のPDSの利用者のリアクションは、本人のspace（`com.suibari.nagi.private`）へ `com.suibari.nagi.private.reaction` として書き、直後にAppViewへ取り込みを依頼しなければならない（MUST）。spaceの権限が無いセッションでも公開repoへは書かず、AUTH-09の再認可へ案内する。移行中はリアクションを送らない。

保存先がNagiの利用者は、今までどおり公開repoへ `com.suibari.nagi.reaction` として書く。過去の公開リアクションは、保存先が変わっても公開repoに残し有効とする。

楽観表示と取り込みの失敗はPREF-07と同じく扱う。こっそり投稿へのリアクションの対象（PROFILE-02）は書き先によって変えない。

#### Scenario: 移行した人がリアクションする

- **WHEN** 保存先が自分のPDSの利用者が、他人の投稿へリアクションする
- **THEN** リアクションは本人のPDSのspaceに保存され、公開repoには書かれない
- **AND** 投稿の所有者には、取り込みの後にリアクションと送り手が表示され、通知が届く

#### Scenario: 移行していない人がリアクションする

- **WHEN** 保存先がNagiの利用者、またはPDSがSpacesに対応していない利用者がリアクションする
- **THEN** 今までどおり公開repoにリアクションが書かれる

#### Scenario: spaceの権限が無い端末でリアクションする

- **WHEN** 保存先が自分のPDSだが、spaceの権限を持たないセッションでリアクションを押す
- **THEN** 公開repoには書かず、表示を巻き戻して再認可へ案内する

#### Scenario: 移行中にリアクションする

- **WHEN** 保存先が移行中の利用者がリアクションを押す
- **THEN** リアクションは保存されず、移行中で送れないことが示される

### Requirement: FEED-14 リアクションの取り消し

取り消しは、保存先ではなくリアクションが置かれている場所で行わなければならない（MUST）。公開repoのリアクション（`at://`）は公開repoから、spaceのリアクション（`at:space/`）はspaceから消し、spaceから消したときはAppViewへ取り込みを依頼する。spaceの権限が無いセッションでspaceのリアクションを取り消そうとしたら、表示を巻き戻してAUTH-09の再認可へ案内する。

#### Scenario: 移行前のリアクションを取り消す

- **WHEN** 保存先が自分のPDSの利用者が、移行前に付けた公開リアクションを取り消す
- **THEN** 公開repoのレコードが消え、spaceには何も書かれない

#### Scenario: Nagiに戻した後にspaceのリアクションを取り消す

- **WHEN** Nagiに戻した利用者が、戻す前に付けたspaceのリアクションを取り消す
- **THEN** spaceのレコードを消してAppViewへ取り込みを依頼し、spaceの権限が無ければ再認可へ案内する
