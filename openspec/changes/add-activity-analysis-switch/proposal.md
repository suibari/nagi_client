# Proposal

## Why

日記・感情グラフ・自分年表・ふりかえり・関心テーマは、本人の投稿をbotたんが読んで作る。これを使いたくない人が止める方法が無かった（bot-tan-core #407、オーナー承認済み）。

## What Changes

- 設定に「アクティビティ解析」を置き、日記・感情グラフ・自分年表・ふりかえり・Blueskyからの感情グラフの引き継ぎ・おたすけの日記参照・関心テーマ（プロフィールの関心タグとニュースのおすすめ理由）をまとめて止め、また戻せるようにする。
- 止めているあいだは、メニューから「アクティビティ」を消し、その知らせの点も出さない。`/diary` を直接開いたときは、止めていることと設定への入口だけを示す。
- 止めているあいだはBlueskyからの感情グラフの引き継ぎを始められない。
- 機能のスイッチは、AppViewの設定（`getPreferences`・`putPreferences`）の `featureSwitches` で受け渡す。メニューの項目に機能の名前を持たせ、止めた機能の項目を隠す。後から足す機能（#405・#406）も同じ形に乗る。

止めているあいだに書いた投稿を再開後も解析しないこと、記録を残すこと、称号やふりかえりを隠すことはAppViewが受け持つ。BlueskyのbotたんのDiaryモードは止めない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-22を加える。
- `appview-protocol` — API-44を加える。
- `ui-platform` — UI-27を加える。
- `diary-trilines` — DIARY-13を加える。

## Impact

AppView（bot-tan-core #410）の表 `nagi.activity_analysis_pauses` と `featureSwitches` の受け渡しに依存する。AppViewが `featureSwitches` を返さない間は、すべての機能を出したまま、設定のスイッチを押せなくする（API-38）。反映はAppView、クライアントの順に行う。プライバシーポリシーへの追記はオーナーの確認後に別に行う。お知らせは出さない。
