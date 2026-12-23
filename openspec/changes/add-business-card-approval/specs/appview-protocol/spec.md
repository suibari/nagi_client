# Spec Delta

## ADDED Requirements

### Requirement: API-46 名刺の候補と公開

AppViewは、機能のスイッチ（API-44）に `businessCard` を加え、`getPreferences` で本人の名刺の候補（`businessCardCandidate`、最新1件）を返さなければならない（MUST、bot-tan-core #406）。`putPreferences` の `acceptBusinessCardCandidate` に候補のidを渡すと、その候補を名刺として公開する。候補が置き換わっていれば409（`card_candidate_replaced`）で断る。`businessCard` を止めると、今の名刺を隠し、候補と候補の通知を消し、新しい候補を作らない。戻しても前の名刺は戻さず、新しい候補を作る。名刺を隠しているあいだは、プロフィールの名刺・ひとこと・タグを返さず、人物検索の埋め込みにも使わない。`getNotifications` は候補の通知（`cardCandidate`）に候補の中身を載せ、通知設定の `analysis` に従って返す。Pushは送らない。

#### Scenario: 選ぶまでプロフィールは変わらない

- **WHEN** 名刺のある人に新しい候補が作られる
- **THEN** 本人が選ぶまで、プロフィールは今の名刺を返す

#### Scenario: 名刺を非表示にした人のプロフィール

- **WHEN** 名刺を止めた人のプロフィールを引く
- **THEN** 名刺・ひとこと・タグを返さない
