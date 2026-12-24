# Spec Delta

## ADDED Requirements

### Requirement: NOTIFY-19 おるすばんbotたんのPush

通知設定の「botたんから」に「おるすばんbotたん」を置き、既定をオンとしなければならない（MUST）。Pushだけで通知一覧には載らないこと、1日1回までであることを説明で示す。このPushはアプリバッジに数えない（MUST NOT）。押すとホームを開く。Pushを受けたら、開いている画面はまとめ（FEED-33）を取り直す。

#### Scenario: Pushを押す

- **WHEN** おるすばんbotたんのPushを押す
- **THEN** ホームが開き、アプリバッジは増えていない
