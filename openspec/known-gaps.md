# 仕様判断・残課題・確認境界

利用者が確認した現行仕様と、コードから確認できた状態を記録する。仕様判断の確定と、コード・コメントへの反映完了を区別する。原文は [導入時コメント原文](reference/comment-snapshot/README.md) に保存する。行番号付き出典は採録コミットの固定位置を指す。

| 項目   | 確定した扱い                                               | コード・コメントの扱い                                            |
| ------ | ---------------------------------------------------------- | ----------------------------------------------------------------- |
| GAP-01 | 2026-11-21に作成と削除へ方針変更。自動の巻き戻しはしない。 | 解消。Nagi保存後に投稿する順序へ改めた。削除は利用者の操作だけ。  |
| GAP-02 | publicationはユーザー別URL。共通URLは旧仕様。              | 解消。古い説明を更新した。旧データの読み取り・移行コードは残す。  |
| GAP-03 | Nagi内でBlueskyスレッドを閲覧できる。                      | 解消。外部でしか見られないという説明を更新した。                  |
| GAP-04 | 自分のクロスポスト済み投稿へ返信・引用できる。             | 解消。未使用の旧処理 `submitPost()` を削除した。                  |
| GAP-05 | 設計案・PoCと現行動作の保証を区別する。                    | 外部リポジトリの実装は未確認。                                    |
| GAP-06 | チャンネルは廃止済みでハッシュタグへ統合。                 | 解消。古い機能説明を更新した。旧リンク・旧設定の互換は保持する。  |
| GAP-07 | 配信はadapter-staticとVercel Functions。                   | 解消。adapter-autoと完全SPAの説明を削除・更新した。依存は未整理。 |

GAP-01はアプリコードの修正で解消した。GAP-02・03・04・06・07はコードコメントの更新と未使用処理の削除で解消した（2026-11-12）。GAP-05は外部実装の確認境界として残る。

## 通知の初回取得順

