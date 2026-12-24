# Spec Delta

## ADDED Requirements

### Requirement: PROFILE-26 おるすばんbotたんを止める

設定の「botたんの自動機能」（PROFILE-23）に「おるすばんbotたん」のスイッチを置かなければならない（MUST）。既定は使う。止めると、まとめ（FEED-33）とメニューの点（UI-30）を出さず、まとめを取得しない。まとめのPush（NOTIFY-19）も届かなくなることを、スイッチの説明で示す。受け渡しは機能のスイッチ（API-44）の `homeDigest`。

#### Scenario: 止める

- **WHEN** おるすばんbotたんを止める
- **THEN** まとめと「ホーム」の点が消え、まとめを取得しなくなる
