# Proposal

## Why

Nagiのリアクション（`com.suibari.nagi.reaction`）は、送り手のPDSの公開repoに置いている。他人の投稿では誰が付けたかをクライアントが隠しているが、PDSの `listRecords` やfirehoseを読めば、誰が誰の投稿へリアクションしたかを誰でも辿れる。AppViewの応答は以前から送り手を所有者にだけ返しているが、データそのものが公開されている。リアクション数や他人どうしの関係を見せないという方針（FEED-07・おすすめの件数非表示ほか）を、データの置き場所で守れていない。

AppViewのDBだけに置けば辿れなくなるが、本人のデータが本人のPDSから無くなる。2026-12-01のchange（`move-private-data-to-pds`）で、本人と本人が認めたアプリだけが読めるspace（`com.suibari.nagi.private`）を本人のPDSに作り、AppViewへ取り込ませる経路ができた。これをリアクションにも使えば、本人のPDSに残したまま、送り手と宛先をAppView以外から辿れなくできる。

## What Changes

- 保存先が自分のPDSの利用者は、リアクションを本人のspaceへ `com.suibari.nagi.private.reaction` として書き、直後にAppViewへ取り込みを依頼する。公開repoには書かない。
- 保存先がNagiの利用者と、PDSがSpacesに対応していない利用者は、今までどおり公開repoに書く。過去の公開リアクションも今までどおり受け付け、移行で移したり消したりしない。
- 取り消しは、リアクションが置かれている場所（URIの形）で決める。移行前に付けた公開リアクションは公開repoから、spaceのリアクションはspaceから消す。
- 「Nagiに戻す」の後も、spaceに書いたリアクションは有効のままにする。戻した後の新しいリアクションは公開repoに書く。
- AppViewは、公開repoとspaceのリアクションを合わせて表示・通知・おすすめに使う。送り手は、その表示で送り手を見せてよい人（対象の所有者）と送り手本人にだけ返す。
- 「データの保存先」に、移すとこれからのリアクションの送り手と宛先が本人以外に分からなくなること、過去の公開リアクションは公開のまま残ることを示す。リアクションの操作そのものには案内を出さない。

## Capabilities

### New Capabilities

### Modified Capabilities

- `feed-thread`：リアクションの保存先（FEED-19）と取り消し（FEED-20）を加える。
- `appview-protocol`：非公開リアクションの取り込み（API-13）と送り手の返し方（API-14）を加える。
- `preferences-profile`：移るもの・戻した後・できることの表示（PREF-04・PREF-06・PREF-08）を変える。
- `auth-session`：spaceのリアクションを取り消すときの再認可（AUTH-09）を加える。

## Impact

- Nagiクライアント：`ReactionBar` の作成・取り消し経路、`private-space` のコレクションとrkey、「データの保存先」の文言とi18n。
- AppView（別リポジトリ、bsky-affirmative-bot）：spaceのリアクションの取り込み、公開リアクションとの統合、通知・おすすめの集計、保存先がNagiに戻った人からのリアクションの取り込み（suibari/bot-tan-core#231）。送り手の絞り込み（API-14）はAppViewに以前からあり、変えない。
- lexicon（別リポジトリ）：`com.suibari.nagi.private.reaction` の定義と、space型宣言 `com.suibari.nagi.private` の `collections` への追加。提案0016では宣言の更新は既存のOAuthセッションへ反映されるが、NagiのPDSは付与時にcollectionを展開して記録する（`grantsPrivateSpace` の注記）。既存のセッションではリアクションの書き込みが権限不足になりうるため、そのときはAUTH-09の再認可へ案内する。
- PDS：移行した人のspaceにリアクションのレコードが増える。
