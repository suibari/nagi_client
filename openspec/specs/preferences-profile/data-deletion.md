# 全データ削除の対象一覧

設定の「データ削除」（`/settings/delete-data`）が消すものを、保存先ごとに並べた実装者向けの台帳。要件は [PROFILE-04](spec.md#profile-04)・[PROFILE-09](spec.md#profile-09)・[PROFILE-10](spec.md#profile-10)、利用者向けの説明はプライバシーポリシー第9条（[MOD-09](../moderation-privacy/spec.md#mod-09)）。

## この一覧の守り方

- 新しいレコードの種類・保存先・端末のキャッシュを足したら、この一覧と削除の実装を同じ変更で直す。消さないものも「削除しないもの」に理由付きで載せる。
- 単体テスト `src/routes/settings/delete-data/data-deletion-inventory.test.ts` がこの文書の表を読み、実装と突き合わせる。表の1列目（バッククォートの中）と見出しの番号を変えるときは、テストも合わせる。テストが確かめるのは次のとおり。
  - 1の表が、`deleteAllNagiRecords` の消すコレクション（`NAGI_ACCOUNT_DATA_COLLECTIONS`）と、作成元を限って消すBluemoji・standard.siteのコレクションに一致する。
  - 2の表が、クライアントの `PRIVATE` に一致する。
  - ソース（テストを除く）に現れる `com.suibari.*` のNSIDのうちXRPCのメソッドでないものが、1・2・5のどこかに載っている。
  - 各節の「処理」と、4の表の関数・キーを、削除画面が呼んでいる。
- AppView（別リポジトリ、bsky-affirmative-bot）のテーブルはこのテストでは確かめられない。3はAppViewの `deleteAccountData` を2026-12-09に読んで確かめた範囲である。AppViewにテーブルを足したときはAppView側で削除に加え、ここに種類を書き足す。

## 削除の順序

1. AppViewの保存先の記録を読み、spaceを消せるか決める（`planPrivateSpaceDeletion`）。権限が無ければ何も消さずに再認可を示す。
2. AppViewに削除の準備を伝える（`prepareDeleteAccountData`）。
3. 2のspaceを消す。
4. 1の公開repoを消す。
5. 3のAppViewを消す。
6. 4の端末を片付けてサインアウトする。

途中で失敗したら、それより後へ進まずに失敗を示す。もう一度実行すれば同じ順で消し直す。

## 1. 本人のPDS（公開repo）

- 処理: `deleteAllNagiRecords`

| コレクション                               | 消す範囲                                                                                   |
| ------------------------------------------ | ------------------------------------------------------------------------------------------ |
| `com.suibari.nagi.post`                    | すべて                                                                                     |
| `com.suibari.nagi.reaction`                | すべて（移す前に付けた公開リアクションと、保存先がNagiの人のリアクション）                 |
| `com.suibari.nagi.profile`                 | すべて                                                                                     |
| `com.suibari.nagi.channel`                 | すべて（廃止した機能で作った分）                                                           |
| `com.suibari.nagi.news`                    | すべて                                                                                     |
| `com.suibari.nagi.appLinks`                | すべて（読まなくなった手動の連携の設定。PROFILE-13）                                       |
| `com.suibari.nagi.zenkatsu`                | すべて                                                                                     |
| `com.suibari.nagi.cardGet`                 | すべて                                                                                     |
| `com.suibari.nagi.radio`                   | すべて                                                                                     |
| `com.suibari.nagi.omikuji`                 | すべて                                                                                     |
| `com.suibari.nagi.emojiExplanationComment` | すべて（えもじずかんのコメント。EMOJI-20）                                                 |
| `com.suibari.nagi.bluemoji`                | すべて（Bluemojiの作成元を示すサイドカー）                                                 |
| `blue.moji.collection.item`                | サイドカーが指す絵文字だけ。他アプリと共有のコレクションなので、ほかは消さない（EMOJI-04） |
| `site.standard.publication`                | Nagiのpublicationだけ。standard.siteの権限があるときだけ                                   |
| `site.standard.document`                   | Nagiのpublicationを指す記事だけ。standard.siteの権限があるときだけ                         |

## 2. 本人のPDS（非公開space）

- 処理: `deleteAllPrivateSpaceRecords`

space `com.suibari.nagi.private`（skey `self`）の本人のレコードを、コレクションを指定せずにすべて消す。下の表に無い古い・将来のコレクションも消える。対象は、AppViewに保存先の記録がある人（今の保存先が自分のPDS・移行中、または移した後でNagiに戻した人）。下書きの画像（blob）は、参照する下書きを消すことで消す。

| コレクション                                       | 中身                                          |
| -------------------------------------------------- | --------------------------------------------- |
| `com.suibari.nagi.private.mute`                    | ミュート                                      |
| `com.suibari.nagi.private.listMember`              | ホームリスト                                  |
| `com.suibari.nagi.private.bookmarkFolder`          | ブックマークのフォルダ                        |
| `com.suibari.nagi.private.bookmark`                | ブックマーク                                  |
| `com.suibari.nagi.private.draft`                   | 下書き（画像・リンクカードのサムネイル付き）  |
| `com.suibari.nagi.private.languagePreferences`     | 言語の設定                                    |
| `com.suibari.nagi.private.moderationPreferences`   | モデレーションの設定                          |
| `com.suibari.nagi.private.notificationPreferences` | 通知の設定                                    |
| `com.suibari.nagi.private.bookmarkPreferences`     | ブックマークの設定                            |
| `com.suibari.nagi.private.diaryDay`                | 自分で選んだ日記の区切り                      |
| `com.suibari.nagi.private.emojiFavorites`          | お気に入りの絵文字                            |
| `com.suibari.nagi.private.tagFavorites`            | お気に入りのタグ                              |
| `com.suibari.nagi.private.feedTabs`                | フィードのタブ                                |
| `com.suibari.nagi.private.reaction`                | 移した後に付けたリアクション                  |
| `com.suibari.nagi.private.featureSwitch`           | botたんの自動機能のスイッチ（PREF-10）        |
| `com.suibari.nagi.private.activityAnalysisPause`   | アクティビティ解析を止めていた期間（PREF-10） |

## 3. Nagiのサーバ（AppView）

- 処理: `prepareDeleteAccountData`
- 処理: `deleteAccountData`

AppViewの `deleteAccountData` が本人の行を消す。2026-12-09時点で確かめた種類は次のとおり。

- 投稿・リアクション・プロフィール・チャンネル・カスタム絵文字の複製、検索用の意味ベクトル、投稿の気分・スコア
- こっそり投稿と日記の本文、botたんの返信・分析・日記・カードのコメント・ラジオの曲とDJコメント、生成の待ち行列
- 通知、通知の台帳、Pushの購読、既読（フィード以外の同期分・年表・季節の催し・ラジオ）
- ミュート、ホームリスト（他人が本人を加えた行を含む）、ブックマークとフォルダ、下書き、言語・日記の区切り・モデレーション・通知・ブックマークの設定、お気に入りの絵文字とタグ、フィードのタブ、botたんの呼び名
- 閉じたお知らせの記録（UI-20、2026-12-16にAppViewの変更で追加。マージ・デプロイ前）
- 非公開データの保存先の記録（spaceのURIを含む）と、spaceから取り込んだコピー
- カード・ゼンカツ・おみくじ・ふりかえり・ニュースの申請と承認・絵文字の生成
- アドカレのカード（公開済みは書いた人の情報とbotたんの見出し・一言を消して日付だけを残し、公開前は消して選び直す）とアドカレの既読、選出で見送った本人の投稿の記録（[SEASON-16](../seasonal-events/spec.md#season-16)、2026-12-13にAppViewの変更で追加）
- 利用登録の記録、申告した生年月日、処理済みイベントの記録
- 使っているアプリの判定（最後に使った日時）、表示しない設定、アプリごとの表示の有無（PROFILE-13・PROFILE-15・PROFILE-17、2026-12-16にAppViewの変更で追加。マージ・デプロイ前）
- 絵文字の解説の報告（本人が送ったものと、本人の絵文字の解説へのもの。[EMOJI-12](../emoji-tags/spec.md#emoji-12)、2026-12-21にAppViewの変更で追加。マージ・デプロイ前）

Blueskyの過去投稿から作った感情グラフ（引き継ぎのジョブと採点結果、DIARY-09・PROFILE-11）は、bot-tan-core#291 の `deleteAccountData` が消す。2026-12-09時点では#291の差分で確かめた範囲で、マージ・デプロイ前である。

AppViewは本人のPDSのspaceを消さない（本人の持ち物として扱う）。spaceは2で消す。

## 4. 端末

削除画面がAppViewの削除の後に呼ぶ片付け。

| 片付け                                  | 対象                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------ |
| `rememberPrivateSpace`                  | 次のログインでspaceの権限を求めるための控え                                          |
| `drafts.clear`                          | 画像付きの旧端末下書き（IndexedDB）                                                  |
| `clearThemePreference`                  | テーマ                                                                               |
| `clearModerationPreferences`            | 通報して非表示にした絵文字の控えなど、モデレーションの端末分                         |
| `clearLanguagePreferences`              | 言語の設定の端末キャッシュ                                                           |
| `clearLocalePreference`                 | 表示言語                                                                             |
| `clearLocalPreferenceCache`             | 既読・お気に入りなど同期データの端末キャッシュと、ホームの案内・お知らせを閉じた記録 |
| `clearBookmarkPreferenceCache`          | ブックマークの設定の端末キャッシュ                                                   |
| `clearGuestOmikuji`                     | ログインせずに引いたおみくじの紙と端末トークン（SEASON-29）                          |
| `nagi:community-affirmation-reacted:v1` | 廃止した「みんなで全肯定」の反応済みURI（localStorage）                              |
| `signOut`                               | OAuthのセッション（IndexedDB）                                                       |

## 5. 削除しないもの・レコードではないもの

| NSID                            | 理由                                                                                                          |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| `com.suibari.nagi.private`      | spaceの型。中身は2で消すが、入れ物のspace自体は消さない                                                       |
| `com.suibari.nagi.longPost`     | Bluesky投稿に付ける追加フィールドのキーで、レコードではない                                                   |
| `com.suibari.nagi.announcement` | botたんのPDSに置くお知らせのレコード（UI-21）。利用者のデータではない。利用者が付けたリアクションは1・2で消す |
| `com.suibari.trilinesat.diary`  | 3行日記（TriLinesAt）のレコード。別アプリのデータなので消さない                                               |
| `app.bsky.feed.post`            | Bluesky連携のクロスポスト・返信・引用。Blueskyの投稿として残す（オーナー決定、2026-12-09）                    |
| `app.bsky.feed.like`            | Bluesky連携のいいね。Blueskyのデータとして残す                                                                |
| `app.bsky.feed.repost`          | Bluesky連携のリポスト。Blueskyのデータとして残す                                                              |
| `app.bsky.feed.threadgate`      | Bluesky連携の返信の許可。Blueskyのデータとして残す                                                            |
| `app.bsky.feed.postgate`        | Bluesky連携の引用の許可。Blueskyのデータとして残す                                                            |

botたんのお部屋の来訪記録・贈り物とDiscord連携は、Nagiではなくお部屋とコミュニティの機能なので消さない（プライバシーポリシー第9条）。
