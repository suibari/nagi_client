# Proposal

## Why

プロフィールの「使ってるアプリ」は、利用者がコレクションのNSIDとフィールドを自分で選ぶ設定で、仕組みを知らないと使えない。実際に使われているのはほぼ姉妹アプリ（`com.suibari.*`）で、どれも中身の形が分かっているので、設定させずに専用の見せ方を用意できる。

## What Changes

- 使っている姉妹アプリを自動で見分け、プロフィールにウィジェットで出す。対象は3行日記・めやすあっと・あっとTRPG・なうぷれあっと・AnkiAt・だせんあっと・あつめあっと。
- アプリの定義をAppViewの1か所にまとめ、アプリを足すときにクライアントを変えずに済むようにする。
- 直近90日に使っていないアプリは出さない。
- ホバーの名刺に、使っているアプリのアイコンを出す。
- 「プロフィール」の設定に、使っているアプリを表示しないスイッチを1つ置く。自分のプロフィールの見出しから直接開ける。
- 手動の設定画面 `/settings/app-links` を削除する。公開レコード `com.suibari.nagi.appLinks` は残すが読まない。全データ削除の対象と書き込み権限はそのままにする。
- 未ログインの人をTriLinesAtの個別ページへ送らない（TriLinesAtがトップへ戻すため）。ログイン中の人のリンクにはDIDのヒントを付ける。

なうぷれあっとは「フィードに出さない」設定を公開の口から確かめられないので、本人がBlueskyに投稿した曲だけを出す。Atmosphere Gotcha!・Bluemoji Monsters・Project Sky2・LikesBackはPDSにレコードが無いので対象外、すくいーずあっと・よんくあっと・あともんすふぃあは公開後に対応する。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-13〜16として、判定と表示、中身と公開範囲、表示しない設定を加える。
- `auth-session` — AUTH-06の、TriLinesAtへDIDヒントを付けてよい場所にウィジェットを加える。
- `appview-protocol` — API-27として、`getProfile` の `apps` と `getProfileApps` の契約を加える。

## Impact

AppView（bot-tan-core）に移行 `0119_actor_apps.sql`、判定ワーカー、`getProfileApps`、`getProfile`・`getPreferences`・`putPreferences` の項目が増える。クライアントはプロフィール・ホバーの名刺・プロフィールの設定、日英の文言、全データ削除の台帳に影響する。反映は移行、AppView、クライアントの順に行う。旧AppViewでは `apps` が無いので何も出ない。
