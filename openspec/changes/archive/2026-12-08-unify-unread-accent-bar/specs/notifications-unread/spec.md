# Spec Delta

## ADDED Requirements

### Requirement: NOTIFY-11 未読の通知の線

クライアントは、通知画面のNagiとBlueskyのタブで、未読の通知の左端にアクセントカラーの線を表示しなければならない（MUST）。既読の通知には線を表示しない。線は背景を変えず、通知の内容と重ならない余白をとる。

#### Scenario: 未読の通知

- **WHEN** 利用者が未読の通知を含む通知画面を開く
- **THEN** 未読の通知の左端にアクセントカラーの線が表示され、既読の通知には表示されない

#### Scenario: Blueskyの未読の通知

- **WHEN** Bluesky連携をしている利用者が、未読のBlueskyの通知を含むBlueskyタブを開く
- **THEN** 未読の通知の左端にアクセントカラーの線が表示される
