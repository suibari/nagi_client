# Spec Delta

## ADDED Requirements

### Requirement: DIARY-12 TriLinesAtの♡のラベル

AppViewが投稿ビューの `trilines.liked` を true で返した3行日記ポストでは、リアクションの並びの末尾に「♡ TriLinesAtより」のラベルを表示しなければならない（MUST）。リアクションが無いポストでも同じ位置にラベルを出す。ラベルはTriLinesAtの該当の日記を別タブで開くリンクとする。書いた本人に限らず、そのポストを表示する全員に出す。♡の数を表示してはならず（MUST NOT）、通知には出さない。`liked` が無い・false の場合は表示しない。リアクションの並びを出さない表示（表示だけの埋め込み、送信中・取り込み待ちの楽観表示）ではラベルも出さない。

#### Scenario: ♡が付いた日記

- **WHEN** `trilines.liked` が true の3行日記ポストを表示する
- **THEN** リアクションの並びの末尾に、ハートと「TriLinesAtより」のラベルが表示される
- **AND** ラベルを押すと、TriLinesAtのその日記が別タブで開く

#### Scenario: 他人が見る

- **WHEN** 書いた本人以外（ログインしていない閲覧者を含む）が、♡の付いた3行日記ポストを表示する
- **THEN** 本人と同じラベルが表示される

#### Scenario: リアクションが無い

- **WHEN** ♡の付いた3行日記ポストに絵文字リアクションが1つも無い
- **THEN** リアクションの並びの位置にラベルだけが表示される

#### Scenario: 数を出さない

- **WHEN** ♡の付いた3行日記ポストを表示する
- **THEN** ♡の数や♡を付けた人を表示しない

#### Scenario: ♡が無い、または旧AppView

- **WHEN** `trilines.liked` が false、または AppView が `liked` を返さない
- **THEN** ラベルを表示しない
