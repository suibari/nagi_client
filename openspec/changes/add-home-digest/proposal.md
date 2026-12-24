# Proposal

## Why

しばらくホームを見ていないと、リストの人の投稿がたまり、あとから全部は追えない。ふだんあまり投稿しない人の投稿や、自分宛ての返信が流れてしまう（bot-tan-core #423）。AppView に「おるすばんbotたん」（ホームの要約）ができたので、クライアントで見せる（2026-12-24 オーナー決定）。

## What Changes

- ホームの投稿から最大5件（そのうち別枠は最大2件）をえらんだ「おるすばんbotたん」のまとめを見せる。各件は代表の投稿へのリンクで、AppView が botたんの1文（「昨日の夜、〇〇さんが〜って言ってたよ！」）を返した件はそれを出し、本文の書き出しをその下に小さく残す。1文は日本語だけ。スマホでは先頭の3件だけを出し、残りは開けるようにする。
- 置き場所は、PC（右ペインが出る幅）では右ペイン、それより狭い幅ではホームフィードの「前回の続きへ」の上。右ペインはラジオ・ニュース・まとめのうち新しいものを1つ出す。
- 「わかった」で、そのまとめを閉じる。見ているあいだに新しい投稿が加わっていたら、読み直して見せ直す。
- まだ「わかった」を押していないまとめがあるあいだ、メニューの「ホーム」に数字なしの点を出す。
- 設定の「botたんの自動機能」に「おるすばんbotたん」のスイッチを足す。止めると、まとめ・点・Pushが止まる。
- 通知設定の「botたんから」に「おるすばんbotたん」（Pushだけ、既定はオフ）を足す。
- お知らせのリンク（`?setup=home-digest`）から開く「おるすばんbotたんの準備」のモーダルを足す（フォローの取り込み・「ホーム」タブ・おるすばんのON・Pushの選択。済んだ項目はチェック済み）。
- Service Worker は、まとめのPushをアプリバッジに数えず、押すとホームを開く。

まとめの選び方・作る時期・Pushの回数（1日1回まで、無視されたら続けて送らない）は AppView（bot-tan-core）が受け持つ。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `feed-thread` — FEED-33・FEED-34を加える。
- `ui-platform` — UI-30を加える。
- `preferences-profile` — PROFILE-26を加える。
- `notifications-unread` — NOTIFY-19を加える。
- `appview-protocol` — API-49を加える。

## Impact

AppView（bot-tan-core #428）の `com.suibari.nagi.getHomeDigest` / `ackHomeDigest`、機能のスイッチ `homeDigest`、通知設定のカテゴリ `homeDigest` に依存する。AppView が `homeDigest` を返さないあいだは、スイッチを押せず（API-38）、まとめも出ない。反映は AppView、クライアントの順に行う。お知らせは出さない。