change [prioritize-startup-notification-count](changes/archive/2026-11-12-prioritize-startup-notification-count/proposal.md)で、通知件数取得をOAuthセッションの通常公開より先に開始する実装へ変更した（[NOTIFY-06](specs/notifications-unread/spec.md#notify-06)）。変更前の主仕様は初回取得の優先順位を規定しておらず、既存要件への違反ではなく新要件として追加した。OAuth復元・API通信・ナビバッジの描画を組み合わせたモック検証と、本番での通信・表示時間の実測は区別する。本番の認証済み環境での実測は未確認。

## GAP-01

### Blueskyのcreate限定権限と削除による補償

- 出典: [oauth/client.ts](https://github.com/suibari/nagi_client/blob/24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf/src/lib/oauth/client.ts#L9)、[Composer.svelte](https://github.com/suibari/nagi_client/blob/24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf/src/lib/components/Composer.svelte#L840)、[crosspost/bluesky.ts](https://github.com/suibari/nagi_client/blob/24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf/src/lib/crosspost/bluesky.ts#L271)。
- コメントの不一致: OAuth側は「作成だけで更新・削除は一切行わない」と説明する。一方、投稿側はNagi保存失敗時に先行Blueskyコピーを削除して巻き戻すと説明する。
- 実装で確認: `CROSSPOST_SCOPE` は `?action=create`。通常投稿保存失敗時と分割投稿途中失敗時には `deleteBlueskyPosts()` を呼び、削除失敗はconsoleへ記録して継続する。
- 確定方針: Bluesky投稿の要求権限はcreateのみに限定する。不用意な削除権限を持たないことを優先し、後始末を成立させるために権限を拡張しない。
- 解消（2026-11-12）: change [crosspost-after-nagi-save](changes/archive/2026-11-25-crosspost-after-nagi-save/proposal.md) で、通常投稿もNagi保存後にBlueskyへ投稿し、コピーの参照を投稿へ追記する順序へ改めた。`deleteBlueskyPosts()` を削除し、分割投稿の途中失敗でも作成済みの分を削除しない。途中までのコピーと参照追記の失敗は警告で伝える（[BSKY-06](specs/bluesky-integration/spec.md#bsky-06)）。前提として、AppViewは見える内容が変わらない更新を編集とみなさない（[API-09](specs/appview-protocol/spec.md#api-09)）。AppViewとクライアントの変更は本番反映済み。本番での投稿操作は未検証。
- 方針変更（2026-11-21）: change [bluesky-interactions](changes/archive/2026-11-22-bluesky-interactions/proposal.md) で、Nagiから書いたBluesky投稿を消せるよう、Bluesky投稿の権限を作成と削除に広げた（[BSKY-06](specs/bluesky-integration/spec.md#bsky-06)、[AUTH-03](specs/auth-session/spec.md#auth-03)）。updateは要求しない。削除の操作を出すのは`via: "Nagi"`を持つ自分の投稿と、利用者が選んだクロスポストのコピーだけで（[BSKY-10](specs/bluesky-integration/spec.md#bsky-10)）、失敗時に自動で消して巻き戻すことは引き続きしない。上の「create限定」の確定方針は、この時点で置き換えた。
- 解消前の状態（記録として残す）: 作成限定scopeと削除の試行が共存し、削除は拒否されうるためコピーが残る可能性があった。実際のPDSでの削除拒否や旧全操作scopeのセッションとの差は、確認しないまま解消した。

## GAP-02

### standard.siteのpublication URLの古い説明

- 出典: [standardsite/types.ts](https://github.com/suibari/nagi_client/blob/24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf/src/lib/standardsite/types.ts#L7)、同ファイルの `nagiPublicationUrl`、[publication.ts](../src/lib/standardsite/publication.ts)、[repo.ts](../src/lib/standardsite/repo.ts)。
- コメントの不一致: `NAGI_PUBLIC_ORIGIN` の説明に全ユーザー共通URLが残る。直下の新しい説明と関数はユーザー別 `/blog/<did>` とする。
- 実装で確認: 現行URLは `https://nagi.suibari.com/blog/<did>`、旧共通originは `LEGACY_PUBLICATION_URL` として読み取り・移行に残る。documentを先に修正してからpublicationを更新する。
- 確定仕様: ユーザー別URLが現行仕様。全ユーザー共通URLの説明は旧仕様として現行の説明から除く。旧データの読み取り・移行コードは、説明が古いことだけを理由に削除しない。`NAGI_PUBLIC_ORIGIN` の説明は2026-11-12に更新した。

## GAP-03

### Blueskyスレッドは外部表示だけ、という古い説明

- 出典: [bsky/links.ts](https://github.com/suibari/nagi_client/blob/24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf/src/lib/bsky/links.ts#L1)、[bsky/thread.ts](../src/lib/bsky/thread.ts)、[BskyThreadUnit.svelte](../src/lib/components/bsky/BskyThreadUnit.svelte)、[threadルート](../src/routes/thread/[did]/[rkey]/+page.svelte)。
- コメントの不一致: links.tsにはプロフィールやスレッドを作り込まずbsky.appで開いてもらうとあるが、現在はNagi内にもBlueskyスレッド取得・表示の経路がある。
- 確定仕様: Nagi内でBlueskyスレッドを閲覧できる。DIDに基づく外部リンクも提供するが、外部表示しかできないという旧説明は2026-11-12に `bsky/links.ts` から除いた。

## GAP-04

### クロスポスト済み投稿への返信・引用

- 確定仕様: 自分のクロスポスト済み投稿には、Bluesky側のコピーへの返信・引用として続けられる。コピーの存在・権限・CW等の条件は [BSKY-04](specs/bluesky-integration/spec.md#bsky-04) に従う。他人の投稿への対応拡張を意味しない。
- 現行経路: [ChatBubble.svelte](../src/lib/components/ChatBubble.svelte) のボタンは `openComposer()` → [composerHost](../src/lib/post/composer-host.svelte.ts) の `openReply()` / `openQuote()` → [Composer.svelte](../src/lib/components/Composer.svelte) へ進む。`ownCrosspost()` が本人の既存コピーを確認する。
- 調査の訂正: ChatBubbleに残る `submitPost()` は呼び出しがなく、その中の「返信・引用はクロスポストしない」という説明を現行の入口差と判断したのは誤りだった。未使用処理とそのコメントは2026-11-12に削除した。ChatBubbleの `onposted` 引数は呼び出し元が残るが、内部からは呼ばれなくなった。呼び出し元を含む整理は別途扱う。
- 引用の更新: change [nagi-quote-crosspost-as-link](changes/archive/2026-11-22-nagi-quote-crosspost-as-link/proposal.md)（2026-11-22）で、コピーの無い引用先（本人の投稿・botたんの投稿・ニュース・ラジオ）も、Bluesky側では引用先のページのリンクとして出せるようにした。コピーの引用は上記の条件を満たす場合だけ使う。返信の条件は変わらない。

## GAP-05

### 既存設計メモはサーバ実装の現状保証ではない

- [emoji-generation-design.md](../docs/emoji-generation-design.md) はGPU・ワーカー・複数候補等を含む設計案。現在のクライアントコメントは「進行中＋最新結果」の表示を説明している。旧案の候補数やGPU運用値をクライアントの現行要件へ自動転記しない。
- [bot-tan-radio-poc.md](../docs/bot-tan-radio-poc.md) は日付付きのPoC・実測記録。未確認と記載された英語公開等を本番保証へ昇格させない。
- AppViewのSQL、年齢強制、permission setの公開状態、botの生成判断、外部PDS・動画サービス・CDNの挙動は、クライアントの契約・コメント上の前提として記録した。この作業では別リポジトリや本番へアクセスして再検証していない。

## GAP-06

### READMEの旧チャンネル説明と現行のタグ統合

- 出典: [README.md](../README.md) の主な機能、[旧チャンネルルート](../src/routes/channels/[did]/[rkey]/+page.ts)、[feed-tabs/normalize.ts](../src/lib/feed-tabs/normalize.ts)。
- 実装で確認: 旧channelタブはhashtagへ移行し、旧URLはチャンネル名のタグページへ送る。新たなチャンネル取得APIは使わない。
- 確定仕様: チャンネルは廃止済みでハッシュタグへ統合されている。READMEの主な機能もハッシュタグの説明に更新した。旧URLや保存済みchannelタブの互換は維持する。現行機能としてチャンネルを説明していたコードコメントは2026-11-12にハッシュタグの説明へ更新した。

## GAP-07

### 完全SPA・adapter-auto等の旧テンプレート説明

- 出典: [card/render.ts](https://github.com/suibari/nagi_client/blob/24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf/src/lib/card/render.ts#L28)、[vite.config.ts](../vite.config.ts)、[api/spa.ts](../api/spa.ts)。
- コメントには「完全SPA」「サーバーランタイムが無い」やadapter-autoの案内が残るが、現行構成はadapter-staticによるプリレンダとSPAフォールバック、Vercel Functionsの併用である。
- 確定仕様: adapter-staticで公開HTMLとSPA fallbackを生成し、名刺の保存PNGはブラウザCanvas、OGPはVercel Functionsで生成する。古いadapter-autoの案内と完全SPAという説明は削減対象とする。
- 反映状況（2026-11-12）: `vite.config.ts` のadapter-autoの案内を削除し、`card/render.ts` の「完全SPA」の説明を現行構成に合わせた。不要依存の除去は、実際の利用箇所を確認して別途扱う。

## カードニュースの表示対象

change [card-news-ultra-rare-threshold](changes/archive/2026-11-14-card-news-ultra-rare-threshold/proposal.md)で、取得ニュースをクライアント側でUR・AARに限定した（[CARD-10](specs/cards-zenkatsu/spec.md#card-10)）。従来のR以上というコードコメントは表示条件の説明として整理した。導入時の固定原文は変更しない。AppViewのニュース選定・配信データは別リポジトリのため未確認であり、サーバ側でR・SRの配信を停止したことは意味しない。クライアントの動作確認はモック応答によるものとし、本番での配信確認と区別する。

## ブログ下書き保存後の離脱確認

change [fix-blog-draft-leave-warning](changes/archive/2026-11-16-fix-blog-draft-leave-warning/proposal.md)で、BLOG-07の離脱確認を下書きからの復元可能性に基づく判定へ変更し、POST-06にタイトル・タグの保存を追加した。クライアントは保存応答に保持された内容と現在の入力を照合し、画像が失われる場合は理由を示して確認する。旧APIが追加メタデータを捨てた場合は保存済みと扱わず、警告を維持する。

別リポジトリのOrcaワークツリー `/home/suibari/orca/workspaces/bsky-affirmative-bot/blog-draft-metadata`（`suibari/blog-draft-metadata`）で下書きAPI・lexiconの保持／返却も実装した。入力検証、HTTPと使い捨てPostgresの往復・所有者分離、およびChromiumからの保存と別ページでの復元を確認した。本番の認証経路での往復とデプロイは未実施であり、API側を先に反映する必要がある。検証の詳細はchangeの [verification.md](changes/archive/2026-11-16-fix-blog-draft-leave-warning/verification.md) に記録する。

## 外部共有受信と初回の投稿範囲

change [add-web-share-target](changes/archive/2026-11-25-add-web-share-target/proposal.md)でWeb Share Targetのテキスト・URL・画像受信を実装した（POST-11）。Service WorkerからIndexedDBへ保存し、通常投稿へ確認後に取り込む。下書きAPIは引き続き画像blobを保存しない。

調査時、Composerの初回生成が保存済みの前回scopeを復元せず、呼び出し元のdefaultScopeだけを使う不一致を確認した。POST-01に合わせて初回も`restorePostScope`で前回値を優先するよう修正した。共有画像がこっそりの意図を自動で広げないことを操作テストで確認する。

検証結果と環境の境界はchangeの [verification.md](changes/archive/2026-11-25-add-web-share-target/verification.md)に記す。2026-11-25に本番配信のmanifestとService Workerで共有受信の設定を確認した。OSの外部アプリの共有一覧から選ぶ実機確認と、本番OAuthを経由する取り込みは未実施。

## 保護者同意の廃止と既存データ

[drop-parental-consent](changes/archive/2026-11-25-drop-parental-consent/tasks.md) のクライアントとAppViewの変更は、2026-11-25までに本番反映済み（[AUTH-07](specs/auth-session/spec.md#auth-07)、[MOD-01](specs/moderation-privacy/spec.md#mod-01)）。AppViewは新たな同意日時の記録を行わない。既存の同意日時を消去するSQL（`0106_nagi_drop_parental_consent.sql`）は手動適用用で、本番DBへの適用有無は未確認。認証済みの本番環境での生年月日の申告も未検証。

## 3行日記の画像貼り付けと圧縮エラーの表示

[paste-trilines-line-image](changes/archive/2026-11-20-paste-trilines-line-image/proposal.md) で、画像選択と同じ行画像処理を本文欄の貼り付けからも使うようにした（[DIARY-05](specs/diary-trilines/spec.md#diary-05)）。この処理の圧縮上限は900,000バイトで、レコードの上限である1MB以内に収まる。圧縮失敗時は通常投稿用の文言を共有しており、画像選択と貼り付けのどちらでも「2MB以下に圧縮できませんでした」と表示される。文言と実際の上限の不一致は既存の課題として残る。

Chromiumの操作テストで Ctrl+V による画像とテキストの貼り付け、差し替え、圧縮失敗時の保持、処理中の保存制御を確認し、モックPDSへの新規保存で画像が対象行に入ることを確認した。本番認証環境での保存は未確認。

## Blueskyの操作・通知タブの確認境界

change [bluesky-interactions](changes/archive/2026-11-22-bluesky-interactions/proposal.md) で、Bluesky投稿へのいいね・リポスト・返信・引用・削除・ミュート・返信と引用の許可・ブックマーク・通報と、通知画面のBlueskyタブを実装した（BSKY-08〜14、AUTH-08、NOTIFY-07）。検証はモックのセッションとPDS応答によるもので、本物のPDSとBluesky AppViewでの確認は未実施である。特に次は本番で確かめていない。

- `repo:app.bsky.feed.post?action=create&action=delete` のように複数のactionを並べた権限を、実際のPDSが受け付けて付与するか。
- 本番OAuthでの再認可の流れと、旧セッションからの移行。
- 通報が公式モデレーションサービスに届くこと、threadgate／postgateがBluesky公式アプリでも効いて見えること。

Blueskyへの返信・引用の入力欄には、動画とメディアのself-labelを付ける手段が無い。従来、送った返信は会話の再取得まで表示されなかった。BSKY-09の更新で、本人PDSが作成を確認した返信を会話へ即時反映するようにした。返信数0からの表示、取り込み後の重複防止、分割途中の失敗、アカウント切替はモックによる検証範囲であり、本番PDSとBluesky AppViewでの投稿は未確認。 [BSKY-09](specs/bluesky-integration/spec.md#bsky-09)

従来のBluesky入力欄では絵文字ボタンを隠しても、本文でカスタム絵文字候補が出た。共通パレットの追加に合わせ、本文候補もUnicodeに揃えた。Blueskyの各クライアントでのBluemoji描画は未確認。 [EMOJI-02](specs/emoji-tags/spec.md#emoji-02)

`@atproto/api`の`getPreferences`は、新形式の保存フィード設定がないときに`putPreferences`を呼ぶ。Nagiは設定の書き込み権限を要求していないため、通知バッジの修正に合わせて、SDKの変換結果を読み取りにだけ使うようにした。書き込みを拒否するモックでも通知を取得できることを確認した。

検証の詳細はchangeの [verification.md](changes/archive/2026-11-22-bluesky-interactions/verification.md) に記す。

Blueskyタブの未読の印は、以前は通知一覧と異なるAPIの未読総数を参照していたため、タブに表示できる未読がなくても残り得た。また、一覧で非表示の通知が先頭にある場合も、その通知の時刻まで既読にしていた。NOTIFY-07に合わせ、印と既読の上限を通知タブの表示条件に揃えた。

その後も、本番のアカウントでBlueskyタブを開いて戻ると印が戻る症状が残った。Bluesky AppViewは`seenAt > indexedAt`で既読を判定するのに、Nagiは表示した最新の通知の`indexedAt`をそのまま`seenAt`として送っていた。このため先頭の1件が未読に残っていた。atprotoの実装（`packages/bsky/src/views/index.ts`）で判定式を確かめ、送る時刻を1ミリ秒進めた。e2eのモックも同じ判定で既読を返すようにした。本番アカウントでの解消の確認は未実施。

## BlueskyのPushの確認境界

change [bluesky-push](changes/archive/2026-11-22-bluesky-push/proposal.md) で、BlueskyのPush（NOTIFY-08・09）をクライアントとAppView（別リポジトリ、Orcaのワークツリー `bsky-affirmative-bot/bluesky-push`、ブランチ `suibari/bluesky-push`）に実装した。AppViewの宛先判定と文面は単体テストで、クライアントの設定画面はモックの操作テストで確かめた。次は未確認である。

- 自作のJetstream proxyからの実際の受信と、Blueskyの全投稿・いいねを受けたときのAppViewの負荷。
- 本物のPush配信（端末への表示）と、通知を開いてBlueskyタブへ移ること。
- 公開APIでのブロック判定・表示名・本文の取得が、本番の量で詰まらないか。

設計上の制約として、Blueskyでミュートした相手からもPushが届く（2026-11-21に許容）。返信などに後から付いた成人向けのラベルは、Pushの本文の判定に反映できない。AppViewが止まっていた間の操作はPushされない。

プライバシーポリシーには、BlueskyのPushのための受信と公開APIの参照、Bluesky連携で求める権限の範囲、Blueskyのモデレーションへの通報を追記し、更新日を2026-11-21に改めた（MOD-05）。権限の範囲の記述は、change bluesky-interactionsで広げた権限に追いついていなかったため、あわせて直した。

## フィードの画像上スワイプ

change [allow-feed-swipe-on-images](changes/archive/2026-11-22-allow-feed-swipe-on-images/proposal.md) で、FEED-08のメディア除外を見直し、画像の拡大用タイル上でも横スワイプでタブ移動できるようにした（2026-11-22に合意）。従来は画像タイルがbuttonのため共通認識器で除外されており、従来仕様との不一致ではなく操作対象の変更である。横ドラッグ後は画像を誤って開かず、通常タップと縦スクロールを維持する。警告操作・動画・音声・通常の操作部品・内部スクロール・拡大ビューは保護する。

検証結果と実機での確認境界はchangeの [verification.md](changes/archive/2026-11-22-allow-feed-swipe-on-images/verification.md) に記す。

## 投稿の添付メディアを使う共有画像

[post-attachment-ogp](changes/archive/2026-11-24-post-attachment-ogp/proposal.md) で、通常投稿のスレッドURLから取得するカード画像に公開可能な添付を使うようにした。 [SEO-03](specs/seo-deployment/spec.md#seo-03)

ローカルのHTTP環境でスレッドHTMLの共有画像URLを取得し、本番AppViewの公開投稿から画像（`/api/blob/…`、WebP）と動画サムネイル（`/api/video/…/thumbnail.jpg`、JPEG）を返せることを確認した。こっそりの検証データでは、添付の取得を行わずサイト共通画像へ誘導した。個別CW、ラベル、削除、取得失敗、公開条件が変わった場合の再取得はモックテストで確認した。

本番のスレッドHTMLが新しい画像URLを指し、添付画像を返すことを確認済み。Bluesky・Xなど外部サービスの表示は未確認。外部サービスで保存済みのカードは、そのサービスの保存期間に従う。

### ブログ編集欄のカード画像と取得上限

本番の投稿OGPが1,184,358バイトのWebPを返し、別リポジトリのAppViewと共用するリンクカード取得処理で同じURLが上限の1,000,000バイトを超えて413になることを確認した。ブログ編集欄ではカードのメタデータを取得できても画像だけが欠ける。編集欄の取得経路に、Nagiの投稿OGPを1 MB以内に縮小して使う処理を追加した。 [MEDIA-06の設計](specs/media-processing/design.md#d4-リンク情報の取得失敗で執筆を止めない)

## 著者別ブログURLの配信設定

ブログ公開の設計書では `/blog/<did>` の扱いを Vercel の rewrite と記載していた。リポジトリの配信設定では redirect として定義され、移動先は `/profile/<did>`。配信設定に合わせて設計書の説明を更新した。 [BLOG-07の設計](specs/blog-publication/design.md#d5-作成と編集を1つの執筆ページにまとめる) [Vercelの配信設定](../vercel.json)

## 個別ページのNagi紹介のテスト

公開投稿詳細へNagi紹介を追加する際、ブログの紹介を記事の前に期待する単体テストが残っていた。記事とコメントの後ろに紹介を表示するブログの現行仕様に合わせてテストを更新した。 [BLOG-08](specs/blog-publication/spec.md#blog-08) [FEED-12](specs/feed-thread/spec.md#feed-12)

## Bluesky連携設定の案内

Bluesky連携設定の日本語・英語の説明に、現行のクロスポスト仕様と異なる案内が残っている。文言は [日本語辞書](../src/lib/i18n/ja.ts) と [英語辞書](../src/lib/i18n/en.ts) の `crosspostHelp` と `crosspostSplitNote` で確認した。

- 返信は対象外と案内しているが、本人のクロスポスト済み投稿に既存コピーがある場合、Blueskyへ返信を続けられる。 [BSKY-04](specs/bluesky-integration/spec.md#bsky-04)
- 長文はBlueskyで複数投稿に分割すると案内しているが、Nagiのクロスポストでは冒頭と「もっと見る」のリンクを1件投稿する。Bluesky専用の返信・引用では分割する。 [BSKY-05](specs/bluesky-integration/spec.md#bsky-05)

## OAuthセッション終了の集計境界

旧 `oauth_session_deleted` は別タブの削除通知でも記録された。過去の件数から手動ログアウトと更新拒否の内訳や影響人数は確定できない。SEO-11では、手動ログアウト・更新拒否・その他のセッション喪失を、削除が成立したタブで別のイベントとして記録する。デプロイ後も旧版を開いたままのタブから旧イベントが届き得る。新旧の集計は各イベントの定義と発生期間に従う。Chromiumでは実SDKとスタブの認可サーバー・解析送信先を使い、複数タブ、Web Locksなしの同時削除、通信障害からの復元を確認した。本番の両サービスでの集計は未確認。 [SEO-11](specs/seo-deployment/spec.md#seo-11) · [Issue #275](https://github.com/suibari/nagi_client/issues/275)

トークンの更新が一時的に失敗したあとの拒否は、同じページを開いている間に試し直した場合だけ `refresh-rejected-after-transient` に数える。更新の途中でアプリが閉じられた場合や、読み込み直した後の拒否は `refresh-rejected` に入る。OAuth診断のe2eは、試験用ページがSvelteKitの定義値を持たず、push の差し替えも古い関数名のままで、setupから失敗していた。値を補い関数名を直して、一時的な失敗（通信の失敗・503）でのタブをまたいだセッション保持と分類を実ブラウザで確認した。更新が拒否されてセッションが消えたときの再ログインの案内は、この対策（#465）では出さず、ログインし直しの案内（[AUTH-22](specs/auth-session/spec.md#auth-22)、#466）が担う。一時的な失敗のあとの拒否も同じ `invalid_grant` の削除なので、同じ案内になる。本番の認可サーバーでの、応答の消失による拒否の発生頻度は未確認。 [AUTH-23](specs/auth-session/spec.md#auth-23) · [SEO-11](specs/seo-deployment/spec.md#seo-11) · [Issue #465](https://github.com/suibari/nagi_client/issues/465)

## ログイン画面の小型端末での初期表示

導入時の設計D6には、iPhone SE相当では新規登録ボタンが初期画面に収まらないと記録されていた。Issue #272の対応で余白と入力欄の配置を見直した。登録先の選択を追加した後、320×568のChromiumのE2Eテストで、日英ともログインとアカウント作成の両ボタン全体が初期表示で下部ナビより上に収まることを確認した。直接アクセス、参加CTA経由、旧ハッシュ付きURLと、同じ欄での登録先の表示・戻る操作も確認した。実機での確認は未実施。 [AUTH-07](specs/auth-session/spec.md#auth-07) [設計D6](specs/auth-session/design.md#d6-既存アカウントと新規登録の経路を初期表示する)

## 登録計測の確認範囲

[track-signup-funnel](changes/track-signup-funnel/design.md) は登録OAuthを経たNagiプロフィール初回保存を集計する。EntrywayのOAuth結果にはAT Protocolアカウントの新規作成有無が含まれないため、既存のAT Protocolアカウントで初めてNagiプロフィールを作成した場合も、登録経路を通れば計上される。[track-signup-cta-page-type](changes/track-signup-cta-page-type/design.md) は設置ページ別の表示・クリック・認可開始・完了の比較を追加する。Umami Cloudでの実データ集計と本番Entrywayでの往復は未確認。

[track-signup-auth-path](changes/archive/2026-12-01-track-signup-auth-path/design.md) では、ハンドル入力とアカウント作成ボタンの経路で受付・OAuth開始・成功を計測し、Nagiプロフィールの初回保存が成功した場合に登録完了を送る。OAuthとUmamiをモックしたChromiumで、両経路の属性の引き継ぎ、既存プロフィール、保存失敗と競合、コールバック再訪を検証した。本番での受信確認と約2週間の件数比較は本番反映後に行う。

Issue #272の対応後、OAuthとUmamiをモックしたChromiumで、選択欄を開く操作とBluesky選択を別々に計上し、「戻る」では計上しないことを確認した。CTAの設置ページ種別は認証受付まで保持した。両経路の認可開始と連携スコープ、登録コールバックとプロフィール初回保存時の完了イベントも確認した。追加した2イベントの本番受信と、設置ページ別の件数は未確認。 [Issue #272](https://github.com/suibari/nagi_client/issues/272)

## モバイルヘッダーの参加入口と投稿ボタンの余白

[mobile-header-join-entry](changes/mobile-header-join-entry/design.md) で、スマホ幅のヘッダーの入口を「ログイン / Nagiをはじめる」の参加CTAにし、紹介の下の余白を広げた。UmamiをモックしたChromiumで、ヘッダーからのクリックと1ページ表示1回の表示を確認した。320・430px幅で、末尾での参加ボタンと投稿ボタンの隙間が56px以上あることも確かめた。iOS Safariの実機での重なりの解消と、本番でのヘッダー経由の件数は未確認。 [SEO-10](specs/seo-deployment/spec.md#seo-10) [FEED-12](specs/feed-thread/spec.md#feed-12)

## ニュース個別ページの紹介位置

オーナーの明示決定に沿って、未ログイン向けの紹介をニュース記事の前から記事の直後に移した。AppViewのモックを使ったChromiumのテストで、ニュース一覧に紹介がなく、個別ページでは記事・紹介・みんなのコメントの順で表示され、紹介の参加リンクからログイン画面を開けることを確認した。 [NEWS-05](specs/news-chronicle/spec.md#news-05)

## ブログ一覧とゼンカツのミュートの確認範囲

[apply-mutes-to-blog-and-zenkatsu](changes/archive/2026-11-28-apply-mutes-to-blog-and-zenkatsu/design.md) で、ブログ一覧とゼンカツの回答一覧にミュートを効かせ、ミュート直後にフィードを取り直すようにした（PROFILE-05）。AppView（`bsky-affirmative-bot/apps/nagi_appview`）の変更は、条件の組み立てを単体テストで確かめたが、実際のPostgreSQLでの取得は確認していない。クライアントはモックによる単体テストとChromiumのテストで確認した。閲覧者付きのブログ一覧に要るpermission setの更新は、公開（`pnpm lex:publish`）するまで反映されない。公開前も、クライアントが要求スコープに明示しているため、新しくログインしたセッションでは取得できる。

## 「もっと見る」の重なり順とフォーカス

左メニューの「もっと見る」を開くと、フィードの吹き出しがポップアップより前面に描画され、重なった場所のクリックも投稿に届いていた。メニューを開いている間の重なり順を修正した。外側をクリックして閉じたときも、UI-09のとおり「もっと見る」へフォーカスを戻す。ダークテーマのフィードにモックの投稿を表示し、重なる位置でラジオへのリンクが操作できることを Playwright で確認する。 [UI-09](specs/ui-platform/spec.md#ui-09)

## Space開催中とミュート

[reorganize-side-nav](changes/archive/2026-11-29-reorganize-side-nav/design.md) で、左メニューの「Space」に開催中を出すようにした（UI-10）。開催状況はNagi Spaceの公開API（別リポジトリ `nagi_space` のLIFE-10）から資格情報なしで真偽値だけを取るため、閲覧者のミュートは反映しない。ミュートしている人のパブリックSpaceだけが開催中のとき、Nagiには「開催中」が出るが、Nagi Spaceを開くと一覧は空になる（Nagi Space PART-09）。利用者が承知のうえで許容した制約で、解消予定は無い。APIの公開前、または問い合わせに失敗したときは「開催中」を出さない。

## アドカレの初回バッジ表示

本人の既読情報が届く前に公開日だけで未読と判定し、受け取り済みでも「もっと見る」に一時的に点が出ていた。初回の既読取得に成功してから判定するよう修正した。モックの既読応答を遅らせたChromiumのテストで再現し、修正後は受け取り済みなら点が出ず、未読なら応答後に点が出ることを確認した。 [SEASON-01](specs/seasonal-events/spec.md#season-01) [UI-09](specs/ui-platform/spec.md#ui-09)

## 非公開データの保存先（PREF-04〜07、AUTH-09）

change [move-private-data-to-pds](changes/archive/2026-12-01-move-private-data-to-pds/proposal.md) で追加した。2026-12-01時点の確認境界は次のとおり。

- 確認済み: ローカルの `@atproto/pds` 0.6.0・AppView・クライアントで、ブラウザから移行・移行後の保存・戻す・再認可後の続きを通した。
- 未確認: Spacesに未対応のPDSが `listSpaces` に返す応答の形。404・501・`MethodNotImplemented`・`XRPCNotSupported` を未対応とみなし、それ以外は「確かめられなかった」として扱う。Blueskyのホストは0.6.0前の版で動いており、ログインした利用者の実機で確かめる。
- lexicon: space typeの宣言 `com.suibari.nagi.private`、レコードのlexicon（`com.suibari.nagi.private.*`、権限者は `private.nagi.suibari.com`）、移行用のXRPCはすべて公開済み（2026-12-01）。
- AUTH-09の再認可の案内は、PDSが権限不足で書き込みを断ったときに画面上部へ出す。
- 初期実装では、移行の継続を戻り先のクエリで判断し、移行・取り込み・下書きにまたがる処理の一部で後続のセッションを取り直していた。再認可の継続と処理のアカウントを開始元に結び付け、合成アカウントで確認した。 [AUTH-09](specs/auth-session/spec.md#auth-09) [PREF-05](specs/preferences-profile/spec.md#pref-05) [POST-06](specs/post-composer/spec.md#post-06)
- 日英のプライバシーポリシーに残っていた移行前の説明（ミュート・ホームリスト・ブックマークをNagiのサーバーにだけ保存、下書き画像を保存しない、リアクションは公開レコード）と、全データ削除で本人のPDSのspaceが残る問題は、change [delete-private-space-data](changes/delete-private-space-data/proposal.md) で解消した（2026-12-09）。下の「全データ削除の対象」を参照。 [PROFILE-10](specs/preferences-profile/spec.md#profile-10) [MOD-09](specs/moderation-privacy/spec.md#mod-09)

## 全データ削除の対象（PROFILE-09・PROFILE-10）

change [delete-private-space-data](changes/delete-private-space-data/proposal.md) で、全データ削除が本人のPDSのspaceも消すようにし、削除対象の一覧 [data-deletion.md](specs/preferences-profile/data-deletion.md) と回帰テストを加えた。2026-12-09時点の確認境界は次のとおり。

- 確認済み：単体テスト（spaceを消せるかの判断、コレクションを問わない全削除、spaceが無いときと権限不足、削除後の残り、一覧と実装の突き合わせ、削除画面の処理順）。削除画面の再認可の案内と、/privacy（日英）の表示をモックで確かめた。
- 未確認：本物のPDS（`@atproto/pds` 0.6.0）で、存在しないspaceの `listRecords` が返すエラーの形（404と `*NotFound` を「消すものは無い」とみなす）、spaceのレコードだけが参照していた下書きの画像（blob）が参照を失った後に消えること、spaceの権限（`manage=create` の有無）でレコードの削除が通ること。
- AppViewのテーブルは、AppViewの `deleteAccountData` を2026-12-09に読んで一覧に書いた。このリポジトリのテストでは確かめられない。
- プライバシーポリシー第6条は、Bluesky連携とstandard.siteで作るレコードについて「Nagi上で投稿を編集・削除すると対応するレコードも追従し、設定の全データ削除でも消去されます」と書いており、Bluesky連携のレコードも消えるように読めた。オーナーの決定（2026-12-09）で、Blueskyのクロスポストなどは全データ削除でも消さないこととし、第6条・第9条（日英）と削除画面の警告をその実態に合わせた（解消済み）。 [PROFILE-09](specs/preferences-profile/spec.md#profile-09) [MOD-09](specs/moderation-privacy/spec.md#mod-09)

## 自分のPDSに置く下書きの画像（POST-13）

change [private-space-draft-images](changes/archive/2026-12-01-private-space-draft-images/design.md) で追加した。2026-12-01時点の確認境界は次のとおり。

- 確認済み: ローカルの `@atproto/pds` 0.6.0・AppView・クライアントで、下書きの画像とALT・CWの保存と復元を通した。
- 未実施: 本番のlexicon再公開（`private/draft.json` に画像とサムネイルを足した版）。マージ時にAppViewのdeploy.shが行う。
- 保存先をNagiに戻すと、下書きの画像は戻らない（AppViewの下書きは画像を持てない）。
- こっそり投稿は自分のPDSに置かない（見送り。理由はchangeのdesign.md）。

## ミュートの適用漏れと通報の措置（#299）

change [fix-mute-coverage](changes/archive/2026-12-03-fix-mute-coverage/proposal.md)・[limit-emoji-moderation-to-suggestions](changes/archive/2026-12-03-limit-emoji-moderation-to-suggestions/proposal.md)・[add-report-actions](changes/archive/2026-12-03-add-report-actions/proposal.md) で追加した。2026-12-03時点の確認境界は次のとおり。

- 確認済み: AppViewの結合テスト（使い捨てのローカルDB）とクライアントのユニットテスト・E2E（モックのAppView）。
- 未確認: 本番のAppView・lexiconの公開・Discordへの実際の投稿とボタンの押下。iOSの長押しで絵文字のメニューが開くこと。
- 実施済み: 本番での `emoji:restore-moderated`（過去にrejectで消えた絵文字の取り直しとlegacyの再判定）。2026-12-12にlegacy 683件で `--apply` した。実行前はlegacyが他の利用者の候補から外れ、判定導入前の絵文字が候補から消えたように見えていた。実行後、Nagi利用者のPDSにあって公開の `searchEmojis` に出ない絵文字は688件から5件に減った。残りのうち3件は、カスタム絵文字の初期実装（2026-07-21〜07-30）が `fallbackText` に `:名前:` を書いたもので、lexiconの上限（1書記素）を超えるため、AppViewもクライアントも準拠しないレコードとして取り込まない。同日、同名の後継がある2件を削除し、残る1件は `fallbackText` を外して書き直した。
- 本人の非表示（MOD-06）は、change [treat-report-hides-as-mutes](changes/archive/2026-12-03-treat-report-hides-as-mutes/proposal.md) でミュートの種類にし、保存先に従うようにした。自分のPDSへ移した人の書き込み・取り込みは単体テストで確かめ、本物のPDSでは確かめていない。プライバシーポリシーのミュート設定の説明（日英）は、change [delete-private-space-data](changes/delete-private-space-data/proposal.md) で移行後の保存先に揃えた。 [MOD-06](specs/moderation-privacy/spec.md#mod-06)
- 全体非表示にした絵文字の画像は、配信を止めてもCDNに残ったものは消えない。 [API-19](specs/appview-protocol/spec.md#api-19)
- 作者単位の措置を全体非表示に改めた（change [unify-emoji-moderation](changes/archive/2026-12-04-unify-emoji-moderation/proposal.md)）が、AppViewは未反映（本番に既存の `emoji_author` の記録は無いことを2026-12-04に確認済み）。反映までは、作者単位の措置は本人以外の候補から外すだけで、照会（API-21）も使えない。 [API-20](specs/appview-protocol/spec.md#api-20)
- 通報して非表示にした絵文字・全体非表示の絵文字のリアクション通知は、クライアントの一覧からは除くが、未読の印はAppViewが数えるため、それだけが未読のときも印が付く。通知画面を開けば除いた分も既読になる（change [hide-reported-emojis](changes/archive/2026-12-04-hide-reported-emojis/proposal.md)）。 [MOD-06](specs/moderation-privacy/spec.md#mod-06)
- プライバシーポリシー（第7節）は端末に保存する情報が「ログアウトで消去される」と書くが、お気に入りなどの同期データの端末キャッシュと、通報して非表示にした絵文字の控え（change [hide-reported-emojis](changes/archive/2026-12-04-hide-reported-emojis/proposal.md)）、全体非表示の絵文字の照会の控え（change [unify-emoji-moderation](changes/archive/2026-12-04-unify-emoji-moderation/proposal.md)）はアカウントごとのキーで残り、ログアウトでは消さない（全データ削除では消す）。説明とどちらに揃えるかは未決定。 [MOD-05](specs/moderation-privacy/spec.md#mod-05)

ミュート一覧・絵文字の控え・通報後のミュート保存を、操作を始めたOAuthセッションに限定した。同じDIDの別セッションと取得順の確認には合成データを使用し、実際のOAuth再認可を伴う確認は未実施。 [PROFILE-07](specs/preferences-profile/spec.md#profile-07) [MOD-06](specs/moderation-privacy/spec.md#mod-06)

## ふりかえり・初凪の確認境界

change [add-yearly-wrapped](changes/archive/2026-12-03-add-yearly-wrapped/proposal.md) と [add-hatsunagi-omikuji](changes/archive/2026-12-03-add-hatsunagi-omikuji/proposal.md) で、クライアントとAppView（別リポジトリ、bsky-affirmative-bot）を実装した（[SEASON-04](specs/seasonal-events/spec.md#season-04)〜[SEASON-12](specs/seasonal-events/spec.md#season-12)）。2026-12-03時点で確認できた範囲と、できていない範囲を分けて記録する。

- 確認済み：AppViewの集計・シェア・おみくじの引く／結ぶ／控えの照合を使い捨てのPostgresで検証した。ローカルのAppViewでふりかえりの取得・シェア・取り消し・既読と、期間外のおみくじが閉じていることをHTTPで確かめた。本番DBを読み取り専用で使い、実データで集計と総評の生成を試した。画面と共有画像は開発用デモページと、AppViewの応答を差し替えた画像生成で確かめた。
- 未確認：本番への反映（新しい3テーブルの作成、lexiconとpermission setの公開、AppView・botたん・クライアントのデプロイ）。実際のPDSへのおみくじの控えの書き込みと取り込み、古いセッションでの再認可の案内、期間中（12月26日・1月1日）の実機での表示。
- 紙の写し（2026-12-25、bot-tan-core issue #439、[SEASON-09](specs/seasonal-events/spec.md#season-09)）：結ぶときの写しと、後から付いた解説の書き足し、同じ紙では書かないこと、消したあと・結ぶ前・プレビューでは書かないことは、PDSとAppViewをモックした単体テストとChromiumのE2Eで確かめた。実際のPDSへの書き込みと、更新したレコードのAppViewでの取り込みは、初凪が始まる前で本番では引けないため未確認である。
- 期間の判定は実時刻に依存するため、期間中の画面の確認は開発用デモページ（`/dev/wrapped`・`/dev/hatsunagi`）で行う。
- 共有画像の応答は共有キャッシュの有効期間を300秒、再検証中に旧応答を使える期間を600秒に設定している。AppViewの取り消し・削除反映後も、この配信設定で旧画像が残り得る。SEASON-07・SEASON-12の公開停止に対して許容する時間は未確定で、本番のキャッシュ保持時間は確認していない。

## ふりかえりの「よく関わった人」と日記の「関わった人」

change [add-wrapped-circle](changes/archive/2026-12-04-add-wrapped-circle/proposal.md) で、ふりかえりに本人だけの「よく関わった人」を加えた（[SEASON-05](specs/seasonal-events/spec.md#season-05)）。2026-12-04時点の確認境界と、日記との違いは次のとおり。

- 確認済み：AppViewの集計（こっそりの除外を含む）とミュートの除外を使い捨てのPostgresで検証した。AppViewの開発用DBを読み取りだけで集計し、開発用デモページ（`/dev/wrapped`）で表示とホバー、シェアした画面に出ないことを確かめた。
- 未確認：本番への反映（lexiconの公開、AppView・botたん・クライアントのデプロイ）と、12月26日の本番の集計での表示。
- 日記の「関わった人」（AppViewの `getDiaries` が返す `involvedActors`）は、本人からのリアクション・返信・引用を数える点でふりかえりと同じだが、相手の投稿がこっそり投稿でも数えている。ふりかえりはこっそりの作者を出さないため外している。日記の数え方は日記の仕様（[diary-trilines](specs/diary-trilines/spec.md)）に要件が無く、型のコメントにだけ書かれている。どちらに揃えるかは未決定。

## 季節イベントのシェアを持ち主だけにする（SEASON-14）

2027-01-01、change [limit-event-share-to-owner](changes/limit-event-share-to-owner/proposal.md)（issue #576）で変えた。応答をモックしたChromiumのE2Eで、持ち主・ほかの人・ゲスト・結ぶ前の表示と、シェアの文・リンクを確かめた。

- 結んだ直後、AppViewがレコードを取り込むまで（ふつう数秒）は、「自分のおみくじを見る」で開いた紙にシェアの操作が出ない。公開URLがまだ開けないためで、取り込まれたあとに開き直すと出る。 [SEASON-12](specs/seasonal-events/spec.md#season-12)
- 未確認：本番のAppViewとOAuthのセッションでの表示、実機のSafariでの画像の保存、実際のX・Blueskyの投稿画面。

## シェアの操作の対象外

change [unify-share-actions](changes/unify-share-actions/proposal.md) で、季節イベントと名刺のシェアの操作を共通の4つにそろえた（[UI-13](specs/ui-platform/spec.md#ui-13)）。2026-12-08時点で、次の箇所はオーナーの判断で対象外とした。

- ニュースカード（一覧・個別ページのカード・右サイドバー）：端末の共有シートを使い、無ければ元記事のURLをコピーする（[NEWS-03](specs/news-chronicle/spec.md#news-03)）。2026-12-10に個別ページへNagiのニュースページを共有するシェアの操作を加えた（[NEWS-12](specs/news-chronicle/spec.md#news-12)）が、カード内のボタンは変えていない。個別ページでは2つの共有が並ぶ。
- ラジオ（ブース・棚）：端末の共有シートを使い、無ければ曲の外部URLをコピーする（[RADIO-04](specs/radio/spec.md#radio-04)）。曲ごとのNagiの公開ページが無い。

確認済み：4つの操作の並び、BlueskyとXの投稿画面のURL、未ログインでのログイン案内、名刺のリンクのコピーをChromiumのE2Eで確認した。ブログ・ニュースのシェア、スレッドにシェアを出さないこと、ポストのメニューのURLのコピーも、change [add-page-share-and-post-url-copy](changes/add-page-share-and-post-url-copy/proposal.md) でChromiumのE2Eを追加して確認した。計測は単体テストで送信項目と送信条件を確認した。未確認：本番のUmamiでの `share_click` の受信と、実際のX・Blueskyの投稿画面での表示。

change [add-bot-now-image-share](changes/add-bot-now-image-share/proposal.md) で、いまのbotたんの画像（[UI-18](specs/ui-platform/spec.md#ui-18)）は4つの操作ではなく「Nagiに投稿」と「画像を保存」を使う例外とした（UI-13に明記）。リンクのシェアではないため、ニュース・ラジオのような未決定の対象外とは扱いが異なる。Bluesky・Xへ画像を直接渡す手段は無く、保存した画像を各サービスで添付し直す必要がある。

確認済み：画像の寸法とファイル名、ダイアログの操作の並び、保存のダウンロード、ゲストのログイン案内、ログイン中に画像と初期文面つきで投稿欄が開き文面を編集できること、投稿範囲がこっそりで書きかけが無いときにフィードへ切り替えて添付することをChromiumのE2Eで、計測の許可値を単体テストで確認した。未確認：こっそりで書きかけがあるときの案内のE2E、実際の投稿（PDSへのアップロード）、本番のUmamiでの `bot_now` の受信。

## フィードの既読のアカウント分離

フィードの既読（未読の印の基準）は端末とタブの組ごとに1つで、アカウントで分けていなかった。1台で複数のアカウントを使うと、あるアカウントで読んだ分が別のアカウントの既読になり、サインアウト中に読んだグローバルもサインイン後の既読に混ざっていた。全データ削除でもフィードの既読は端末に残っていた。change [scope-feed-read-by-account](changes/archive/2026-12-08-scope-feed-read-by-account/proposal.md) でアカウント（またはguest）ごとに分け、分ける前の共通の既読は捨て、全データ削除で消すようにした（[UNREAD-02](specs/notifications-unread/spec.md#unread-02)）。

- 確認済み：単体テスト（キーの分離、共通の既読の破棄、全データ削除と残った参照からの書き戻し防止）と、Chromiumのe2e（開発用ページでAからBへ切り替え、Bの未読の印がB自身の既読で付くこと、共通の既読が使われず消えること）。
- 未確認：本番のOAuthセッションでの実際のアカウント切り替え。

## 前回の続きから読む（FEED-13・FEED-14）

change [resume-feed-reading](changes/archive/2026-12-08-resume-feed-reading/proposal.md) で、ホーム・グローバル・タグのタブの既読を、取得ではなく表示したカードで進めるようにした。「ここまで読んだ」の区切り線と「前回の続きへ」も加えた。当初は見たカードの並びを「読んだ範囲」として保存していたが、change [anchor-feed-read-point](changes/anchor-feed-read-point/proposal.md) で「最新の既読の1点」に統一した。

- 確認済み：単体テスト（1点の保存・前にしか進まないこと・別タブとの突き合わせ・読んだ範囲と単一の位置からの引き継ぎ、境目からつながって見た分だけ進めること、読み直しで足されたカード、自分の投稿を新着にしないこと、続きの取得と10ページの上限）。Chromiumのe2e（区切り線の位置、境目が見えているときにボタンを一瞬も出さないこと、前回の続きへの移動と4ページ目の取得、読み直しで上に足されたカードを既読にしないこと、以前の形式の読み残しを案内しないこと、先頭だけ見て閉じたときに境目が残ること、PC幅・スマホ幅で移動後に線が見えている範囲の下の方にあること）。
- 修正（2026-12-09、issue #355、change [fix-feed-read-divider](changes/fix-feed-read-divider/proposal.md)）：区切り線を未読から既読への境目すべてに出していたため、途中まで読んだあとに新着が届くと「ここまで読んだ」が2本出て、「前回の続きへ」の移動先には線がなかった。線を1本にした。このときの「読み残しの始まりに線を置く」決定は、change anchor-feed-read-point で置き換えた。
- 修正（2026-12-09、issue #363、change [anchor-feed-read-point](changes/anchor-feed-read-point/proposal.md)）：読んだ範囲の間の読み残しを「前回の続き」として案内していたため、新着を読み切っても、また飛んで上へ読み戻っても、下の読み残しを全部表示しない限りリロードで「前回の続きへ」が復活した。スマホ幅では、移動直後の線が上部ヘッダーの下に隠れていた。既読を1点に統一し、境目からつながって見た分だけ進め、境目へ移ったときは線を見えている範囲の下の方に出す。新しいモデルを前提としたe2eで症状を再現してから直した。
- 未確認：iOSのSafariとPWAの実機での、表示の検出と続きへの移動。本番のフィード画面ではヘッダーの下にタブが追従するが、e2eの開発用ページにはタブが無い。追従する帯を差し込んだ一時的な確認だけで見ている。
- 30秒ごとの読み直しは1ページ分しか足さないので、それを超えて溜まった新着は取得されない。間の新着が読み込まれないと境目までつながらず、1点は進まない。下へ読み進めて境目とつながれば進む。
- 修正（2026-12-19、issue #450、change [jump-to-feed-read-point](changes/jump-to-feed-read-point/proposal.md)）：境目を先頭から最大10ページ（約110枚）まで探していたため、新着がそれを超えると「前回の続きまで読み込めませんでした」が押すたびに出た。1点は進まず、閉じる手段も無かったので、ボタンが消えなかった。旧FEED-14の「最大10ページまで取得し、見つからなければ止めて伝える」を取り消し、AppViewの位置からの取得（API-30）で保存位置へ1往復で移るようにした。移った区間と先頭の区間のあいだの読み込み、あいだを越えない1点、案内の閉じるボタン、失敗時の「もう一度」「読み込めたところへ移動」「閉じる」を加えた。
  - 確認済み：AppViewの使い捨てPostgresでの統合テスト（ホーム・グローバル・ミュートのあるグローバル・タグのすべての位置で、通常の取得と同じ並びと除外になること、継続カーソル、trailingの続き、ミリ秒の境界、不正な指定の400、`since` なしの応答が変わらないこと）。クライアントの単体テスト（1000枚相当でも1往復、あいだのつなぎと重複の除去、あいだを越えない1点、つながった後の前進、閉じる・失敗時の1点、無限スクロールの取得中に待つこと、空の応答、古いAppView）。Chromiumのe2e（1010枚の新着で1往復の移動、閉じた後のリロード、失敗の出口とリロード、失敗の後に手で境目まで読んだときの表示、上へ読んであいだがつながること。PC幅とスマホ幅375px）。
  - 未確認：iOSのSafariとPWAの実機での、あいだを読み込んだときのスクロールの保ち方。本番のAppViewでの応答時間。
  - 同じミリ秒に複数のカードがあると、その中の並びはSQL（マイクロ秒）と会話の代表の整列（ミリ秒とuri）で異なり得る。通常の降順取得でも同じで、`cursor` の続きでは同じミリ秒の古い側の行を飛ばすことがある（AppView側の既存の性質。この変更では直していない）。
  - AppViewを先に出す必要がある。`since` を知らない版では応答に `trailing` が無く、クライアントは失敗の出口を出す。
- 修正（2026-12-19、issue #452）：「前回の続きへ」で移った後、先頭へ戻ると下へ戻された。あいだの読み込みで、すぐ下のカードの位置を取得の前に測り、応答の後にその差だけスクロールしていたため、待つあいだに利用者が動いた距離ごと戻していた。FEED-29の「見ているカードの位置を動かさない」に反していたので、仕様どおりに直した（changeなし）。
  - 確認済み：Chromiumのe2e（応答を遅らせ、移った後に scrollTo とホイールで先頭へ、また途中まで上り、時間をおいても位置が変わらないこと。上へ読むときにカードの位置を保つこと。PC幅1280pxとスマホ幅390px）。修正前は先頭・途中の6件が失敗することを確かめた。
  - 未確認：iOSのSafariとPWAの実機。慣性スクロール中に位置を合わせたときの見え方。
- 修正（2026-12-19、change [complete-feed-continue-at-top](changes/complete-feed-continue-at-top/proposal.md)）：「前回の続きへ」で移って先頭へ戻っても、リロードや新しく開き直したときにボタンが戻った。ボタンは表示中の印で消え、次に開いたときの案内は保存した1点で決まっていたが、1点は境目からつながって見た分しか進まず、あいだがある間は先頭の区間を見ても進まなかったためである。e2eで再現した（新着1010枚、移った直後に先頭へ一気に戻ると1点は14のまま。リロードと同じURLへの移動ではボタンが出て、画面内のタブの切り替え・同じページでの戻り・ブラウザのタブの切り替えでは出なかった）。案内の状態を遷移表（FEED-14）で定め、到達の後に先頭へ戻ったら完了として1点を先頭まで進める（案B）。失敗の後の「閉じる」も完了にした。
  - 確認済み：単体テスト（遷移表の各行、完了後に新しい投稿が届いたときの新しい基準）。Chromiumのe2e（通しの8件：先頭まで読む、一気に戻る〈scrollTo・ホイール〉、タブの切り替えで状態を保つ、先頭付近だけ見る、閉じる、失敗の後の閉じる・移動、あいだがつながる前後で先頭へ戻る〈応答を遅らせて位置を奪わないことも〉、完了後の新着。PC幅とスマホ幅）。修正前のコードでは、このうち11件が失敗することを確かめた。
  - 未確認：iOSのSafariとPWAの実機で、慣性スクロールで先頭へ戻ったときに完了になるか。本番の `/feed` の画面内のタブ（e2eは開発用ページのタブの切り替えで代用）。タブごとのキャッシュから外れたとき（9つ目のタブ、ミュートやホームのリストの変更、アカウントの切り替え）にボタンが戻る経路は、コードで追っただけでe2eでは確かめていない（修正後は1点で決まるので、完了していれば出ない）。
  - タブを切り替えて戻った直後に先頭が見えていても、いったん先頭から離れてまた戻るまで完了にならない。そのまま閉じると次も案内が出る。

## 未読の線が表示されていなかった

テーマの更新（コミット `ecc659e`）で `--shadow-card` が `none` になり、`inset 3px 0 0 var(--accent), var(--shadow-card)` と書いていた未読の線が、通知・フィード・右サイドバーのニュース・ラジオの枠で無効になっていた。change [unify-unread-accent-bar](changes/archive/2026-12-08-unify-unread-accent-bar/proposal.md) で値を見えない影に変え、線の指定を1か所にまとめた。線を出すのは通知とニュース一覧のカードだけにした（[NOTIFY-11](specs/notifications-unread/spec.md#notify-11)）。

- 確認済み：Chromiumのe2eで、未読の通知とニュース一覧の未読のカードに線が出ること、既読の通知・フィードのカード・ラジオの枠に出ないこと。
- 未確認：右サイドバーのニュースの見た目（線のクラスを外しただけで、e2eは無い）。
- 通知の線は `.card` の角丸に沿って上下端が曲がり、左カッコ形に見えていた（issue #341）。change [straighten-unread-accent-bar](changes/archive/2026-12-09-straighten-unread-accent-bar/proposal.md) で角丸を外し、ニュース一覧と同じまっすぐな1本にした。ライト・ダークの既定配色で、通知（Nagiのタブ）とニュース一覧の線をChromiumのスクリーンショットで確認した。e2eは未読の通知とニュース一覧のカードの角丸が0であることを確かめる。
- 未確認：既定以外の配色での見え方と、Blueskyのタブのスクリーンショット（同じ指定を使う）。

## リンクカードからのニュース追加の確認境界

change [add-news-from-link-card](changes/archive/2026-12-09-add-news-from-link-card/proposal.md) で、投稿欄のリンクカードから本人が選んでニュースを追加し、その引用投稿にできるようにした（[NEWS-06](specs/news-chronicle/spec.md#news-06)〜[NEWS-08](specs/news-chronicle/spec.md#news-08)）。2026-12-09時点の確認境界は次のとおり。

- 確認済み：切り替えの表示、送信時の作成・受付・引用、追加済みの記事の既存ニュースの引用、上限でのリンクカードへの戻り、投稿だけ失敗したときの再送信、Bluesky側のリンク先を、AppViewとPDSをモックしたChromiumのE2Eで確かめた。状態の遷移は単体テストで確かめた。AppView（別リポジトリ）の `duplicate_news` に既存ニュースの参照を添える変更は、AppViewの単体テストで応答の形を確かめた。
- 未確認：本番のAppViewとPDSでの往復と、AppViewのデプロイ前にクライアントだけが先に出た場合の本番での表示（古いAppViewは既存ニュースの参照を返さず、追加済みであることを示して切り替えをオフに戻す想定）。
- ニュースの追加にはOAuthでの `com.suibari.nagi.news` への書き込み権限が要る。投稿欄では送信前に権限を確かめず、プレビューや送信が権限不足で失敗したときに再認可を案内する。

## ブログの棚と記事末尾の導線の確認境界

change [add-blog-shelves](changes/add-blog-shelves/proposal.md) で、ブログ一覧を棚・著者チップ・タグ・2カラムのカードに改め、記事の末尾に前後・同じテーマ・同じ著者の導線を加えた（[BLOG-08](specs/blog-publication/spec.md#blog-08)）。2026-12-09時点の確認境界は次のとおり。

- AppView（別リポジトリ）の `listIndexableBlogs` が `author.avatar` と `tags` を返す変更は別PRで実装中で、このクライアントの変更時点では未デプロイ。返らない間はアバターを出さず、タグは各 document から補う。AppViewが tags を返すまでは、プリレンダが記事数ぶん document を読む。ブラウザ内の遷移で一覧を開いた直後は、取り直しが済むまで棚と一覧が空になる。
- 確認済み：棚の生成・絞り込み・記事末尾の導線の選び方を単体テストで、一覧の棚・著者チップ・タグの併用・2カラムと1カラム・記事末尾の前後と同じ著者を、AppViewとPDSをモックしたChromiumのE2Eで確かめた。375px・900px・1280px幅のスクリーンショットで配置を確認した。
- 未確認：本番のAppViewの応答とプリレンダでの静的HTML。
- change [dedupe-blog-shelves](changes/dedupe-blog-shelves/proposal.md) で、棚同士で記事を重複させないようにした（[#348](https://github.com/suibari/nagi_client/issues/348)）。棚の選び方は単体テストで確かめ、2026-12-09に本番のAppViewの公開データを開発サーバー経由で読み、PC幅（1280px）とスマホ幅（375px）のライト・ダークで一覧の棚を確認した。見出しの記事数は当初棚に並ぶ記事の数としたが、オーナー判断の変更により change [count-shelves-by-tag-total](changes/count-shelves-by-tag-total/proposal.md) でタグの総数に戻した（[#357](https://github.com/suibari/nagi_client/issues/357)）。そのため見出しの記事数が並ぶカードの数より多いことがある。単体テストの期待値を合わせ、本番のAppViewの公開データで棚の見出しを確認した。
- change [keep-blog-shelves-while-filtering](changes/keep-blog-shelves-while-filtering/proposal.md) で、絞り込み中も棚・著者チップ・タグの一覧を残し、新着一覧だけを入れ替えるようにした（[#361](https://github.com/suibari/nagi_client/issues/361)）。棚が絞り込みで変わらないこと、チップでスクロール位置を保つこと、外からのリンクが「新着」の見出しを開くことをE2Eで確かめ、2026-12-09に本番のAppViewの公開データを開発サーバー経由で読み、絞り込み前と著者・タグでの絞り込み中をPC幅（1280px）・スマホ幅（375px）のライト・ダークで確認した。

## ニュースの日付別ページと小型カードの確認境界

change [add-news-day-archive](changes/add-news-day-archive/proposal.md) で、JSTの日付別ページ、一覧の小型カード、今日のおすすめ、詳細ページの回遊を加えた（[NEWS-01](specs/news-chronicle/spec.md#news-01)・[NEWS-09](specs/news-chronicle/spec.md#news-09)〜[NEWS-11](specs/news-chronicle/spec.md#news-11)）。2026-12-09時点の確認境界は次のとおり。

- 再現確認：issue #344 の「スクロールでの追加読み込みが確認できない」は、本番の /news（PC幅・スマホ幅、「すべて」とカテゴリタブ）で再現しなかった。続きのページは読み込まれ、「すべて」はAppViewの14日の窓で止まる。クライアントの無限スクロールは変えていない。
- AppViewの日付指定API（`com.suibari.nagi.getNewsByDay`）は別リポジトリで実装中で、2026-12-09時点の本番には無い（`not_found` を返す）。デプロイされるまで、本番の日付別ページは読み込みに失敗した表示になる。
- 契約は `date`（JSTの暦日、YYYY-MM-DD）・`lang`・任意の `category` と、`getPositiveNews` と同じ `{ items, botActor }` の応答を想定した。`category` にはカテゴリタブのID（`entertainment`・`animals`・`food`・`travel`・`sports`・`technology`）を渡す。AppView側のカテゴリの判定方法（一覧のカテゴリタブは `searchNews` の語で絞っている）と、値の対応は未確認。
- 確認済み：JSTの日付計算と今日のおすすめの選定は単体テスト、一覧の小型カード・今日のおすすめ・日付見出しと末尾のリンク・日付別ページ（カテゴリの引き継ぎ・今日・ニュースの無い日・失敗と再試行・未来の日付・既読を進めないこと・noindex）・詳細ページの↗印と日付のリンクは、AppViewをモックしたChromiumのE2Eで確かめた。PC幅（1280px）とスマホ幅（390px）の表示はスクリーンショットで確認した。
- 未確認：本番のAppViewでの日付別ページの表示と、カテゴリタブの一覧（関連度順の検索を日付順に並べ直したもの）で続きを読み込んだときに新しい記事が途中へ差し込まれる見え方。
- change [add-news-today-thumbnail](changes/add-news-today-thumbnail/proposal.md) で、今日のおすすめ枠にだけサムネイルを出すようにした（[NEWS-11](specs/news-chronicle/spec.md#news-11)、[#351](https://github.com/suibari/nagi_client/issues/351)）。画像あり（詳細ページへのリンク・↗なし・小型カードには出ないこと）、画像なし、読み込み失敗の3通りをAppViewと画像をモックしたChromiumのE2Eで確かめた。2026-12-09に本番のAppViewの公開データを開発サーバー経由で読み、PC幅（1280px）とスマホ幅（375px）のライト・ダークで枠の表示を確認した。

## 一覧の縮小版表示の確認境界（MEDIA-07）

change [add-blob-thumbnails](changes/add-blob-thumbnails/proposal.md) で、ブログカードのカバーとアバターをBlueskyのCDNの縮小版で読み、取得できない画像だけ原寸に戻すようにした（[MEDIA-07](specs/media-processing/spec.md#media-07)）。2026-12-09時点の確認境界は次のとおり。

- 確認済み：本番のブログ一覧に載る全記事のカバーと著者アバター（BlueskyホストのPDS）、Nagi PDS（`pds.nagi.nexus`）上のbot-tanの記事カバー・投稿画像・アバターが、CDNから200で取れることをHTTPで確かめた。本番のAppViewにつないだ開発サーバーで、1件のカバーのCDN応答を502にし、その画像だけが `/api/blob` の原寸に切り替わり、他はCDNのままであることをブラウザで確かめた。CDNの失敗と原寸への切り替えはAppViewとPDSをモックしたChromiumのE2Eでも確かめた。
- 未確認：CDNが実際に配信を拒むblob（Blueskyのモデレーションで止められたもの、CDNから届かないPDSのもの）での本番の切り替え。2026-12-09時点で該当するカバーは見つからなかった。
- 2026-12-21に縮小版の形式をJPEGからWebPに変えた。本番のブログ一覧のカバー24枚と著者アバター4件（2プリセット）が、CDNから `image/webp` で返ることをHTTPで確かめた。未確認：アニメーションGIF・WebPを元にした縮小版が動くか止まるか。
- 既存の不具合（今回は対象外）：`onerror`・`onload` 属性や `use:` を付けた他の `<img>`（`LinkCard`、`AdventCard`、`BluemojiMedia`、`AffirmationCard` など）は、SSRが出力するインラインハンドラ（`onerror="this.__e=event"`）が本番のCSPで止められ、コンソールにCSP違反が出る。hydration前に起きた読み込み失敗はそれらの部品のハンドラに届かない。今回の2部品はattachmentに替えて避けた。

## Blueskyからの引き継ぎの確認境界（DIARY-09〜11、PROFILE-11・12、API-22〜24）

change [bridge-from-bluesky](changes/bridge-from-bluesky/proposal.md) で、本人が選んだときだけBlueskyの過去投稿から感情グラフの初期表示を作り、Bluesky のフォローをホームリストへ一度きりで取り込む導線を加えた（[#365](https://github.com/suibari/nagi_client/issues/365)）。2026-12-09時点の確認境界は次のとおり。

- サーバー側の実装：感情グラフの4つのAPI（`startBlueskyMoodImport`・`getBlueskyMoodImport`・`cancelBlueskyMoodImport`・`deleteBlueskyMoodImport`）、採点ジョブ、`getDiaries` の `blueskyMoods`、permission setへの追加は bot-tan-core#291（2026-12-09時点でレビュー中）にあり、クライアントはそのlexiconに合わせた。デプロイされるまで、本番では感情グラフの引き継ぎが「準備中」と表示される。
- 解消（2026-12-16に確認）：Nagi利用者の照会 `com.suibari.nagi.getProfiles`（API-24）は、AppViewのmainに2026-12-09に入り、permission setの定義にも加わった。本番の公開エンドポイントが200を返すことを確かめた。
- 確認済み：候補の選定（除外・順序・残り枠）、取り込みの途中失敗、由来の判定・期間・元投稿のURL・別配列の混ぜ方、状態ごとの開始可否と始め直しの時刻、エラーの分類、案内の端末記録は単体テスト、案内とチュートリアルの順序・既定で選ばれないこと・設定の状態・止める・取消・始め直しの待ち・開始の拒否理由・AppView未対応の表示・照会未対応の表示・フォローの取り込み・グラフの描き分けは、#291の応答形に合わせてAppViewとPDSをモックしたChromiumのE2Eで確かめた。
- 未確認：本番のAppViewとの往復（#291を含むAppViewとの実接続）、採点にかかる時間、5,000件を超えるフォローを持つ利用者の読み込み時間、古いセッションでの再認可の往復。

## ホームで見る人の案内の確認境界（FEED-01・FEED-26、PROFILE-03・PROFILE-12・PROFILE-20）

change [improve-home-list-guidance](changes/improve-home-list-guidance/proposal.md)（[#398](https://github.com/suibari/nagi_client/issues/398)）。2026-12-16時点の確認境界は次のとおり。

- 確認済み：新しく始めた人のタブの保存条件、案内の条件、一覧の保持、429の待ちは単体テスト、案内からの取り込みとホームへの反映、権限不足の案内、チュートリアルの開き直しは、AppViewとPDSをモックしたChromiumのE2Eで確かめた。
- 未確認：issueで報告された「ホームで見る人の一覧を読み込めません」「フォローを読み込めませんでした」は再現しておらず、本番での原因は特定していない。コードから分かる起こりうる原因は、1人1分60回の枠を超えた429と、`getProfiles` の権限を持たない古いセッションの2つで、どちらも今回対処した。後者は、以前は権限不足でも「読み込めませんでした」と表示していた。

## 初週の案内の確認境界（PROFILE-03・PROFILE-21）

change [add-first-week-journey](changes/add-first-week-journey/proposal.md)（[#414](https://github.com/suibari/nagi_client/issues/414)）で追加し、change [reorder-first-week-journey](changes/reorder-first-week-journey/proposal.md)（[#429](https://github.com/suibari/nagi_client/issues/429)）で並びを組み替えた。2026-12-18時点の確認境界は次のとおり。

- 確認済み：項目の並び、旧記録の読み替え（以前のホーム画面への追加の使用記録を捨てることを含む）、日の数え方と日ごとの案内、閉じた日・使った案内・登録日の無い記録の扱い、Blueskyのタブの有無とタブ構成が分かる前の扱いは単体テスト、ポストの項目の公開範囲の説明とクロスポストの設定へのリンク、モーダルからカードを引いて戻る流れ（AppViewの応答をモック）、3行日記のタブで開くこと、感情グラフへの移動、書いていない人に3行日記・感情グラフが出ないこと、6〜7日目のタブカスタムの案内からタブの設定へ移ること、Blueskyのタブを持つ人に出ないこと、8〜9日目のゼンカツの案内から本編へ移ること、10日目以降に出ないこと、375pxでの横スクロールの無さは、ChromiumのE2Eで確かめた。
- 未確認：本番のAppViewで記念日の日にチュートリアルから押したときの受け取り、端末の時計がずれている場合の日の数え方、本番で設定の同期が遅いときのタブカスタムの案内の出方（同期を待つ前に出ないことは単体テストで確認）。別の端末で昨日以前にゼンカツを遊んだだけの人には、ゼンカツの案内が出ることがある（遊んだ履歴を返すAPIが無いため）。記録は端末ごとなので、別の端末で書いた人には3行日記と感情グラフの案内が出ない（仕様どおりの制約）。ゼンカツのおためし手札（CARD-11）は最初にカードを引いた日（JST 4:00境界）で数えるので、8〜9日目のゼンカツの案内のときにおためしの期間が1日ほど先に切れていることがある。

## 範囲のバッジ（FEED-18・BSKY-18・API-26）

change [unify-scope-badges](changes/archive/2026-12-08-unify-scope-badges/proposal.md) で追加した。2026-12-08時点の確認境界は次のとおり。

- 確認済み：クライアントのバッジの判定と、こっそりのバッジの表示を単体テストで、AppViewの `crossposted` の返し方を単体テストで確かめた。
- 未実施：AppView（bsky-affirmative-bot、ブランチ `suibari/unify-scope-badges`）の本番への反映。反映までは、他の人にはクロスポストのバッジが出ない（変更前と同じ）。実際のAppViewにつないだ画面での確認。
- 未確認：NagiからBlueskyのコピーを消したとき（BSKY-10）に、Nagi投稿のコピーへの参照も外れるか。外れなければ、消した後も他の人にはバッジが出る。Bluesky側で直接コピーを消した場合は、AppViewが知る手段が無いため、他の人にはバッジが残る。本人の端末は、消えたと分かった時点でバッジを外す。 [BSKY-18](specs/bluesky-integration/spec.md#bsky-18) [API-26](specs/appview-protocol/spec.md#api-26)

## アドカレの表示できなくなった人のカード（SEASON-15・16）

change [hide-unavailable-advent-cards](changes/archive/2026-12-13-hide-unavailable-advent-cards/proposal.md) で追加した。2026-12-13時点の確認境界は次のとおり。

- 確認済み：AppViewの `unavailableDays` の返し方（全データ削除で行が無い、停止・凍結、戻ったら表示、ミュートとの重なり）と、全データ削除でのカードの抜け殻・公開前のカードの選び直し・既読と見送りの記録の削除は、AppViewのPostgresのテストで確かめた。手動適用用のSQLは開発用DBでロールバック前提で流して確かめた。クライアントの無地の飾り・案内・アバターの読み込み失敗時の頭文字は、開発用ページのChromiumのE2Eで確かめた。
- 未実施：AppView（bsky-affirmative-bot、ブランチ `suibari/advent-withdrawn`）の本番への反映と、`nagi.advent_cards` のスキーマの反映。反映までは、退会した人のカードは今までどおり控えで表示される。すでに全データ削除をした人のカードの行は、`nagi.actors` の行が無いことで伏せられるが、行に残った本人の情報は消えていない。反映後に、手動適用用のSQL（`0115_advent_withdrawn.sql`）の後半を1度だけ流して消す。
- 未確認：本番のAppViewにつないだ画面での表示、共有画像の関数が既定の画像に戻ること。 [SEASON-15](specs/seasonal-events/spec.md#season-15) [SEASON-16](specs/seasonal-events/spec.md#season-16)

## アドカレのみんなの飾りとプレゼントカード（SEASON-18〜22）

change [light-advent-ornaments-for-everyone](changes/light-advent-ornaments-for-everyone/proposal.md) で追加した。2026-12-14時点の確認境界は次のとおり。

- 確認済み：対象者の取り込み（期間・こっそり投稿・リアクションだけの人・日付を偽ったレコード・削除・botたん・使えないアカウント・締め切り直後の取り込み・位置が動かないこと）、`getAdventCalendar` の `ornaments`・`present`（25日より前は返さない、位置の順、ゲストには位置だけ、ミュートした相手には人を付けない、選ばれた人にはプレゼントを渡さない）、`getAdventPresent` の見つからない扱い、全データ削除での行の削除は、AppView（suibari/bot-tan-core#306）のPostgresのテストで確かめた。カードの選出を24日までにしたこと（選出する日・選出通知の受け口）はAppViewの単体テストで確かめた。クライアントの25日前に飾り玉が日ごとに増えて24日にすべての枠が灯ること・点灯・閾値・飾りの大きさ（その日だけ大きい）・星に飾りが無いこと・25日以降の案内・プレゼントカード・シェアのリンクとOGPのメタは単体テストと開発用ページ（`/dev/advent`）のE2Eで確かめた。
- 未実施：AppViewの本番への反映（反映までは本番のワーカーが25日のカードも選ぶ）と、`nagi.advent_ornaments` のスキーマの反映（`0116_advent_ornaments.sql`）。反映までは、25日以降もみんなの飾りが灯らず、プレゼントカードも出ない。lexiconの公開（`lex:publish`）。
- 未確認：本番のAppViewにつないだ画面での点灯とプレゼントカード、共有画像の関数がプレゼントカードの画像を返すこと。25日のうちに新しく灯った飾りから、5分刻みで「その間に何かをした」ことは読み取れる（オーナー決定に伴う既知の制約、[design.md](specs/seasonal-events/design.md) D16）。 [SEASON-18](specs/seasonal-events/spec.md#season-18) [SEASON-21](specs/seasonal-events/spec.md#season-21)
- change [dedupe-advent-everyone-ornaments](changes/dedupe-advent-everyone-ornaments/proposal.md)（2026-12-25、issue #542）：飾りを1人1つにし、ほかの人の飾りからその人のプレゼントを開く。同日のオーナー決定で、ゲストにも人とプレゼントを等価に見せる。飾りの `present` の形（`{ message? }`、文面が無ければ `{}`、tokenは含めない）はbot-tan-core#432の契約と突き合わせた。ゲストの応答に人と `present` を付けるサーバー側の変更は bot-tan-core#432 に入った（契約一致を確認、AppViewの反映は未実施）。反映までは古い応答どおりゲストには押せない光の点が残る（選ばれた人のぶんも照合できず重なる）。ログイン中のミュートした選ばれた人は照合できず、名前のない光が残る（オーナー決定で受け入れ）。単体テスト・`/dev/advent` のE2E・画面の撮影で確かめた。本番のアドカレでの確認は未実施。 [SEASON-19](specs/seasonal-events/spec.md#season-19) [SEASON-27](specs/seasonal-events/spec.md#season-27)

## アドカレのプレゼントカードの個別の文面（SEASON-23・24）

change [personalize-advent-present](changes/personalize-advent-present/proposal.md) で追加した。2026-12-14時点の確認境界は次のとおり。

- 確認済み：材料の除外（こっそり投稿・こっそり投稿のスレッドへの返信・他の人への返信・ラベル・セルフラベル・判定待ち・CW・ブログ記事・削除・運営の措置・12月より前・書く時点より後）、選ばれた人と使えないアカウントには書かないこと、材料が無い・載せられない人と生成の例外が3回続いた人を定型文にすること、`getAdventCalendar` の `present.message` と `getAdventPresent` の `message` は、AppView（bot-tan-core）のPostgresのテストで確かめた。文面の検査（件数・こっそり・リアクション・選ばれなかったこと・URL）は単体テストで、生成はローカルのGemma（12B）で合成データの9人を各3回書かせて確かめた。クライアントの個別の文面と定型文の出し分けは単体テストと開発用ページ（`/dev/advent`）のE2Eで、共有画像に個別の文面が出ることは `api/advent-card` をAppViewのモックで描いて確かめた。
- 未実施：AppView・botたんの本番への反映（**12月24日23時（JST）より前に必要**）と、`nagi.advent_ornaments` の列の反映（`0117_advent_present_message.sql`）。反映が遅れると、反映までに取り込まれた人のカードは定型文で出て、反映後のワーカーが順に個別の文面に差し替える。本番の公開投稿での生成は、反映後に読み取り専用のシミュレーション（`pnpm advent:present:simulate`）か、24日23時以降のワーカーのログで確かめる。

## ゲストのおみくじ（SEASON-29）

2026-12-27、change [add-hatsunagi-guest-draw](changes/add-hatsunagi-guest-draw/proposal.md) で加えた。AppViewの受け口（bot-tan-core #444）の応答をモックした単体テストとChromiumのE2Eで確かめた。

- 未確認：実際のAppViewとつないだ動作、本番の混雑時に10分で足りるか、実機のSafariでの画像の保存。
- プライバシーポリシー第7節への端末トークンと紙の記述は、ゲスト参加イベント全般の記載として追加した（2026-12-29、issue #569）。 [SEASON-29](specs/seasonal-events/spec.md#season-29)

## ふりかえり・初凪の使えなくなったアカウント（SEASON-17）

change [hide-unavailable-seasonal-actors](changes/archive/2026-12-13-hide-unavailable-seasonal-actors/proposal.md) で追加した。2026-12-13時点の確認境界は次のとおり。

- 確認済み：AppViewの紐・おみくじ1枚・シェアしたふりかえり・プロフィールのボタンでの判定（停止・凍結、ミュートとの重なり、結び目が空かないこと、戻ったら表示）は、AppViewのPostgresのテストで確かめた。クライアントの無地の紙・案内・公開ページ、アバターの頭文字への切り替えは、AppViewをモックしたChromiumのE2Eで確かめた。
- 未実施：AppView（bsky-affirmative-bot、ブランチ `suibari/advent-withdrawn`）の本番への反映。反映までは、使えないアカウントのおみくじとシェアしたふりかえりは今までどおり表示される。
- 未確認：本番のAppViewにつないだ画面での表示、共有画像の関数が既定の画像に戻ること。プロフィールのページそのもの（使えないアカウントのプロフィールが開けてしまうか）は対象外で、調べていない。 [SEASON-17](specs/seasonal-events/spec.md#season-17)

## いまのbotたんの天気（UI-15）

change [add-bot-now-weather](changes/add-bot-now-weather/proposal.md)（2026-12-14）で、いまのbotたんの空に雨・雪を降らせるようにした。天気は AppView の `GET /api/bot-sprite` の `sprite.weather` から取るが、このフィールドは bot-tan-core [#304](https://github.com/suibari/bot-tan-core/pull/304) で加わる予定で、2026-12-14時点で未マージである。届かない間は従来どおり何も降らない。`sprite.weather` は絵を描いたときの天気なので、天気が変わってから描き直しが届くまでは背景も古い天気のままになる。

- 確認済み：区分の読み替え・粒の配置・曇り空の色を単体テストで、雨・雪・晴・天気なしの表示、雨・雪で太陽・月・星を隠すこと、枠・帯・展開した枠のすべてで降ること、ドット絵より奥に描くこと、動きを減らす設定で止まることをChromiumのE2E（応答はモック）で確認した。
- 画像でシェア（UI-18）の画像にも天気を描くようにした（change [add-bot-now-share-weather](changes/add-bot-now-share-weather/proposal.md)、2026-12-14）。確認済み：止めた粒の位置を単体テストで、雨・雪で曇り空・粒・太陽を描かないこと、晴で太陽を描き粒を描かないことを、生成した画像の画素を読むChromiumのE2E（応答はモック）で確認した。本番の絵（`sprite.weather` を差し替え）で雨・雪・晴の画像を生成して見た目を確かめた。
- 未確認：#304 のマージ・デプロイ後の本番の `sprite.weather` での表示、Safari・Firefoxでのアニメーションの見え方。

## ふりかえりの全肯定流行語大賞（SEASON-25）

change [add-wrapped-buzzword-award](changes/archive/2026-12-14-add-wrapped-buzzword-award/proposal.md) で、言葉のワードクラウドを全肯定流行語大賞に置き換え、[wrapped-buzzword-judging-comment](changes/archive/2026-12-14-wrapped-buzzword-judging-comment/proposal.md) で一言を委員長の選評にした。言葉の拾い方は、[refine-wrapped-buzzword-selection](changes/archive/2026-12-14-refine-wrapped-buzzword-selection/proposal.md)〜[wrapped-buzzword-quirky-tags](changes/archive/2026-12-15-wrapped-buzzword-quirky-tags/proposal.md) の機械的な候補リスト方式を経て、[wrapped-buzzword-two-stage](changes/archive/2026-12-15-wrapped-buzzword-two-stage/proposal.md) で、LLMが投稿を読んで拾い面白さで選ぶ二段階方式に置き換えた。2026-12-15時点の確認境界は次のとおり。

- 確認済み：材料の投稿の選び方（ポジティブな投稿・少ない人の中立の投稿・つらい週の除外・長さと件数の上限・少なすぎるときに出さない）、読ませるまとまりの分け方、拾った言葉の突き合わせとまとめ、コードで外す言葉、面白さの点数と決選からの並べ方、選評の検査はユニットテストで、固定時の材料づくりと `getWrapped` の出し分け（本人・シェア向けとも言葉と選評だけ、空・未生成は欄なし）は使い捨てのPostgresで確かめた。二段階方式は、本番DBを読み取り専用で使い、実際のGemmaで確かめた。オーナー本人で4回（決選を足してから2回）、日本語で投稿するほかの利用者11人と英語で投稿する1人で1回ずつ、投稿の最も多い1人でセンシティブな言葉の除外と応答の上限を足してからさらに2回生成した。画面は開発用デモページ（`/dev/wrapped`、`?buzz=one`・`?buzz=none`・`?view=shared`）とE2Eで、共有画像はAppViewの応答を差し替えた画像生成で確かめた。
- 未実施：AppView（bot-tan-core、ブランチ `suibari/feat-wrapped-buzzword`）の本番への反映と、`wrapped_results.buzzwords` 列の追加。12月25日24時の固定より前に反映しないと、その年の結果には材料が入らず流行語大賞が出ない（言葉のワードクラウドも出なくなる）。
- 投稿の少ない人（数十件以下）では生成を確かめていない。ポジティブな投稿が5件以上あれば材料はできるが、LLMが言葉を1つも拾わず欄が出ないことがある。
- 拾う・選ぶはLLMの判定に頼っている。温度0でも、決選の順やどの言葉を拾うかは試行ごとに少し変わる。「おはー」のような崩したあいさつを普通の言葉と答えることがある。
- 作品のセリフの引用（「俺は人間をやめるぞッー！」など）や、ただ叫んだだけの言葉も選ばれうる。オーナー判定で残すことにした（外す指示がLLMに難しいため）。決選では本人が作った言い回しを上にさせているが、保証はない。
- 性的な言葉などのセンシティブな言葉は、拾う段階と決選でLLMに外させているだけで、固定の一覧では外していない。試しで、投稿の多い1人のノミネートに体型を指す言葉が入り、指示を足して外れることを確かめた。
- 人の名前・あだ名は、LLMに選ばないよう指示しているだけで、外しきれない。本人のハンドル名を含む言葉（「〇〇ドットコム」）が候補に残ることを確かめた。
- 選評の「言葉の説明」はLLMが抜粋から推し量るため、意味や場面を取り違えることがある（試しで、抜粋の中のbotたんへの話しかけから「botたん自身が感じている」と書いた。Nagi・botたんの名前を含む選評は書き直させる）。検査では意味の取り違えは見つけられない。
- 15文字を超える言い回しは、共有画像に1行で載らないので選ばない。長い面白いフレーズは表彰できない。
- 材料は1人1,000件まで。それより多い人は年間に散らして選ぶので、選ばれなかった投稿の言い回しは拾えない。
- 材料の投稿の本文を `review_input` に固定して保存する（1人あたり最大でおよそ数百KB）。固定後に投稿を消しても、その年の流行語大賞の材料からは消えない（ほかの集計の固定と同じ）。
- 1人ぶんの生成は、拾う呼び出しが材料の量に応じて十数回、点数・決選・選評が数回で、試しでは45秒〜3分ほどかかった。応答に件数の上限を付ける前は、投稿の多い1人で同じ言葉を出し続けて12分を超えた。ワーカーのリースは30分にした。LLMがほかの処理で混んでいるときの時間は確かめていない。
- ポジティブな投稿が少ない人の材料に中立の投稿を加えたため、その人たちの言葉には、うれしい場面以外（説明・告知など）で書いた言い回しも入りうる。
- 気分の読めない投稿（`expressive` でなく本人も直していない投稿）は、ポジティブな投稿が多い人では材料にしないので、気分の推定が少ない人は出ないことがある。
- 元の投稿へのリンク（change [link-wrapped-buzzwords-to-posts](changes/link-wrapped-buzzwords-to-posts/proposal.md)、2026-12-25）：クライアントの表示（選評の後ろ・右寄せの「元のポストを見る」・旧結果のリンクなし・不正な形の扱い・本人/シェア/プレビュー・英語表示）は単体テストと開発用デモページ（`/dev/wrapped`、`?buzz=legacy`）のE2Eで確かめた。`postUri` を返すAppViewの変更（bot-tan-core #438）は別PRで、本番への反映は未実施。2026年の材料は12月26日0時（JST）の固定で `review_input` に固まるため、それまでにAppViewを反映しないと2026年の結果には `postUri` が付かず、リンクなしで表示される。代表ポストを後で消した場合はリンク先が消えた投稿になる。

## 英語表示の残り（NOTIFY-12・I18N-06・SEO-07）

change [localize-push-and-page-titles](changes/localize-push-and-page-titles/proposal.md)（2026-12-15）で、Pushの文面、公開ページのタイトルと説明、ニュースの個別ページ、共有画像とシェアのURL、manifestを英語表示に合わせた。2026-12-15時点の確認境界と、残した項目は次のとおり。

- 確認済み：AppViewの文面の組み立て（日英、言語を送らない旧購読は日本語）を単体テストで、購読の言語の保存・未送信で変えないこと・鍵の更新で保つことをAppViewのPostgresのテストで確かめた。英語表示のタブのタイトル、ニュースの個別ページの文言はAppViewをモックしたChromiumのE2Eで、プロフィール・ポスト・ブログ・ふりかえり・おみくじの共有画像は偽データで描画して見た目を確かめた。
- 未実施：AppView（bot-tan-core、ブランチ `suibari/push-locale`）の本番への反映と、移行 `0118_push_subscription_locale.sql` の適用。反映までは英語表示でもPushは日本語のまま届く。
- 未確認：本番の端末でのPushの表示、言語を変えた後の再登録が本番で届くこと、インストール済みのPWAの名前が英語のmanifestに追従するか（ブラウザの更新の扱いによる。iOSは対象外）。
- 残した項目：AppViewからbotたんのアクターが取れないときの代わりの名前（「Botたん」）、ふりかえりの総評などAppViewが日本語だけで返す文、おみくじの題（「大吉」「御神籤」）は意図して日本語のまま。検索エンジン向けの静的HTMLは日本語のまま（I18N-06）。

## 使っているアプリの自動表示（PROFILE-13〜16・API-27・AUTH-06）

change [auto-profile-apps](changes/auto-profile-apps/proposal.md)（2026-12-16）で、手動の連携設定を廃止し、姉妹アプリ（3行日記・めやすあっと・あっとTRPG・なうぷれあっと・AnkiAt・だせんあっと・あつめあっと）を自動で出すようにした。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：判定と中身の条件（未回答・取り下げられた質問・非公開キャラ・Blueskyへ投稿していない曲・一覧に出さないデッキ・90日・未来の日付を使わないこと）をAppViewの単体テストで、3行日記の取り出しと表示しない設定をPostgresのテストで確かめた。ウィジェット・ホバーの名刺・設定のスイッチ・TriLinesAtへのリンクは、AppViewをモックしたChromiumのE2Eで確かめた。
- 未実施：AppView（bot-tan-core）の本番への反映と、移行 `0119_actor_apps.sql` の適用。`getProfile` がこの表を読むので、移行はAppViewの反映より先に要る。反映までは何も表示されず、設定のスイッチは押せない。
- 確認済み（一部）：オーナーの公開PDSで、めやすあっと・あっとTRPG・AnkiAt・だせんあっとの読み取りを確かめた。あつめあっとは、条件に合う実データでは確かめていない。
- 未確認：ほかの利用者のPDSでの判定、判定ワーカーが全員を一巡する時間、TriLinesAtの認可後に元の日記へ戻ること。
- 反映の遅れ：3行日記以外の判定は、プロフィールが開かれれば裏で見直すが、その回には反映されず、開き直すと出る（change [reflect-plays-promptly](changes/reflect-plays-promptly/proposal.md)、2026-12-16）。開かれなければ最大で約6時間、中身は約1分遅れる。開いたままの画面は更新しない。
- 3行日記以外の中身（回答・キャラ名・曲名・デッキ名・チーム名・選手の表示名）は、Nagiのモデレーションを通さない。
- フィードの3行日記のカードにある「TriLinesAtで見る」は、未ログインの閲覧者では今もTriLinesAtのトップへ戻される。今回はプロフィールのウィジェットだけを直した。
- 名刺の無い人（紹介文も分析も無い人）はホバーの名刺そのものが出ないので、アイコンも出ない。
- なうぷれあっとがBlueskyへ投稿した曲しか出さない制限は、change [show-unposted-plays](changes/show-unposted-plays/proposal.md) で解消した（2026-12-16）。下の「なうぷれあっとの再生記録と表示しない設定」を参照。 [PROFILE-16](specs/preferences-profile/spec.md#profile-16)
- `/settings/app-links` へのリダイレクトは置いていない。古いブックマークから開くと見つからないページになる。

## なうぷれあっとの再生記録と表示しない設定（PROFILE-16）

change [show-unposted-plays](changes/show-unposted-plays/proposal.md)（2026-12-16）で、Blueskyへ投稿していない曲も出すようにし、なうぷれあっとの表示しない設定を本人のPDSのレコードで確かめるようにした。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：曲の選び方と、`hideFromFeed` が `true`・無い・不正・読めないときに出さないことを、AppViewの単体テストで確かめた。再生記録の読み取りは、オーナーの公開PDSでも確かめた。
- 未実施：なうぷれあっと（change `record-hide-setting`）とAppViewの本番への反映。なうぷれあっとを先に反映する。順序が逆の間は、誰にも出ない。
- 残した項目：設定がレコードへ写るのは、本人がなうぷれあっとを開いたとき。それまでは、使っていても出ない。
- 残した項目：設定をオンにしても、アイコンは次の判定まで残る（プロフィールが開かれれば数秒後、開かれなければ約6時間以内）。PDS全体を読めない間は、名前とアイコンだけが残る。曲は約1分で消える。
- 残した項目：「再生中」の記録は、途中で飛ばした曲でも期限（なうぷれあっとは10分）まで使う。再生記録が1件も無い人が曲を飛ばすと、期限の後も次の判定までアイコンだけが残る。期限を極端に先にするほかのアプリの記録は、その期限まで使う。改名前の `fm.teal.alpha.actor.status` は読まない。
- 確認済み：change [reflect-plays-promptly](changes/reflect-plays-promptly/proposal.md)（2026-12-16）の見直しの依頼と処理をPostgresのテストで、「再生中」の期限と壊れた記録の扱いを単体テストで確かめた。手元のAppViewとオーナーの公開PDSで、開き直すと再生中の曲が出ることも確かめた。未ログインの閲覧者では、プロフィールの応答が約15秒キャッシュされる分だけ遅れる。
- 未実施：`reflect-plays-promptly` のAppViewの本番への反映と、曲を流してから出るまでの本番での確認。
- 確認済み：change [show-song-jacket](changes/show-song-jacket/proposal.md)（2026-12-16）のジャケットの取得を、オーナーの公開PDSの再生記録25曲で確かめ、すべて見つかった。表示と、読めないときの無地への戻りはAppViewをモックしたChromiumのE2Eで確かめた。
- 未実施：`show-song-jacket` のAppViewの本番への反映。反映までは無地のジャケットのまま出る。
- 残した項目：なうぷれあっとが投稿に添えた画像（`com.suibari.nowplayingat.share`）は使わないので、同じ曲でも、なうぷれあっとの画面と違う盤のジャケットになることがある。曲が変わった直後などに、画像だけが404になって無地で出ることがある。
- [bsky_NowPlayingAt#48](https://github.com/suibari/bsky_NowPlayingAt/issues/48) は、同じ設定が同アプリの公開タイムラインに効かない不具合で、Nagiの表示には影響しない。

## ほかの開発元のアプリの選択（PROFILE-17・PROFILE-18・API-28）

change [add-atmosphere-apps](changes/add-atmosphere-apps/proposal.md)（2026-12-16）で、外部のブログとTangledを、本人が選んだときだけ出すようにした。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：公開条件とリンクの付け方をAppViewの単体テストで、選択の保存と出し分けをPostgresのテストで、設定のスイッチと表示をモックしたE2Eで確かめた。Tangledの規則は、登録者の公開レコードで匿名に照合した。
- 未実施：移行 `0120_actor_apps_choices.sql` の適用と本番への反映。0119に続けて、AppViewの反映より先に要る。
- 出ないもの：`showInDiscover` を明示しないブログ、発行物に属さない単独の記事、旧形式だけのTangledのリポジトリ、直近90日にリポジトリを作っていない人。
- ブログのリンクは発行物のドメインまでを確かめ、記事のページが今もあるかは確かめない。
- 題・表紙・リポジトリの名前と説明は、Nagiのモデレーションを通さない。
- 設定に候補が出るまで、使い始めてから最大で約6時間かかる。自分のプロフィールが開かれれば、数秒後に出る。候補があることをプロフィールや通知では知らせない。

## アプリごとの表示の設定と見た目（PROFILE-15・PROFILE-19・API-28）

change [add-app-switches-and-looks](changes/add-app-switches-and-looks/proposal.md)（2026-12-16）で、姉妹アプリもアプリごとに止められるようにし、ウィジェットの見た目を作り直した。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：アプリごとの保存と既定をPostgresのテストで、スイッチ・並び・幅320pxでのはみ出しをAppViewをモックしたChromiumのE2Eで、色のコントラストを単体テストで確かめた。ライト・ダーク、PC・スマホ、日英の組み合わせは画面を撮って確かめた。
- 未実施：本番への反映。未確認：SafariとFirefoxでの見た目、実際のデータでの見た目。
- 3行日記の読み取りに失敗している間は、設定の一覧にも3行日記が出ない（止めている場合は出る）。
- ウィジェットの並べ替え、大きさの変更、利用者による色の変更はできない。

## 折りたたんだブログの画像（FEED-07）

change [limit-collapsed-blog-images](changes/limit-collapsed-blog-images/proposal.md)（2026-12-16）で、折りたたんだブログの画像をカバーを含めて1枚までにした。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：開閉、カバーの有無、本文に置かれていない画像、訳文、通常投稿と3行日記が変わらないことを、ChromiumのE2E（幅390pxと1280px）で確かめた。未確認：SafariとFirefoxでの見た目。
- 残した項目：引用カードの中のブログは、これまでどおり画像をすべて本文の下に並べる。
- 残した項目：通常投稿の「続きを読む」は従来の判定のままで、見出しがあると隠れた内容が無くても出ることがある。

## 回数制限からの復帰（API-29・FEED-05・PREF-09・PROFILE-20）

change [reduce-rate-limited-reads](changes/reduce-rate-limited-reads/proposal.md)（2026-12-16）で、AppViewへの取得を減らし、429から自動で戻れるようにした。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：待ち時間と1回だけの読み直し、起動時の取得が1回になること、取り込みの再開を、単体テストとAppViewをモックしたChromiumのE2Eで確かめた。
- 未確認：本番のAppView・PDSを通したときの429の件数の変化と、PDSの中継で `Retry-After` をブラウザから読めるか（読めなければ本文の値を使う）。
- 残した項目：本文の `retryAfterSeconds` は、AppViewの反映（bot-tan-core#315）より前は返らない。待つ秒数がヘッダーにも本文にも無い間は30秒で読み直すので、枠が戻る前なら2回目も断られ、案内を出して止まる。
- 残した項目：起動時に個別の設定画面を直接開くと、その画面の取得が別に1回増える。

## お知らせ（UI-19〜23・NOTIFY-13）

change [add-announcements](changes/add-announcements/proposal.md)（2026-12-16）で、運営からのお知らせを加えた。2026-12-16時点の確認境界と、残した項目は次のとおり。

- 確認済み：置き場所、件数の上限と繰り上がり、重要度の順、閉じた記録、過去分、英語表示、ゲスト、リアクションの表示を、AppViewをモックしたChromiumのE2E（幅320・375・800・1280px）で確かめた。AppViewの保存・取得・Pushの宛先と1回だけの送信は、テスト用のPostgresで確かめた。
- 未確認：SafariとFirefoxでの見た目、実機でのPushの受信、本番を通したリアクションの付け外し。
- 未反映：AppView（[bot-tan-core#318](https://github.com/suibari/bot-tan-core/pull/318)）とlexiconの公開。permission-setを公開し直すまでは、ログイン中の人のリアクションの取得が公開の取得に落ち、自分の付けた絵文字に印が付かない。
- 未確認：デプロイでbotたんのPDSにレコードを置く処理は、PDSをモックした単体テストまで確かめた。実際の書き込みはまだ行っていない。
- 残した項目：AppViewの停止中は、新しいお知らせを配れない。一度も受け取っていない端末には、公開中のものも出ない。
- 残した項目：Pushの送信が途中で止まったとき、残りの人へ送り直す手段は無い。
- 残した項目：承認の記録は、オーナーのOKが本当にあったことまでは示せない。AppViewのリポジトリの `AGENTS.md` の禁止と、オーナーが専用のPRを読んでマージすることで守る。
- 残した項目：AppViewのリポジトリの `main` に保護が無く、確認が失敗していてもマージできる。記録と中身が違うお知らせは配信されないが、ほかの変更が混ざったPRは止まらない。
- 未確認：書式を使った重要なお知らせのPushが、実機の通知でどう折り返されるか。記号を外した文面までは単体テストで確かめた。
- 残した項目：バーの×の押せる範囲は32pxで、ほかのスマホ向けの操作（44px）より小さい。36pxの細いバーを保つためのオーナー決定（#427）による。

## Nagiのサーバーでの登録（AUTH-07・AUTH-14）

確認：2026-12-17、change `add-nagi-signup-server`

- 残した項目：本番のサーバーは招待制で、上流の標準の画面のまま動いている。招待制を外すと、Nagiの選択肢がクライアントの更新なしに全員へ表示される。画面・メール・規約の準備を終えてから外す。
- 解消済み：利用規約とプライバシーポリシーが、運営者がPDSを運営せず、パスワードとメールアドレスを受け取らない前提で書かれていた。[改定案](changes/archive/2026-12-17-add-nagi-signup-server/legal-draft.md)をオーナーの決定（2026-12-17）で確定し、日英の本文に反映した。法律の専門家の確認は受けていない。 [MOD-10](specs/moderation-privacy/spec.md#mod-10)
- 残した項目：パスキーの作成画面に出るサービス名は `Tranquil PDS` のままで、Nagiの表示言語も引き継がない。どちらもサーバー本体の変更が要る。
- 残した項目：リスト投稿は、Nagiのサーバーのアカウントでは使えない。
- 残した項目：しばらく送るものがないと、サーバーはメールの送信を最大30秒ほど待つ（上流の動作で、設定では変えられない）。確認コードの画面に、1分ほどかかることがあると書いた。
- 確認した範囲：Tranquil v0.10.0 を使い捨ての環境で動かし、仮想のパスキー認証器で、登録・確認・許可・拒否・再ログイン・パスワードの設定までを確かめた。台帳（PLC）とメールはモックである。
- 未確認：実機のパスキー（iPhone・Android・Windows）、実際のメールの到達、本番のサーバーでの動作、戻ったあとのトークンの交換。
- 確認した範囲（2026-12-18、change `clarify-login-entrance`）：ログイン画面の上段を「アカウントをお持ちの方」にし、BlueskyとNagiのどちらのハンドルでもログインできると示した。登録受付中を模したChromiumのE2Eで、登録先がNagi（おすすめ）・Blueskyの順に出て、Nagiは `prompt=create` 付きでNagiのサーバーへ、BlueskyはBluesky Entrywayへ認可を始めることを確かめた。招待制・無応答・応答遅延ではBlueskyだけが出る。
- 未確認：Nagiのサーバーのアカウントが、ログイン画面のハンドルの候補（公開のBluesky AppViewの検索）に出るか。Nagiのサーバーのアカウントでの本番のログイン。

## Nagiのサーバーに残る上流の名前とハンドルの欄（AUTH-16）

確認：2026-12-18、change `name-nagi-server-tab`

- 解消：タブの題名が、サーバーの名前を設定していないと「Tranquil PDS」になり、アイコンも消えていた。画面の差分で、常に「Nagi」とNagiのアイコンにした。
- 残した項目：パスキーの作成画面に出るサービス名（`Tranquil PDS`）は、本体を直さないと変えられない（D11）。
- 残した項目：メールの差出人の名前は、本体の設定 `MAIL_FROM_NAME` の既定が「Tranquil PDS」である。本番の値はこのリポジトリから確認できない。
- 解消（2026-12-18、change `name-nagi-account-manager`）：上流のアカウント管理画面がログインに使うクライアント名（`oauth-client-metadata.json` の `client_name`）が「Tranquil PDS Account Manager」のままで、サーバーの画面を直接開いたときのログイン画面に「ログイン先：Tranquil PDS Account Manager」と出ていた。画面のファイルの上書きで「Nagi」にした。組み立てた結果のファイルと、組み立てた画面を偽の応答で開いたログイン画面で確かめた。本番のサーバーでの表示と、本番が配るクライアント情報は未確認である。
- 対象外：上流の画面はWebアプリのmanifestを持たない。
- 確認した範囲（change `handle-name-only-field`・`login-full-handle-field`）：登録画面のハンドルの欄を名前だけの入力にし、ログイン画面はまるごと入力のまま例を示した。組み立てた画面を偽の応答で開き、登録画面での名前だけの入力とハンドルの貼り付け、ログイン画面でのハンドルの貼り付け、ほかのドメインのハンドル、名前だけの入力を確かめた。本物のサーバーでのログインと、パスワードの管理機能による入力は未確認である。

## ログイン画面から登録画面への案内（AUTH-17）

確認：2026-12-18、change `link-login-to-register`

- 確認した範囲：組み立てた画面を偽の応答で開き、ログイン画面の案内とリンク、リンク先（同じ `request_uri` の登録画面）、外部サービスが無いときの案内、登録後にログイン画面へ戻したときの表示を確かめた。ログインとして始まった認可要求でのパスキー登録の完了は、サーバーの応答を模したテストで確かめた。
- 未確認：本物のサーバーで、「Nagiでログイン」から登録画面へ進み、パスキー・パスワード・招待コードで登録してNagiへ戻るまでの流れ。サーバーが断るときの説明の文（`only for registration flows`）が本番の版でも同じであること。
- 解消（2026-12-18、change `add-help-contact-and-login-link`）：登録画面からログイン画面へのリンクを、両方の登録画面に置いた（AUTH-18）。

## 登録画面からログインへの案内と連絡先（AUTH-18・AUTH-19）

確認：2026-12-18、change `add-help-contact-and-login-link`

- 確認した範囲：組み立てた画面を偽の応答で開き、両方の登録画面のリンクと置き場所、リンク先（同じ `request_uri` のログイン画面）、ログイン・登録・確認コード・エラーの画面の下の連絡先、確認コードの画面の届かないときの案内を、PCとスマホの幅で確かめた。連絡先の英語の表示はテストで確かめた。
- 未確認：本物のサーバーで、`prompt=create` で始めた登録画面からログイン画面へ進み、ログインしてNagiへ戻るまでの流れ。
- 残した項目：連絡先のアドレスは、クライアントの規約（`src/lib/legal/meta.ts`）とサーバーの画面（`pds-ui/overlay/src/nagi/links.ts`）の2か所にある。上流のメールのリンクから開く確認の画面は上流の見た目のままで、送り直しのボタンは「再送信」と表示される。

## 外部サービスでの登録（AUTH-15）

確認：2026-12-17、change `add-signup-external-services`

- 残した項目：本番のサーバーでは、外部サービスはすべて無効のままである。各サービスへの登録と設定は、[手順書](../pds-ui/external-services.md)に沿ってオーナーが行う。
- 解消済み：外部サービスから受け取る情報を加えた[プライバシーポリシーの改定案](changes/archive/2026-12-17-add-signup-external-services/legal-draft.md)を、Google・Discord・GitHubの3つに絞って日英の本文に反映した（オーナーの決定、2026-12-17）。GitLabは有効にしない。 [MOD-10](specs/moderation-privacy/spec.md#mod-10)
- 残した項目：登録後に外部サービスを足す・外す操作は、上流の管理画面にしかない。Nagiからは案内していない。
- 確認した範囲：Tranquil v0.10.0 を使い捨ての環境で動かし、偽の外部サービスで、4つのサービスの登録と再ログイン、確認コード、メールのリンク、取り消し、接続の失敗、期限切れ、招待制、パスワードの設定による復帰を確かめた。本体が接続する宛先だけを、偽のサービスに書き換えて動かした。
- 未確認：本物のGoogle・Discord・GitHubとの接続、実機、アプリの中のブラウザでの動作。
- 確認した範囲（2026-12-18、change `show-github-on-pds-login`）：組み立てた画面を偽の応答で開き、Google・Discord・GitHubの3つ並び、ログイン画面の案内の一文、縦の区切りの向きを、PCとスマホの幅、ライトとダーク、日英で確かめた。本番への反映はオーナーが行う。

## ゼンカツのおためし手札（CARD-11）

確認：2026-12-17、change `add-zenkatsu-trial-hand`

- 残した項目：期間は最初にカードを引いた日（AppView）で数え、初週の案内（PROFILE-21）は端末の日付とチュートリアルの登録日で数える。登録日と最初に引いた日が違うと、案内と期間が1日ほどずれる。
- 残した項目：10日目のJST 4:00をまたいで提出すると、手札に出ていたおためしカードが取り込みで弾かれ、記録に出ない。
- 残した項目：おためしで出した種類を後で手に入れると、そのお休みは自分のカードにも続き、おすそわけボードに置ける枚数もそのぶん減る。
- 確認した範囲：AppViewの在庫の計算と提出の照合は単体テスト、最初にカードを引いた日の取得はローカルのPostgresで確かめた。クライアントの並び・印・説明・おためしカードでの提出は、AppViewの応答をモックしたChromiumのE2Eで確かめた。
- 未確認：本番のAppViewでの、おためしカードを含むPDSレコードの取り込み。SafariとFirefoxでの見た目。
- 未反映：AppView（[bot-tan-core#324](https://github.com/suibari/bot-tan-core/pull/324)）の公開。公開までは `trial` が返らず、手札は今までどおり持っているカードだけになる。

## ゼンカツの手札の絞り込み（CARD-20）

確認：2026-12-26、change `add-zenkatsu-hand-filter`（issue #555）

- 残した項目：vol.2の公開（issue #418）までは、手札の通常のパックがvol.1だけなので、パックの条件は本番に出ない。
- 確認した範囲：条件の組み合わせ・並び・パックを出す条件は単体テスト、絞り込みから提出・0件からの解除・提出の失敗・キーボード操作・320pxの横あふれと固定フッターとの重なりは、開発用のページを使ったChromiumのE2Eで確かめた。vol.2と記念日カードは仮のカードで確かめた。
- 未確認：本番のAppViewが返す手札での表示、読み上げソフトでの枚数の読み上げ、SafariとFirefoxでの見た目。

## ログインし直しの案内（AUTH-22）

確認：2026-12-20、change `smooth-relogin-on-session-expiry`（issue #466）

- 残した項目：再ログインの後にPushの購読が消えていた場合、自動では戻らない（#462 の範囲）。
- 確認した範囲：満了の判定・記録・起動時の失敗の文言の置き換えは単体テスト、案内の表示（アカウントが1つ・複数）と閉じる操作はChromiumのE2Eと、PC・スマホの幅、ライト・ダークの画面で確かめた。案内から認可を始められないときの文言は、存在しないDIDで確かめた。
- 未確認：本物のサーバーで期限を迎えたときの更新の拒否の形（400の `invalid_grant` か）と、認可から元の画面へ戻るまでの通し。SafariとFirefoxでの見た目。

## サーバー障害時の失敗表示（UI-24・UI-25・AUTH-20・AUTH-21・POST-09・FEED-27）

確認：2026-12-18、change `clarify-server-failure-errors`（issue #437）

- 残した項目：`@atproto/xrpc` の `XRPCError` は未知の4xxを400に丸めるので、PDSが408を返すと内容の拒否（「もう一度お試しください」など）に分類される。AppViewの `ApiRequestError` とOAuthの応答はステータスをそのまま持つので、408を障害に分類できる。
- 残した項目：保存は成功して応答だけが届かなかった投稿を再送すると、同じ投稿が2件になりうる（別issueで扱う）。
- 残した項目：この変更で扱わない画面（カードを引く、日記・気分のグラフ、年表、アバターの切り抜き、絵文字の生成、standard.siteの警告）は、生のエラー文を出すことがある（別issueで扱う）。
- 確認した範囲：分類は `@atproto/xrpc`・`@atproto/oauth-client` の実際のエラーの形で単体テストした。ログイン（503・応答なし・打ち切り・スマホ幅・英語・起動時の復元）、投稿（503・応答なし・400・オフライン・英語）、リアクション、編集・削除、権限の更新は、通信をモックしたChromiumのE2Eで確かめた。
- 未確認：2026-12-18のメンテナンス中に実際に返っていたステータス（502・503・504か、接続の拒否か）。トークンの更新が通信だけで落ちたときに、障害の復旧後も再ログインせずに使えるか。iOS Safari・Android Chromeの実機と、読み上げソフトでの読み上げ。

## 停止中のアカウントの投稿とこの端末の一覧からの削除（FEED-28・AUTH-11・NOTIFY-10）

確認：2026-12-19、change `forget-accounts-and-inactive-posts`（issue #448）

- 未反映：AppViewの `account-inactive`（[bot-tan-core#331](https://github.com/suibari/bot-tan-core/pull/331)）は2026-12-19時点で未マージ。公開までは印が出る場面が無い。head `f5f0e0b1` の `apps/nagi_appview/src/queries/timeline.ts` で、停止中のアカウントの投稿と引用先に `deleted: true` と `unavailableReason: "account-inactive"` の両方が付くことを確かめた。マージ前に変わった場合は確かめ直す。
- 残した項目：プロフィールの `accountStatus` は型に加えず、表示にも使わない（issue #448 の範囲外）。
- 残した項目：旧クライアントで登録した、使用中でないアカウントのPushは、一覧から外しても解除できない（notifications-unread の設計D11）。
- 確認した範囲：一覧からの削除・別タブとの同期・後始末の順序と打ち切り・計測の分類は単体テスト、設定画面の操作と表示できない投稿の印はChromiumのE2Eテストと、PC・スマホの幅、ライト・ダークの画面で確かめた。
- 未確認：実際に削除・停止したアカウントのサーバーへの取り消しの通信と、本番での計測。SafariとFirefoxでの見た目。

## ログアウトと通知OFFの計測（SEO-14・SEO-15）

確認：2026-12-20、change `measure-session-and-push-lifecycle`（issue #459）

- 未確認：public clientのOAuthセッション全体の上限が約14日であること、更新トークン単体の期限、Bluesky公式PDSとNagiのPDSで値が同じか。計測の `daysSinceAuthorized` の分布で確かめる。
- 残した項目：この変更より前に認可したセッションには認可時刻の記録が無く、`daysSinceAuthorized` が `null` になる。デプロイから約14日は判定から外す。
- 残した項目：Service Workerの `pushsubscriptionchange` での購読の差し替えと、その失敗は計測しない。画面を開いたときの `push_subscription_lost`・`push_server_invalidated` で後から分かる。
- 解消（2026-12-24、#528）：Vercel Web Analyticsを外し、Push診断はUmamiの `/push` だけに送る。
- 残した項目：`push_server_invalidated` は、AppViewが購読を失効させた場合と、installationがAppViewに無い場合を区別しない。理由はAppView側の記録（#461）で扱う。
- 確認した範囲：経過日数の記録・計算・消去の順序、Pushの各経路でのイベントと項目は単体テストで確かめた。
- 未確認：本番での送信と集計画面での見え方。OAuthセッション終了のE2E（`tests/e2e/oauth-session-analytics.spec.ts`）は、2026-12-20時点でmainでもテストの準備段階（`__SVELTEKIT_APP_VERSION__` が未定義）で失敗しており、実ブラウザーでの経過日数の付与は確かめていない。

## 復元前に開いた通知設定の上書き（NOTIFY-01）

確認：2026-12-20、change `fix-notification-settings-restore-race`（issue #460）

- 解消：OAuthの復元より先に通知設定を開くと、保存済みの種別設定を既定値で上書きできた。読み込みと保存をセッションのDIDに結び付けた（notifications-unread の設計D12）。
- その後に解消：botの返信・botの名前・日記の設定ページに残っていた同じ形は、change `fix-bot-diary-settings-restore-race`（issue #476）で同じ形に揃えた（次の節）。E2Eで確かめると、上書きしうるのはbotの返信・botの名前で、日記の設定は上書きではなく復元後も空白のままになる症状だった。
- 確認した範囲：OAuthのライブラリを差し替えて復元を止めたChromiumのE2Eで、復元中の表示、復元後の表示と保存の内容、読み込みに失敗したら送らないことを確かめた。修正前のコードでは、保存済みでオフの種別がオンと表示されることも確かめた。
- 未確認：同じページのままアカウント（DID）が変わったときの応答の破棄（通常の操作では画面全体を読み込み直すため起きない）。iOS Safari・Android Chromeの実機。

## 復元前に開いたbotの返信・botの名前・日記の設定（PROFILE-02・DIARY-03）

確認：2026-12-20、change `fix-bot-diary-settings-restore-race`（issue #476）

- 解消：前の節（NOTIFY-01）で残した項目。OAuthの復元より先にbotの返信・botの名前の設定を開くと既定値を表示し、保存するとその項目を上書きしえた。日記の設定は復元後も空白のままだった。読み込みに失敗したときも、botの返信・botの名前は入力欄を出したまま保存できた。読み込みと保存をセッションのDIDに結び付け、失敗時は入力欄を隠して再試行を出す（preferences-profile の設計D18）。
- 確認した範囲：OAuthのライブラリを差し替えて復元を止めたChromiumのE2E（`tests/e2e/settings-restore.spec.ts`）で、3ページの復元中の表示、復元後の保存済みの値の表示と保存の内容、読み込みに失敗したら送らないこと、再試行で読み込み直すことを確かめた。修正前のコードでは、botの返信が100%、botの名前が空で表示され、日記の設定は何も出ないことも確かめた。
- 未確認：同じページのままアカウント（DID）が変わったときの応答の破棄（通常の操作では画面全体を読み込み直すため起きない）。iOS Safari・Android Chromeの実機。

## Push登録を解除する理由（NOTIFY-14）

確認：2026-12-20、change `record-push-disable-reason`（issue #461）

- 未反映：AppViewでの理由の保存（[bot-tan-core#340](https://github.com/suibari/bot-tan-core/issues/340)）。反映までは、クライアントが理由を送ってもAppViewは無視し、クライアントからの解除はどれも `explicit_unsubscribe` で記録される。
- 残した項目：理由を送らない旧クライアントの解除は、経路にかかわらず `explicit_unsubscribe` になる。
- 残した項目：VAPID鍵の不一致の張り替え（NOTIFY-17、issue #464）は登録を解除せずに移すので、理由の値は無い。張り替えの途中で購読が消えた端末は、次の同期で `subscription_lost` として記録される。
- 残した項目：計測（SEO-15）のイベントには理由コードを載せない。`push_subscription_lost` の `permission` で、`subscription_lost` と `permission_revoked` と同じ区別ができる。
- 残した項目：起動時の購読消失は、その時点の `Notification.permission` で `subscription_lost` と `permission_revoked` を分ける。許可を取り消して戻した後に初めて開いた場合は `subscription_lost` になる。
- 確認した範囲：経路ごとの理由・端末の記録・送る本文は単体テストで確かめた。
- 未確認：実ブラウザーでの解除と、AppViewの反映後の各経路の記録。

## Pushの意思と自動修復（NOTIFY-15・NOTIFY-16・NOTIFY-03）

change [keep-push-intent](changes/keep-push-intent/proposal.md)（2026-12-20、issue #462）で、端末・アカウントごとのPushの意思を保存し、購読が消えたら同期で購読し直すようにした。

- 確認した範囲：ログアウト→ログインでの修復、購読の消失からの修復、明示的なオフで戻らないこと（サーバー側の解除の失敗を含む）、記録の無いアカウントを購読しないこと、許可が無いときに確認を出さないこと、購読し直しに失敗しても意思を残すこと、旧端末の引き継ぎ、端末からのアカウントの削除を、ブラウザのAPIをモックした単体テストで確かめた。設定画面の案内は、PC・スマホの幅、ライト・ダークで撮影した。
- 確認した範囲（解除の理由との両立、NOTIFY-14・SEO-15）：購読が消えていたときは、`push_subscription_lost` の診断・端末の記録・理由付きの解除を済ませてから購読し直し、登録に成功すると記録が消えること、許可が無いときは `permission_revoked` を記録して購読し直さないこと、`explicit_unsubscribe` の記録が残っていても意思がONなら購読し直すことを単体テストで確かめた。
- 計測（SEO-15）：購読し直してAppViewへの登録まで成功したときだけ `push_subscription_repaired` を1回送る。購読し直し・登録の失敗、購読が残っていた場合、許可が無い場合は送らないことを単体テストで確かめた。本番での送信と集計画面での見え方は未確認。
- プライバシーポリシー（日本語・英語）の計測の説明に、消えていた購読を自動で登録し直せたことのイベントを加えた（MOD-05）。項目は既存のPushのイベントと同じで、最終更新日は2026-12-20のまま（同日の変更）。
- 残した項目：`push_subscription_repaired` には同期の契機（起動・ログイン・アカウントの切り替え・画面の復帰）を付けない。同期は契機を受け取らず、前の3つは同じ読み込みの経路を通るため。修復の失敗は計測しない（別に判断する）。
- 未確認：実機のブラウザで、許可がある状態に利用者の操作なしで購読し直せるか（特にiOSのホーム画面のアプリとmacOSのSafari）。失敗した場合は登録失敗の表示になり、「もう一度試す」で購読できる。本番での修復の件数は計測していない。
- 残した項目：VAPID鍵の不一致の張り替え（#464）は含めない。この変更より前に購読が消えて、すでにOFFになっている端末は、意思の記録が無いので自動では戻らない（利用者がオンにし直す必要がある）。

## VAPID鍵の違うPush購読の張り替え（NOTIFY-17）

確認：2026-12-20、change `repair-push-vapid-mismatch`（issue #464）

- 残した項目：古い購読を外したあとに作り直せなかった端末は、張り替えの前に意思をONで残しているので、次の同期で `subscription_lost` として解除・記録してから購読し直す（NOTIFY-14・NOTIFY-16）。張り替えの失敗とブラウザによる購読の消失は、記録の上では区別できない。ほかのアカウントの登録もいったん解除され、そのアカウントへ切り替えたときの同期で戻る。
- 残した項目：意思がOFFで古い鍵の購読が残っている端末（オフの操作で購読を外せなかったときなど）は張り替えず、通知設定の画面に張り替えの失敗を出す。「もう一度試す」は通知をオンにする操作になる。
- 残した項目：installationを持たない旧クライアントの、使用中でないアカウントの行は新しい購読へ移せない。外した古い購読への配信の404/410で止まり、そのアカウントへ切り替えたときの再登録で戻る。
- 確認した範囲：鍵の照合、張り替えと各アカウントの移し替え、購読の無い端末・意思がOFFの端末・許可が無い端末・照合できない端末で張り替えないこと、意思の記録が無い端末をONとみなすこと、失敗の状態、失敗後の次の同期での自動修復は単体テストで確かめた。設定の画面での張り替え・失敗の表示・もう一度試すは、購読をモックしたChromiumのE2E（`PUBLIC_VAPID_KEY` を設定した開発サーバー）で確かめた。
- 未確認：実際のVAPID鍵の入れ替え後の端末での張り替えと、プッシュサービスの応答。SafariとFirefoxが `PushSubscription.options.applicationServerKey` を返すか。SWの `pushsubscriptionchange` の実機での発火。

## 起動時のセッション復元のやり直し（AUTH-02）

確認：2026-12-20、change `harden-startup-session-restore`（issue #463）

- 残した項目：利用者のサーバーが長く止まっている、または無くなった場合、確認中のまま未ログインの表示に移らない。別のアカウントでログインするには、ログイン画面（`/login`）を直接開く必要がある。確認中の通知にログイン画面への導線は置かない（オーナー判断、2026-12-20。アカウントが1つの利用者に誤解を招くため）。
- 残した項目：案内のホスト名は、やり直しの失敗のエラーが持つ要求先のURLから取る。URLを持たないエラーでは、サーバーを名指ししない文言になる。名指しするのは認可サーバーで、Blueskyのアカウントでは利用者のPDSではなく `bsky.social` になる。2026-12-20（issue #478）から、`bsky.social` などBluesky系のホストは「Blueskyのサーバー（ホスト名）」と書く（UI-26）。
- 残した項目：`oauth_restore_failed` の件数の意味が変わる。これまで一時的な失敗で数えていた分の一部は、やり直しで回復するか、画面を閉じて送られない。
- 残した項目：端末だけに保存する設定（見た目・言語・フィードのタブなど）の画面は、確認中も操作できる。サーバーに保存する設定の画面は、読み込みと保存をセッションのDIDに結び付けている（NOTIFY-01・PROFILE-02・DIARY-03）。
- 確認した範囲：やり直しの判定・間隔・終了、案内の出し分け、`oauthReady` を立てないことは単体テストで、通知・サーバーの名指し・接続の回復・「もう一度確認する」・セッションが無くなっていたときのログイン画面のエラーは、OAuthのライブラリを差し替えたChromiumのE2Eで確かめた。
- 未確認：実際のライブラリで、認可サーバーの情報がキャッシュに無い状態からの復元と、そのときのエラーが要求先のURLを持つこと。本番のサーバーの障害時の振る舞い。iOSのホーム画面のアプリとAndroidの実機での表示。

## 短時間でのセッションの失効と、理由の分からない復元の失敗（AUTH-02・SEO-11）

確認：2026-12-28、change [classify-session-loss](changes/classify-session-loss/proposal.md)（issue #564）

- 未解決：confidential clientへの切り替えの後、Android PWAのBlueskyアカウントで、認可から0〜0.1日のうちに更新が `invalid_grant` で拒否された。その後 `reason: replayed` が3件再発し（2026-12-31、2027-01-01×2）、更新の途中でページが終わっていることが分かった。自分が起こす全面遷移（通知クリックの読み込み直し、アカウントの切り替え、姉妹アプリへの移動）と、見えていない間の再試行の開始は止めた（change [protect-refresh-from-navigation](changes/protect-refresh-from-navigation/proposal.md)、設計D21）。アプリの終了と応答の喪失による再発は残りうる。件数の変化で判定する。
- 未対応：プライバシーポリシーの診断項目の列挙に、保存したセッションが残っているか（`storedSession`）が無い。段階・`error`・理由は、列挙済みの「失敗分類」の内訳にあたる。文面はオーナーの承認が要るので、この変更に含めていない。
- 残した項目：端末の保存領域を読めないときは、保存分が残っているか分からないので、今までどおり未ログインとして扱う。`storedSession` は `null` になる。
- 残した項目：期限切れのトークンのまま復元できても、続く更新が同じ理由で失敗し続けると、ログインした表示のまま操作が失敗する。理由の分からない更新の失敗は、AUTH-23の試し直しの対象ではない。
- 残した項目：`oauth_session_lost_other` は置き換えを除き、`oauth_restore_failed` は確認を続ける時点でも送るようになった。どちらも前の期間と単純には比べられない。確認を続けた後にセッションが使えないと分かると、1回の起動で `oauth_restore_failed` が2件になる（`storedSession` が `true` と `false`）。
- 残した項目：`reason` は公式の `oauth-provider` 0.31とTranquilの説明文に合わせてある。ほかの認可サーバーや、文言が変わったときは `other` になる。
- 確認した範囲：段階と理由の分類、原文を送らないこと、置き換えを数えないこと、理由の分からない失敗の後も保存分が残ることは、実物のライブラリと差し替えた通信・保存領域の単体テストで確かめた。置き換えと更新の拒否の計測は、実物のライブラリを使うChromiumのE2Eでも確かめた。案内・自動の回復・「ログインし直す」・`invalid_grant` での従来の案内は、ライブラリを差し替えたChromiumのE2Eで確かめた。
- 未確認：Android PWAの実機（時間をおいた起動、通知からの起動、更新中の終了、続けてのログイン）。本番の認可サーバーが返す説明文と、Umamiでの新しい項目の受信。

## 返らない起動時の復元の打ち切り（AUTH-02）

確認：2026-12-23、change `timeout-startup-session-restore`（issue #514）

- 残した項目：同じタブの中でトークンの更新の通信が返らないと、ライブラリのWeb Lockは握られたままで、やり直しの復元も返らない。案内は出るが、ブラウザの通信の上限で更新が失敗するか、利用者がタブを閉じて開き直すまで残る。案内で開き直しを促している。Lockを奪う変更とライブラリの差し替えはしていない。
- 残した項目：返らないだけのときは、接続先のサーバーを名指ししない。認可サーバーを端末に覚えておけば名指しできるが、保存する情報が増えるので見送った。
- 残した項目：開き直しの案内は「タブ」と書く。ホーム画面に追加したアプリ（PWA）では、アプリを閉じて開き直すことを指すが、文言では区別していない。
- 残した項目：認可から戻ったとき（`/oauth/callback`）と、目印（`nagi.did`）が無いときの起動時の復元は打ち切らないので、返らなければ今までどおりスピナーが続く。
- 確認した範囲：10秒での案内、遅れた成功、打ち切り後の失敗からのやり直しでの成功、やり直しを重ねないこと、宛先の分かる失敗での名指し、すぐの復元で案内が出ないことは単体テストで、案内とボタン・遅れた成功・ボタンでの復元・すぐの復元はOAuthのライブラリを差し替えたChromiumのE2E（時計を進める）で確かめた。
- 未確認：実際のライブラリと実機（Android Chrome・iOSのホーム画面のアプリ）で、どこで止まっているか（Lockの待ちか、更新の通信か）。2026-12-23の事象の原因そのもの。

## 接続できないサーバーの名指し（UI-26）

確認：2026-12-20、change `name-unreachable-servers-in-errors`（issue #478）

- 残した項目：ログイン中にAppViewへ利用者のサーバーを経由して送った操作の5xx・429は、利用者のサーバーとAppViewのどちらの応答か見分けられないので名指ししない。経由先に届かなかったという応答（`UpstreamFailure`・`UpstreamTimeout`）と、利用者のサーバーから応答が無いときだけ名指しする（オーナー判断、2026-12-20）。
- 残した項目：ハンドルの解決はライブラリが宛先を残さないので、認可の開始の「Failed to resolve identity: {ハンドル}」で宛先が無いときに、解決先（`bsky.social`）を名指しする。ライブラリの更新でエラーの文が変わると、汎用の文言に落ちる。
- 残した項目：Nagi・Bluesky系の振り分けはホスト名の一覧による。一覧に無いBlueskyのドメインは「ご利用のサーバー（ホスト名）」になる。
- 残した項目：個別の文言で接続先を言わないもののうち、アカウントの切り替えと動画の送信だけを共通の文言に寄せた。クロスポストの返信先・引用先の確認（「Blueskyのポストを確認できませんでした」。相手は文言に出ている）、Blueskyの投稿への操作、Push通知の登録、設定の同期の再試行中、AppViewの各画面の「時間をおいて」系（絵文字のミュート、気分の編集、Blueskyからの気分の取り込み、非公開領域の戻し、年齢の確認、プロフィールのアプリ設定、通報、リアクションした人の通報、いまのbotたんの画像）は扱っていない（issue #478の洗い出しB）。
- 確認した範囲：振り分け・接続先の決め方・経由したAppViewの扱い・ハンドルの解決先の推定・文言（日本語・英語）・PDSの記憶・動画の送信・リアクションの保存先の確認は単体テストで確かめた。ログイン・登録の開始とアカウントの切り替えは、OAuthのライブラリを差し替えないChromiumのE2E（通信だけをモック）で、ハンドルの解決先・利用者のサーバー・Nagiの登録先・PLCの名指しを確かめた。投稿・リアクション・編集・削除・下書き・フィード・起動時の復元は、通信をモックしたE2Eで確かめた。
- 未確認：本番のサーバーの障害時に、ログイン中のAppViewの呼び出しが実際にどの応答（`UpstreamFailure` か、PDSの503か）を返すか。iOS Safari・Android Chromeの実機での表示と、読み上げソフトでの読み上げ。

## 稼働状況への導線とフィードの読み込みの失敗（UI-27・FEED-32）

確認：2026-12-21、change `add-status-page-links`（issue #488）

- 解消：フィードの初回の読み込みと無限スクロールの失敗が、`Failed to fetch` などの生の文を出していた。UI-24の文言にした（feed-thread の設計D20）。
- 方針の変更：change `name-unreachable-servers-in-errors` の「障害情報へのリンクは置かない」を、Nagiのサーバーが原因の失敗に限って取り消した（ui-platform の設計D16）。
- 残した項目：ログイン中は、AppViewの障害でも利用者のサーバーとどちらの応答か決めきれないことが多く、その失敗にはリンクが出ない（UI-26の節を参照）。フッターからは辿れる。
- 残した項目：ニュース・ブログの一覧・年表など、フィード以外の一覧の読み込みの失敗は、生のエラー文を出すことがある。
- 残した項目：表示中の失敗の文言は、出したときの表示言語のまま残る。言語を切り替えると、添えたリンクだけが先に切り替わる。
- 確認した範囲：リンクの要否・URL・通知の置き換え・フィードの文言は単体テストで、フッター3か所（日本語・英語、320〜1280px）、フィード・下書き・リアクション・登録・起動時の復元の案内のリンクの有無と属性はChromiumのE2Eで確かめた。
- 未確認：ステータスページそのものの表示と、実際の障害中の見え方。iOS Safari・Android Chromeの実機と、読み上げソフトでの読み上げ。

## 絵文字の解説の確認境界

[add-emoji-explanations](changes/add-emoji-explanations/design.md) で、本文とリアクションのカスタム絵文字にbotたんの解説を出すようにした（[EMOJI-09](specs/emoji-tags/spec.md#emoji-09)）。解説を書くのはAppView（bot-tan-core）で、列の追加のマイグレーション・lexiconの公開・AppViewのデプロイは、クライアントのPRとは別に行う。それまでは照会が失敗するか空になり、クライアントは解説が無いときと同じく `:名前:` だけを出す。解説の書き方は2026-12-21に、元ネタを最優先にし、作品名・キャラ名をWeb検索の根拠で裏取りする方式に改めた。AppViewのワーカーは検索の設定（`NAGI_EMOJI_EXPLAIN_SEARCH`）を入れるまで動かない。検索は有料のExa liteを使い、累計1,500回で止める方式に決めた（2026-12-21）。Exaの残高（$16.19）で足り、追加のチャージは要らない。生成の有効化は、サンプルの確認とマージの後にオーナーが行う。性別・容姿・差別などに関わる語を含む解説は確認待ちにする（語の一覧で見るので、一覧に無い言い換えは止められない）。解説の長さは、短い版（ホバー・タップ・長押し）と長い版（えもじずかん）の2本立てに決めた（2026-12-21、[API-35](specs/appview-protocol/spec.md#api-35)）。短い版は同日、日本語60字・英語160文字までから、日本語60〜80字・英語160〜210文字の目安に改めた。ローカルのGemma（本番と同じ12B QAT）で数件を書いて長さが目安に入ることを確かめたが、本番での品質と、既存の絵文字すべてを書き終えるまでの期間は未確認。ChromiumのE2Eテストで、ホバー・キーボード・タッチの単タップ（本文）と長押し（リアクション）（CDPのタッチ入力）、文字を選んでいる間のタップ、英語表示、問い合わせのまとめ、選ぶUIでの非表示、解説の報告を確認した。iOS Safari・Android Chromeの実機での本文の絵文字の単タップと長押し（文字選択・画像のメニューとの関係）は未確認。

解説の報告（[EMOJI-12](specs/emoji-tags/spec.md#emoji-12)・[API-36](specs/appview-protocol/spec.md#api-36)）は、AppViewの報告の表（マイグレーション）・lexiconの公開（permission setに `reportEmojiExplanation` を加えたもの）・デプロイの後に使える。それまでは送信が失敗し、失敗の文言を出す（解説の表示には影響しない）。permission setの更新が認可サーバに届くまで、ログイン中の人には再ログインが要る旨を出すことがある。運営への通知（Discord）は確認待ちの解説と同じ通知先を使う。

報告に添える正しい元ネタ（`hint`、[add-emoji-report-hint](changes/add-emoji-report-hint/design.md)、2026-12-21）は、AppViewの受け取り・Discordへの掲載・承認による作り直しを bot-tan-core で別に実装する。それより先にクライアントだけが出ると、報告は受け付けられるが `hint` は読まれずに失われる（bot-tan-core 0200caf5 の入力処理は `emoji` と `reason` だけを読む）。同じ人が `hint` 無しで送り直したときに前の記入を残すか、2人目以降の `hint` を運営にどう見せるか（通知は最初の報告だけ）、記入の保存期間とデータ削除での扱いは、AppView側で決まってから主仕様に書く。 [API-32](specs/appview-protocol/spec.md#api-32)

同じchangeで、ミュートした絵文字を投稿の本文（お知らせの本文を含む）と本人のふりかえりで `:名前:` の文字にした（[EMOJI-07](specs/emoji-tags/spec.md#emoji-07)）。それまでの主仕様は画像のまま表示するとしていた（moderation-privacy D7）。投稿欄のプレビューや共有画像など、本文の描画（`InlineRuns`）を通らない場所は対象にしていない。

## 解説の更新の反映（issue #480）の確認境界

解説が直った後もホバーだけが古い解説を出していた件は、クライアントとAppViewの両方に原因があった。クライアントでは、ずかん・詳細・おすすめで受け取った解説をホバーの版に反映するようにした（[EMOJI-09](specs/emoji-tags/spec.md#emoji-09)、emoji-tags D11）。AppViewでは、解説を含む応答（`getEmojiExplanations`・`getEmojiGuide`・`getEmojiCard`）を `max-age` から `no-cache` に変える（[API-32](specs/appview-protocol/spec.md#api-32)、bot-tan-core 側のPR）。AppViewのデプロイまでは、開き直してもホバーが最大5分前の解説になることがある。

残した項目：ページを開いたままで、ずかんを見ずに同じ絵文字へホバーし直したときは、EMOJI-09 の「一度引いた解説は問い合わせ直さない」に従い、開き直すまで前の版を出す。開いている間も一定時間で問い直すかは、決めていない。

vitestで、ずかんの一覧・検索・詳細の応答がホバーの版を置き換えること、解説だけ引けないときは消さないこと、遅れて届いた照会の応答で戻さないことを確かめた。ChromiumのE2E（日英）で、ホバー → 詳細で直った版を受け取る → ホバーし直すと直った版が出て、照会を問い直さないことを確かめた。AppViewは使い捨てのPostgresで、3つの応答が `no-cache` とETagを返し、解説を書き換えると `If-None-Match` 付きでも新しい解説を返すことを確かめた。本番での確認は、AppViewのデプロイ後に行う。

## `:` 候補の意味の確認境界

[show-emoji-suggestion-meaning](changes/show-emoji-suggestion-meaning/design.md)（2026-12-22、issue #491）で、`:` 候補の下端に、選ばれているカスタム絵文字の名前と解説の短い版を出すようにした（[EMOJI-14](specs/emoji-tags/spec.md#emoji-14)）。EMOJI-09 の「`:` 候補には出さない」はこのとき取り消した。意味は既存の解説の照会（API-32）から引く。AppView の検索応答に意味を含める bot-tan-core #380 は未着手で、入ったら差し替える（emoji-tags D13）。それまでは選ばれている候補ごとに照会が走る（80msでまとめ、一度引いた分は問い直さない）。

ChromiumのE2Eテストで、矢印キーとホバーでの追随、Enterでの確定、英語表示と英語の解説が無いときの名前だけ、取得中・取得の失敗で高さが変わらないこと、Unicode絵文字で下端を出さないこと、Escで閉じること、ホイールでのスクロールがホバーで戻らないこと、止まったカーソルの上に候補が出ても最初の候補のままであること、@メンションの候補がホバーで動かないこと、タッチのタップで即確定することを確認した。スクリーンリーダー（VoiceOver・NVDA・TalkBack）の実機での読み上げ（`aria-live="polite"` と `aria-busy`）、iOS Safari・Android Chromeの実機でのタップ、英語の短い版が3行に収まらないときの省略の見え方の評価は未確認。

## 解説から詳細への入口の確認境界

[link-emoji-explanation-to-guide-details](changes/link-emoji-explanation-to-guide-details/design.md)（2026-12-22、issue #507）で、解説のポップオーバーとリアクションの文脈メニューから、えもじずかんの詳細を開けるようにした（[EMOJI-09](specs/emoji-tags/spec.md#emoji-09)・[EMOJI-16](specs/emoji-tags/spec.md#emoji-16)）。ChromiumのE2Eで、ホバーからボタンへ移る猶予・キーボードの移動・タッチの単タップ（本文）と長押し（リアクション）（CDPのタッチ入力）を確認した。iOS Safari・Android Chrome の実機での、吹き出しのボタンのタップと長押しメニューの項目は未確認。

## リアクションのおすすめ絵文字の確認境界

[add-reaction-emoji-suggestions](changes/add-reaction-emoji-suggestions/design.md)（2026-12-22、issue #493）で、ポストとブログのリアクションのパレット最上部に「おすすめ」1行を加えた（[EMOJI-15](specs/emoji-tags/spec.md#emoji-15)）。候補は AppView の `com.suibari.nagi.suggestEmojis`（bot-tan-core #393）から引く。lexicon と permission set への追加は公開済みであることを、lexicon の権威の PDS で確かめた（2026-12-22）。本番の AppView にデプロイ済みか、本番のセッションで実際に候補が返るかは、このリポジトリからは確かめていない。権限を持たない既存のセッションでは、ログインし直すまで行が出ない（API-38）。

ChromiumのE2Eテストで、開くまで引かないこと・送るのが URI と件数だけであること・候補を絞る除外（自分のリアクション・全体非表示）・ブログに出してこっそりに出さないこと・押すとすぐに送ること・ホバーの意味（日英、英語の解説が無いときの名前だけ）・読み込み中と失敗で高さが変わらないこと・候補なし・API が無いときに行を隠すことを確認した。ミュートの除外は単体テストで、文脈メニューからのミュートで行から消えることはE2Eで確認した。候補の顔ぶれ（意味の合い方）は AppView の意味検索に依存し、本番データでは見ていない。iOS Safari・Android Chrome の実機でのタップは未確認。

[widen-reaction-suggestions](changes/widen-reaction-suggestions/design.md)（2026-12-22、issue #506）で件数を最大6つ・1行の列数までにし、読み込み中をスピナーと文に変えた。ChromiumのE2Eテストで、PC幅で6つが1行に並ぶこと、375px 幅・絵文字の大きさ「大」で4つに減って折り返さないこと、スピナーが候補・失敗・候補なしに差し替わって残らないこと、読み込み中と候補・失敗で行の高さが変わらないことを確認した。開いたままウィンドウ幅を変えて列が減ったときに後ろの候補が隠れる見え方は確かめていない。

`:` 候補の意味（EMOJI-14）は、#380 の後も解説の照会（API-32）から引いている。#380 で検索の応答に意味が入ったが、差し替え（emoji-tags D13）はこの change では行っていない。

## えもじずかんの確認境界

[reorganize-emoji-page](changes/reorganize-emoji-page/design.md) の第2段階で、絵文字ページに「えもじずかん」を加えた（[EMOJI-11](specs/emoji-tags/spec.md#emoji-11)）。一覧はAppViewの `getEmojiGuide`（[API-33](specs/appview-protocol/spec.md#api-33)）が返し、AppViewのデプロイとlexiconの公開はクライアントのPRとは別に行う。それまではずかんの取得が失敗し、失敗の文言と「もう一度」を出す。2026-12-21に、上に最近登録された絵文字、下によく使われている絵文字（直近90日のリアクションで使った人の多いもの。並びは開くたびに混ぜる）を並べる形に改め、「ほかの絵文字を見る」はやめた。ChromiumのE2Eテストで、未ログインの表示、ログインへの導線と戻り先、お気に入りの追加・解除、ミュートの除外、並びを混ぜること、解説の報告、失敗、英語表示をモックで確認した。本番のデータでの見え方（よく使われている絵文字が30個に満たない時期、使われる絵文字の偏り、1人が一度にたくさん登録したときの新着）と、リアクションの集計の負荷（索引の無い列での集計を60秒の共有キャッシュで抑えている）は未確認。

2026-12-21の [add-emoji-guide-search](changes/add-emoji-guide-search/design.md) で、新着の上に検索を加え、各セクションを8個からにした。よく使われている絵文字の100件の取得は、AppViewの `popularLimit` の上限の引き上げ（60→120、bot-tan-core の別PR）の後に通る。それまでは毎回400で断られ、60件で取得し直す。API-33の上限の記述は、その反映に合わせて改める。検索の当たり方と、解説の付いた絵文字が結果に占める割合は、本番のデータでは未確認。

検索結果はミュートした相手の絵文字も除くが、よく使われている絵文字と新着は、これまでどおり絵文字ミュートと全体非表示だけを除く。API-33は「ミュートはクライアントが除く（PROFILE-05）」としており、一覧でも相手のミュートで除くかは未決定。 [EMOJI-11](specs/emoji-tags/spec.md#emoji-11)

2026-12-22の [add-emoji-guide-details](changes/add-emoji-guide-details/design.md)（issue #494）で、カードに「くわしく」を加え、詳細ダイアログで作者と似た絵文字を出した（[EMOJI-16](specs/emoji-tags/spec.md#emoji-16)・[EMOJI-17](specs/emoji-tags/spec.md#emoji-17)・[API-40](specs/appview-protocol/spec.md#api-40)）。材料はAppViewの `getEmojiCard`（bot-tan-core #381）で、AppViewのデプロイより先にクライアントが出ると、詳細の似た絵文字の部分が失敗表示になる（解説は出る）。上のとおり一覧ではミュートした相手の絵文字が残るので、その絵文字の詳細を開くと作者行だけが出ない。ChromiumのE2Eテストで、一覧では引かないこと、1回だけ引くこと、一覧の位置、順番、作者行の出し分け（表示名あり・なし・停止中・削除済み・ミュート）、ホバー名刺がダイアログの上に出ること、似た絵文字での切り替え、ミュートの除外、空のとき、失敗と再試行、英語表示、詳細からのお気に入りと報告、報告をEscで閉じても詳細が残ることをモックで確認した。本番のデータでの似た絵文字の質、タッチの実機でのタップでの遷移、スクリーンリーダーでの読み上げは未確認。コメントの置き場所は部品のスニペットとして用意しただけで、中身と並びの確認は #497 で行う。

## developのPreview（nagi-dev）の確認境界

確認：2026-12-22、change [add-develop-preview-origin](changes/add-develop-preview-origin/design.md)（issue #500）

- 確認した範囲：originの解決（本番は環境変数を読まない、Previewで `NAGI_CLIENT_ORIGIN` あり・なし、不正値と本番originの拒否）、metadataの内容、`/client-metadata.json` の応答、`vercel.json` のホスト条件付きnoindexは単体テストで確かめた。
- 未確認：Vercelのホスト条件付きヘッダーが実際に `nagi-dev.suibari.com` にだけ付くこと、Vercelの設定（`develop` だけの `NAGI_CLIENT_ORIGIN`、Previewの `PUBLIC_VAPID_KEY` が空、Deployment Protectionの無効化、System Environment Variables）、DNSと証明書、AppViewのCORSが `https://nagi-dev.suibari.com` を許すこと、実際のOAuthのサインイン・復元・ログアウト。デプロイ後にオーナーが確かめる（[SEO-16](specs/seo-deployment/spec.md#seo-16)・[AUTH-01](specs/auth-session/spec.md#auth-01)）。
- 解消（2026-12-24、#528）：Vercel Web Analyticsを外したため、Previewの閲覧とOAuth診断はどの解析にも記録しない。
- 残した項目：AppView API・lexicon・DB変更の後方互換（[API-37](specs/appview-protocol/spec.md#api-37)・[API-38](specs/appview-protocol/spec.md#api-38)）は運用の原則で、既存のクライアントの全画面が項目の欠けに耐えるかは調べていない。正本をbot-tan-coreへ移すかは別issueで判断する。

## おたすけの絵文字候補の確認境界

確認：2026-12-22、change [add-assist-emoji-suggestion](changes/add-assist-emoji-suggestion/design.md)（issue #492）

- 確認した範囲：候補を1件だけ選ぶこと・問いかけで出さないこと・ミュートと全体非表示の除外・表示言語の意味は単体テストで、吹き出しの候補・カーソル位置への挿入・選択範囲を消さないこと・入れた後の聞き直し・候補のための問い合わせが増えないこと・英語表示・候補の無い応答と項目の無い応答・IME変換中に押せないこと・執筆ページでの挿入は、ChromiumのE2Eテスト（AppViewはモック）で確かめた。AppView側は、bot-tan-coreの別PRの単体テストと、使い捨てのPostgresでの検索・しきい値・ミュートの除外のテストで確かめた。
- 未確認：AppViewのデプロイとlexiconの公開（bot-tan-core、クライアントより先、[API-37](specs/appview-protocol/spec.md#api-37)）。それまではクライアントは候補を出さず、ひとことだけを出す（[API-38](specs/appview-protocol/spec.md#api-38)）。
- 未確認：本番の絵文字と実際の埋め込みで、日本語・英語の書きかけに合う候補が出るか。しきい値（0.48）は #380 の評価の合成した文（日英各10本）から決めた値で、英語の文は10本中4本にしか候補が出ず、距離だけでは外れを防ぎきれない（日本語で 0.383 の外れがある）。運用で詰める（[API-39](specs/appview-protocol/spec.md#api-39)）。
- 未確認：iOS Safari・Android Chromeの実機で、候補を押してもキーボードが閉じず、キャレットが保たれること。スクリーンリーダーの実機での読み上げ。

## アクティビティ解析のスイッチの確認境界

確認：2026-12-23、change [add-activity-analysis-switch](changes/add-activity-analysis-switch/design.md)（bot-tan-core #407）

- 確認した範囲：スイッチの値の取り込み（知らない機能の名前・真偽値でない値の無視、同じアカウントの再試行で値を保つこと、アカウントの切り替えで既定へ戻すこと）、PC・スマホのメニューから「アクティビティ」を外すこと、まとめた点に年表の更新を数えないこと、引き継ぎの `activity_analysis_paused` の分類は単体テストで確かめた。設定画面・止めているときのメニュー・`/diary` の案内は、AppViewをモックした画面で、ライト・ダーク、PC・スマホの幅で見た目を確かめた。AppView側は bot-tan-core #410 の単体テストと使い捨てのPostgresのテストで確かめた。
- 未確認：AppViewのデプロイと、表 `nagi.activity_analysis_pauses` の本番への適用（bot-tan-core、クライアントより先、[API-37](specs/appview-protocol/spec.md#api-37)）。それまではスイッチを押せず、メニューもこれまでどおり出る（[API-38](specs/appview-protocol/spec.md#api-38)）。
- 未確認：別の端末で止めた結果は、次に設定を読み直すまで反映されない。起動直後の設定の取得を終えるまでの一瞬、メニューに「アクティビティ」が出る（中身はAppViewが返さない）。
- 残した項目：プライバシーポリシーへの追記は、オーナーの確認後に別に行う。

## botたんの自動機能のスイッチの確認境界

確認：2026-12-23、change [add-bot-automation-switches](changes/add-bot-automation-switches/design.md)（bot-tan-core #405）

- 確認した範囲：メニューから「ラジオ」を外すこと、空の「もっと見る」を出さないこと、「開催中」を止めること、ラジオを止めたときに最新放送を読まないこと、リアクションの「おすすめ」を問い合わせないこと、設定の並びは単体テストで確かめた。設定画面・止めているときの `/radio` は、AppViewをモックした画面のE2Eと、ライト・ダーク、PC・スマホの幅の見た目で確かめた。サーバー側は bot-tan-core と bot-tan-youtuber の単体テストと使い捨てのPostgresのテストで確かめた。
- 未確認：AppViewのデプロイと、表 `affirmative_bot.feature_opt_outs` の本番への適用（bot-tan-core、クライアントより先、[API-37](specs/appview-protocol/spec.md#api-37)）。それまではスイッチを押せず、機能はこれまでどおり動く（[API-38](specs/appview-protocol/spec.md#api-38)）。
- 未確認：別の端末で止めた結果は、次に設定を読み直すまで反映されない。起動直後の一瞬、「ラジオ」と「開催中」が出ることがある。

## 名刺の候補の確認境界

確認：2026-12-23、change [add-business-card-approval](changes/add-business-card-approval/design.md)（bot-tan-core #406）

- 確認した範囲：候補から名刺を作ること、置き換わった候補の判定は単体テストで確かめた。通知画面の候補・非表示の確認・設定の「Nagiの名刺」・名刺を止めたプロフィールは、AppViewをモックした画面のE2Eと、ライト・ダーク、PC・スマホの幅の見た目で確かめた。サーバー側は bot-tan-core の使い捨てのPostgresのテストで、選ぶまでプロフィールが変わらないことを確かめた。
- 未確認：AppViewのデプロイと、表 `nagi.actor_card_candidates`・列 `withdrawn_at`・通知の種類 `cardCandidate` の本番への適用（bot-tan-core、クライアントより先、[API-37](specs/appview-protocol/spec.md#api-37)）。それまでは名刺のスイッチを押せず、候補も出ない（[API-38](specs/appview-protocol/spec.md#api-38)）。
- 未確認：アバターのホバーで名刺を出さないことは、AppViewがプロフィールに名刺を返さないことに頼っており、画面では確かめていない。別の端末で選んだ結果は、次に読み直すまで反映されない。

## カット編集した動画を読み込めない（issue #519）の確認境界

確認：2026-12-23、change [name-video-read-failures](changes/name-video-read-failures/design.md)。更新：2026-12-24、change [read-video-metadata-from-container](changes/read-video-metadata-from-container/design.md)

- 報告：iPhoneの画面収録（HEVC）は送れるが、iPhoneでカット編集したものは「動画を確認中…」の後に「この動画を読み込めませんでした」になる（[MEDIA-03](specs/media-processing/spec.md#media-03)）。
- 確定（2026-12-24、報告者の再試行）：出た文言は「読み込みが15秒以内に終わりませんでした」。デコードの失敗ではなく、ブラウザが15秒以内に `loadedmetadata` を返していない。未編集は送れ、カット編集したものだけが落ちる。編集前後ともHEVC。
- 試した範囲：ffmpeg（libx265、`hvc1`）で、edit list付きのtrim（キーフレームの途中から切る）、moovが末尾、空のedit、edit list無しのtrim、負のcomposition offset、`hev1` タグ、回転メタデータ、timescale 600、fragmented MP4 を作り、PlaywrightのWebKit（Linux版、GStreamer）に読ませた。どれも長さと縦横を正しく返し、再現しなかった。Chromium（Playwright同梱）はHEVCをデコードできず（縦横が0）、比較に使えない。10bit（Main10・HLG）はLinux版WebKitが落ちたが、GStreamer側の問題で、iPhoneとは関係しない。
- 対処（2026-12-24、[MEDIA-08](specs/media-processing/spec.md#media-08)）：要素の読み込み方をiOS向けにそろえ、要素が5秒以内に答えなければMP4・MOVのボックスから長さと縦横を読む。ffmpegで作ったHEVC（moov末尾のtrim、faststartのtrim、回転、fragmented、音声のみ）で、ボックスの値がffprobeと、PlaywrightのWebKit（Linux版）の要素の値と一致することを確かめた。
- 未確認：iPhoneのSafari（AVFoundation）で時間切れになる原因。要素の読み込み方の変更で直るのか、ボックスの経路で通るのか、iPhone実機と実ファイルでは確かめていない。どちらで通ったかは画面では区別できない。
- 再試行で確かめる境界：本番に入ったら、報告者にカット編集した動画をもう一度添付してもらう。①5秒ほどで送信へ進み、変換まで終われば解決。②送信後に「動画を変換できませんでした」になれば、ボックスは読めたが動画サービスが変換できない（ファイル自体の問題）。③まだ15秒で「読み込みが15秒以内に終わりませんでした」になれば、ボックスも読めていない（ボックス形式でない、壊れている、長さの無いfragmented MP4、ファイルを読み出せない）。③のときは実ファイルが要る。あわせてiOSのバージョンと、エラーまでの時間を聞く。
- 残した項目：形式・300MB・10分の基準と、15秒・文言は変えていない。ボックスで通した動画は、送る前にブラウザでのデコードを確かめていない。

## CDN Requestsの削減（Vercel Analyticsの削除と静的ファイルのキャッシュ）の確認境界

確認：2026-12-24、change [reduce-cdn-requests](changes/reduce-cdn-requests/design.md)（issue #528、親 #527）

- 確認した範囲：`@vercel/analytics` の依存と読み込みを外したこと、OAuth・Pushの診断がUmamiへ固定パス（`/oauth`・`/push`）で送られることは単体テストで確かめた。`vercel.json` の規則は、Vercelの `@vercel/routing-utils` で変換でき、対象のパスと値、除外するパス（`/service-worker.js`・`/_app/env.js`・HTML・`/api/`）、規則が重ならないこと、欠けたファイルが `no-store` の404へ回ることを単体テストで確かめた。
- 未確認：本番でハッシュパス配下の `/view` への送信が止まること、対象のファイルの `Cache-Control` が変わること、Cloudflareの再検証の回数が下がること、本番の欠けた画像が `no-store` の404になること。Previewとデプロイ後にオーナーとCloudflareの実測で確かめる（[SEO-18](specs/seo-deployment/spec.md#seo-18)）。
- 未確認：OAuth診断が本番のUmamiに届き続けること。デプロイ後にUmamiのイベント一覧で `oauth_*` を確かめる。
- 残した項目：Vercel Web Analyticsの過去の集計はVercel側に残る。Preview（nagi-dev）の閲覧と診断は、どの解析にも記録しなくなった。プライバシーポリシーの第9条からは、この集計の記述を2026-12-25に外した（#532、下の「Cloudflare Workersへの移行の確認境界」）。

## Cloudflare Workersへの移行の確認境界

change [move-hosting-to-cloudflare-workers](changes/move-hosting-to-cloudflare-workers/proposal.md)（#532）。Vercel Web Analyticsは #528 で外れたため、Workersで読み込めない問題は無くなった。

- 解消（2026-12-25、#532）：本番がWorkersからの配信になった後も、プライバシーポリシー（日英）の第6条はホスティング事業者をVercelとし、第9条は以前利用したVercel Web Analyticsに残る統計を削除の対象外に挙げていた。オーナーの指示で、ホスティング事業者をCloudflareに替え、Vercel Web Analyticsの記述を外した。更新日は2026-12-25（MOD-05）。

確かめていないこと：本番のゾーンの設定でブラウザ向けに長いCache-Controlが付く静的ファイル（`/robots.txt`・`/client-metadata.json`・画像など）に、Workersの静的アセットでも同じ設定が効くか。ダッシュボードで付けたroute・カスタムドメインが、設定ファイルにrouteの無い `wrangler deploy` で残るか。どちらもnagi-devで確かめる（`worker/README.md`）。

## confidential clientの確認境界

確認：2026-12-24、change [make-oauth-client-confidential](changes/make-oauth-client-confidential/design.md)（issue #534、bot-tan-core #425）

- 確認した範囲：単体テストで、metadataの切り替え、署名を足す要求の見分け、切り替え直後の送り直し、署名を得られないときの扱いを確かめた。実物の `OAuthServerAgent` を使っている。AppViewの署名の口は単体テストで確かめた。実機は、このブランチのPreview（`nagi-client-git-suibari-impl-nagiclient-534-…`）で確かめた。検証用の鍵とブランチの署名の口を開発機で動かし、トンネル越しにつないだ。公式PDS（`bsky.social`）とNagiのサーバー（Tranquil v0.10.0）の両方で、次の4つを確かめた。
  - 公開クライアントでのログイン。
  - 公開鍵を入れて再デプロイした直後の更新。Tranquilは署名付きの要求を拒み、同じ更新のトークンで署名を外した送り直しが通った。公式PDSは署名付きのまま通った。
  - 認可サーバーが切り替えを読み込んだ後の格上げ。Tranquilでは、セッションの `client_auth` が `private_key_jwt` になり、期限が14日から90日（使わない期間の上限。全体は730日）に延びた。
  - confidential clientとしての新規ログインと、ログアウト時の署名付きの失効。
- 確かめられなかった範囲：nagi-devは使っていない。署名の口が本番のAppViewにまだ無く、nagi-devのビルドはdevelopから作られるため。公式PDSで、切り替え前に読み込んだ古いタブの更新が拒まれることは、実機では確かめていない。ソースと単体テストに頼る。公式PDSのセッションの期限（2年）は外から見えないので確かめていない。
- 分かったこと：Previewの `NAGI_CLIENT_ORIGIN` は、`develop` だけでなくすべてのPreviewに設定されている（2026-12-24、Vercelの設定。[AUTH-01](specs/auth-session/spec.md#auth-01) はdevelopだけと定める）。そのため、ほかのブランチのPreviewもnagi-devの `client_id` を名乗り、nagi-devへ移動する。検証では、このブランチにだけブランチ単位の値を一時的に入れ、終わってから消した。
- 分かったこと：切り替え前に読み込んだ古いタブは、Tranquilが切り替えを読み込んだ後、APIを呼ぶたびに署名なしの更新を送り、拒まれ続けた（フィードの画面でおよそ6秒ごと）。更新のトークンは消費されず、保存したセッションも残った。読み込み直したタブで、同じトークンの署名付きの更新が通った。拒否（`invalid_client`）はAUTH-23の一時的な失敗に当たらないので、試し直しの間隔は広がらない。本番で切り替えると、開いたままの古いタブの数だけ、読み込み直すまで認可サーバーへの要求が続く。
- 既存の不整合（この変更の前から）：Tranquil v0.10.0の失効は、更新のトークン（またはtoken_id）を受け取ったときだけセッションを消す。ライブラリはログアウトのときにアクセストークンで失効させるので、Nagiのサーバーのアカウントは、ログアウトしてもサーバー側のセッションが残る。公式PDSはアクセストークンでも失効させる。confidential clientではセッションが最長730日になるので、残る期間も延びる。直すには、Tranquilを直すか、ログアウトのときにクライアントが更新のトークンも失効させる必要がある。どちらにするかは未決定。
- 既存の不整合（この変更の前から）：Tranquil v0.10.0は、認可コードの交換で、コードを消費してからDPoPのnonceを確かめる。nonceの有効期限は5分。そのため、PARから許可を終えて戻るまで5分を超えると、ライブラリの送り直し（新しいnonce）がコードを失っていて、ログインが「ログインを完了できませんでした」で失敗する。もう一度ログインすれば通る。実機では、PARから戻るまで約9分44秒かかったログインで起きた。交換の要求は45ミリ秒の間に2回届き、どちらも完了しなかった。署名の有無に関係なく起きる。

## 英語表示のニュースの断り文と英訳（NEWS-13・NEWS-10）

確認：2026-12-28、change [split-news-entrance-by-locale](changes/split-news-entrance-by-locale/proposal.md)（issue #562）

- 解消済み（2026-12-28）：断り文（[NEWS-13](specs/news-chronicle/spec.md#news-13)）を、見出しとbotたんのコメントが英訳されて出る実態（[NEWS-10](specs/news-chronicle/spec.md#news-10)）に合わせた文面へ改めた。リンク先の記事が日本語であることも伝える。
- 未対応：日付別ページ（NEWS-09）は指定の範囲外なので断り文を出さない。Aboutのニュースの紹介と検索のニュースタブも、英語表示に残る。

## おるすばんbotたんのまとめ保持の副作用（FEED-33）

確認：2026-12-28、change [add-home-digest](changes/add-home-digest/design.md)（issue #566）

- 一度出したまとめは、通常の再取得で空が返っても「わかった」まで保持する（メモリだけ。再読み込みで消える）。空が返る理由は今のAPI（API-49）では区別できない。
- 許容する副作用：別の端末で「わかった」を押したあとも、この端末では押すか再読み込みするまで残る。載っている投稿が削除・非公開になって空が返っても残る。どちらもオーナー決定（2026-12-28）で許容し、AppViewが空の理由を返す対応はしない。
- 例外：「わかった」が409で作り直しが確定したあとの再取得が空なら閉じる（FEED-34）。
- 追随（2026-12-28、#566）：表示されなかった主因はOAuth権限漏れ（`getHomeDigest` / `ackHomeDigest` が permission set にもクライアントの基本スコープにも無かった）。基本スコープへ個別追加し、取得トリガー（定期5分・表示中のみ、復帰系60秒スロットル、初回失敗15秒再試行、Push即時）と診断計測（SEO-21、権限不足を分離）を足した。空が返る理由を区別できない点は変わらない。

## 告知するページのリンクカード（SEO-22）

確認：2027-01-01、change [inject-hatsunagi-page-ogp](changes/inject-hatsunagi-page-ogp/proposal.md)

- 解消（デプロイ後の確認待ち）：`/hatsunagi` の初期HTMLに、`title`・`description`・`og:title`・`og:description`・`og:url` を差し込むようにした。
- 未対応：`/emoji`・`/cards` は `/200` のままで、`title`・`og:title`・`og:description`・`og:url` が無い。外部へ告知する前に、文面を決めて差し込みへ移す必要がある。
- 未対応：`/hatsunagi/:did`・`/advent`・`/wrapped/:did/:year` は `og:title`・`og:description` を差し込むが、`title` と `og:url` が無い。
- 制約：12月は `/hatsunagi` のタイトルがその年の年号になる（おみくじ1枚のページと同じ年の決め方）。開始前に翌年の初凪を告知するときは、年の扱いを決める必要がある。
