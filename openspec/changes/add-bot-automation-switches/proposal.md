# Proposal

## Why

botたんが自動で行う機能（プレゼントのお絵描き・おたすけ・自動リアクション・ラジオ・Spaceの開催中の印・動画選出）は、使いたくない人が止める方法が無かった（bot-tan-core #405、オーナー承認済み）。

## What Changes

- 設定に「botたんの自動機能」を置き、6つの機能を機能ごとに止め、また戻せるようにする。既定はすべて使う。
- 機能のスイッチ（API-44）に6つの名前を加える。受け渡しの形は #407 のまま。
- ラジオを止めているあいだは、メニューから「ラジオ」を消し、最新放送も読まない。`/radio` を直接開いたときは、止めていることと設定への入口だけを示す。これまでの放送は消さない。
- Spaceの開催中の印を止めているあいだは、「Space」に「開催中」を出さない。ニュースは変えない。
- おたすけを止めているあいだは、投稿画面のおたすけと絵文字の候補、リアクションの「おすすめ」を出さず、AppViewへも問い合わせない。画面では絵文字の候補を別の機能として名指ししない。
- 項目が残らない「もっと見る」は出さない。

プレゼント・自動リアクション・自動選曲・動画選出の停止、古いクライアントへの空の応答は、AppViewとbotたんのサーバー（bot-tan-core）と bot-tan-youtuber が受け持つ。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-23を加える。
- `appview-protocol` — API-45を加える。
- `ui-platform` — UI-29を加える。
- `radio` — RADIO-05を加える。
- `post-composer` — POST-18を加える。
- `emoji-tags` — EMOJI-21を加える。

## Impact

AppView（bot-tan-core）の表 `affirmative_bot.feature_opt_outs` と、`featureSwitches` の新しい名前に依存する。AppViewが名前を返さない間は、その機能を出したまま、そのスイッチを押せなくする（API-38）。反映はAppView、クライアントの順に行う。お知らせは出さない。
