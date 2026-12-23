# Spec Delta

## ADDED Requirements

### Requirement: API-45 botたんの自動機能のスイッチ

AppViewは、機能のスイッチ（API-44）に `drawingGift`・`postAssist`・`autoReaction`・`radio`・`spacesBadge`・`videoSelection` を加えて返さなければならない（MUST）。既定はすべて使う。止めているあいだ、AppViewとbotたんのサーバーは、プレゼントのお絵描きを積まず・描かず・投稿せず、自動リアクション（ようこそを含む）を付けず、ラジオの自動選曲を行わず、動画選出の候補にその人の投稿（NagiとBlueskyの両方）を入れない。おたすけを止めているあいだ、ポストおたすけの生成は `post_assist_disabled` で断り、絵文字の候補（`suggestEmojis`）は空を返す。古いクライアントがおたすけを呼んでも、止めた人に結果を返さない。

#### Scenario: おたすけを止めた人の古いクライアント

- **WHEN** おたすけを止めた人の古いクライアントが絵文字の候補を引く
- **THEN** AppViewは空の候補を返す

#### Scenario: プレゼントを待っているあいだに止める

- **WHEN** プレゼントのお絵描きが積まれた後で、本人がプレゼントお絵描きを止める
- **THEN** botたんはその人へ贈らない
