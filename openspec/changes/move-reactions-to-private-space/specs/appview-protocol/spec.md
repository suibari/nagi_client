# Spec Delta

## ADDED Requirements

### Requirement: API-13 非公開リアクションの取り込み

AppViewは、本人のspaceの `com.suibari.nagi.private.reaction` を取り込み、公開repoの `com.suibari.nagi.reaction` と合わせて、リアクションの表示・通知・おすすめの候補（API-10）に使わなければならない（MUST）。spaceのリアクションの取り込み依頼は、依頼した人の保存先がNagiに戻っていても受け付ける。spaceから消えたリアクションは、取り込んだ時点で表示・通知・候補から外す。

#### Scenario: Nagiに戻した人のリアクション

- **WHEN** 保存先をNagiに戻した利用者が、戻す前にspaceへ書いたリアクションを取り消して取り込みを依頼する
- **THEN** AppViewは取り込みを受け付け、そのリアクションを表示・通知・候補から外す

#### Scenario: 移行した人のリアクションが所有者に届く

- **WHEN** 保存先が自分のPDSの利用者がspaceへリアクションを書き、取り込みを依頼する
- **THEN** AppViewはそのリアクションを投稿の所有者の表示と通知に含める

### Requirement: API-14 リアクションの送り手の返し方

`ReactionView` の送り手（`reactors`・`hasMoreReactors`）は、その表示で送り手を見せてよい閲覧者（対象の所有者）にだけ返さなければならず（MUST）、ほかの閲覧者には送り手を含めてはならない。ほかの閲覧者には絵文字と、閲覧者自身が付けたかどうか（`reactedByMe`・`viewerReactionUri`）だけを返す。公開repoのリアクションにも同じ扱いをする。件数は返さない。`viewerReactionUri` は、リアクションが置かれている場所のURI（公開repoなら `at://`、spaceなら `at:space/`）とする。

#### Scenario: 他人どうしのリアクション

- **WHEN** 閲覧者が、他人の投稿に第三者が付けたリアクションのある投稿を取得する
- **THEN** 応答には絵文字だけが含まれ、第三者の送り手は含まれない

#### Scenario: 自分の投稿へのリアクション

- **WHEN** 投稿の所有者が、自分の投稿を取得する
- **THEN** 公開repoとspaceのリアクションの送り手が、どちらも含まれる
