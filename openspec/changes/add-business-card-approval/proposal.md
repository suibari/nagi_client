# Proposal

## Why

名刺は自動で作り直され、本人の知らないうちにプロフィールの名刺が変わっていた。止める方法も無かった（bot-tan-core #406、オーナー承認済み）。

## What Changes

- 名刺の候補は自動で作るが、本人が「これにする」を選ぶまで公開しない。何も選ばなければ今の名刺のままにする。
- 候補は最新の1件だけを通知画面に出す。通知は新しい種類で、Pushは送らず、名刺の通知設定に従う。
- 設定に「Nagiの名刺」を置き、公開のON/OFFと、届いている候補を選ぶ入口を出す。通知を切っていても選べる。
- 「名刺を非表示にする」で今の名刺も表示しなくなり、プロフィールの虹色の輪とアバターのホバーの名刺も出さない。また入れても前の名刺は戻らない。

候補の生成・保存・公開、ひとことと人物検索の埋め込みからの除外は、AppViewとbotたんのサーバー（bot-tan-core）が受け持つ。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-25を加える。
- `notifications-unread` — NOTIFY-18を加える。
- `appview-protocol` — API-46を加える。

## Impact

AppView（bot-tan-core）の表 `nagi.actor_card_candidates`、列 `nagi.actor_analyses.withdrawn_at`、通知の種類 `cardCandidate`、`featureSwitches.businessCard` に依存する。AppViewが `businessCard` を返さない間は、名刺のスイッチを押せず、候補の欄も出ない（API-38）。反映はAppView、クライアントの順に行う。お知らせは出さない。
