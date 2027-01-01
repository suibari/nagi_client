# 検索・OGP・静的配信・デプロイ：設計判断

## この文書の役割

[spec.md](spec.md) が定める振る舞いについて、課題・採用判断・理由と制約を説明する。実装の行番号に依存せず、判断が変わるときに更新する。原文にない過去の議論や、採用されなかった案を推測で補わない。

## 設計判断

### D1: 索引許可をパス一覧からページのデータへ移す

**課題**：layoutの固定パス表は動的記事を扱いにくく、ルート追加時の追記漏れや中身の無いshellの索引を生む。

**採用判断**：loadがPageSeoを返すことを許可の合図とし、無い画面はnoindexにする。

**理由と制約**：sitemapも同じ実体集合へ揃える。SPA shellのnoindexを/blog全体へのヘッダーで実現すると静的記事も隠れるため、shellを返す経路へ限定する。

### D2: 共有先にも非公開の境界を適用する

**課題**：SNSのプレビューはログインした閲覧者と同じ保護を持たず、画像に本文や作者を入れるだけで情報が外へ出る。

**採用判断**：こっそり投稿はサイト共通画像へ戻し、保護対象の投稿は定型文で描画する。

**理由と制約**：アドベントも未来の日をURLから先読みさせない。画像の文字整形はsatoriの制約に合わせ、shortcodeや画像行をそのまま描かない。

通常投稿の共有画像では、画像要求時に公開の投稿ビューを取得し、この判定を通過した投稿の添付だけを確認する。画像と動画の両方を添付できるため、フィードでの表示順に合わせて画像から選ぶ。動画は既存のサムネイルを使う。添付を選べなければ同じ関数で本文カードを生成する。 [Blueskyの動画サムネイル実装](https://github.com/bluesky-social/social-app/pull/9877/files)

スレッドHTMLの共有画像は同一オリジンのバージョン付きURLを指す。添付によって形式・寸法が変わるため、HTMLの固定値を外し、画像レスポンスに実際の形式を付ける。新バージョンの投稿ビュー取得と画像レスポンスには `no-store` を使い、添付の公開条件を要求ごとに確認する。外部サービスでカードに保存済みの画像は、そのサービスの保存期間に従う。

### D3: レンダラーの取得先を外部入力に委ねない

**課題**：HostヘッダーやDB内の任意URLをfetchすると、画像生成が任意宛先への通信経路になる。

**採用判断**：shellは信頼済みVERCEL_URL、プロフィール画像は自前blob proxyから検証したDID/CIDを基準にする。

**理由と制約**：WebP等は対応するCDN JPEGへ置き換え、画像変換ライブラリを追加しない。失敗の影響を補助取得に閉じる。

投稿の添付画像はNagi/AppViewのblob proxy、動画のサムネイルはAppViewの動画プロキシとBlueskyの動画配信経路から取得する。取得先とリダイレクト先のオリジン・パスを検証する。添付は対応画像形式・転送量・取得時間の上限内で返す。画像を取得できなければ次の候補を試し、候補を使い切るか時間上限に達した時点で従来のカードへ戻す。

### D4: ビルドの例外を対象ルートへ限定する

**課題**：記事削除や索引API不調だけで全体のデプロイを止めたくないが、全エラーを許すと設定ミスも公開される。

**採用判断**：blogの限定404、ニュース未到達、検証用at://リンクだけを許容し、他の失敗は維持する。

**理由と制約**：CSP hashはSvelteKitに生成させ、メタ差し替えでscriptを増やさない。開発だけのHTTP許可はcommandで切り替え、任意mode名に依存させない。

### D5: Web Share TargetのPOSTと受信画面を分ける

**課題**：静的配信のSPAページは共有ファイルのPOST本文を読めない。汎用フォールバックを広げると未知URLの404と検索制御を崩す。

**採用判断**：`/share-target`のPOSTは同一originのService Workerだけで受けて端末内へ保存し、GETはVercelの限定rewriteで`/200`を表示する。受信ページはnoindex/nofollowとし、共有内容をqueryへ入れない。本文・画像を受ける新しいサーバーAPIは追加しない。

**理由と制約**：更新済みSWが必要であり、旧SWや未登録状態のPOSTを受信成功と扱わない。Pushのfetch以外のイベント処理を維持する。未知URLは引き続き404にする。画像を含む受信の認証・取り込み条件はPOST-11と投稿の主設計に記す。

### D6: アクセス解析にUmami Cloudを加える

**課題**：流入の多いGoogle検索からニュースへ来た人の動線を知りたいが、無料のVercel Web Analyticsはページ単位の集計だけで、ページ間の遷移・滞在時間が分からず、表示期間も1か月に限られる。HobbyプランではOAuth診断のカスタムイベントも記録されない可能性がある。

**採用判断**：Cookieを使わないUmami Cloudを加え、当面はVercelと併用する。`VERCEL_ENV` が `production` でサイトIDが設定されたビルドで `PUBLIC_UMAMI_WEBSITE_ID` を埋め込み、CSPの `script-src` に `cloud.umami.is` を加える。本番ホスト名で開き、Do Not Trackが無効な場合にこのホストからトラッカーを直接読み込む。クエリ文字列とハッシュは送らず、`identify` は使わない。OAuth診断は両方へ送る。

**理由と制約**：自サイト経由で中継すると、Umamiから見える送信元IPがVercelのものになり、訪問者の判定と地域の推定が崩れる。そのため直接読み込み、広告ブロッカーによる取りこぼしは許容する。クエリを捨てるとUTMと `/advent?day=` などの内訳を失うが、検索流入の詳細はGoogle Search Consoleで補う。送信内容を変えるときはプライバシーポリシー（MOD-05）も同時に改める。

2026-12-24、VercelのCDN RequestsがHobbyの上限（1M）に達したため、Vercel Web Analyticsを外してUmamiに一本化した（#527・#528）。Vercelのトラッカーは閲覧のたびに同一オリジンへ送信し、8日間で約1.1万回（月約4.2万回）をCDN Requestsとして数えていた。Umamiは `cloud.umami.is` へ直接送るので数えられない。OAuthとPushの診断もUmamiだけへ送る。PreviewではUmamiを読み込まない（SEO-17）ため、Previewの閲覧と診断はどこにも記録されなくなる。Vercelの過去の集計はVercelの表示期間に従って残る。本番がCloudflare Workersからの配信に移った後（2026-12-25、#532）、プライバシーポリシーのホスティング事業者をCloudflareに替え、Vercel Web Analyticsの記述を外した。

### D6a. 登録計測は認可とプロフィール保存に基づける

未ログイン確定後の参加CTAは共通の処理で計測する。表示中のタブで対象リンクが画面に入ったページ表示につき1回を計上する。複数の対象リンクも同じ分母に含む。設置ページ種別は許可表で決め、同じタブでCTAから直接ログイン画面へ進んだ場合に、次の認証操作で一度だけ使う。

認証操作の受付、認可URLの取得、OAuthコールバックの成功を分けることで、OAuthへ移動する前に止まった試行と、移動後にNagiのセッションを得られなかった試行を件数で比較できる。OAuth SDKが照合するアプリ用状態に、ログイン画面で選択した入口とCTA設置ページ種別を固定値で保存する。設定等からの再認可とセッション復元では経路を記録しない。古い登録用状態で戻った場合は初回保存の完了計測を引き継ぐ。 [経路別計測の設計](../../changes/archive/2026-12-01-track-signup-auth-path/design.md)

アカウント作成経由では、登録先の選択を開いた回数と登録先を選んだ回数も集計する。選択件数をクリック件数と比較し、OAuth開始件数を選択件数と比較することで、どの段階で件数が減るかを確認できる。両イベントに `auth_path=create_account` と設置ページ種別を付け、選択イベントだけに固定値の `hosting_provider` を付ける。開閉で設置ページ種別を消費せず、認証受付時に消費する。再試行も含むイベント件数として解釈する。 [AUTH-07](../auth-session/spec.md#auth-07)

既存のNagi利用者でもOAuth成功は計上する。登録完了は対象コールバックで得たセッションによるNagiプロフィールの初回保存成功で記録する。PDSへの条件付き保存で他のタブの保存を上書きせず、競合したタブは登録完了に数えない。EntrywayでAT Protocolアカウントが実際に作成されたかはOAuthの結果から確認できない。

スマホ幅では左サイドバーが消えるので、常に見えるヘッダーの入口をPCのサイドバーと同じ「ログイン / Nagiをはじめる」の参加CTAとして計測する。ヘッダーは常に画面に入っているため、モバイルのゲストではページを開いた時点で表示が計上され、本文のCTAまで読み進めたかは表示イベントから読めない。配置を区別する属性は送信項目とプライバシーポリシーの照合を増やすので設けず、比較はアカウント作成の試行件数と `auth_path` の内訳で行う。 [#324](https://github.com/suibari/nagi_client/issues/324)

イベントの発生画面にはSvelteKitのルートIDまたは固定パスを使い、参照元はイベント発生文書の外部HTTP(S)オリジンまでに絞る。OAuthをまたいで同じUmami訪問に紐付かない場合も、イベント属性で比較できる。独自の訪問者IDとイベント再送は設けない。集計値には再試行も入るため、割合を読む際は同じ期間の件数を比較する。

### D6b. OAuthセッション終了は削除の成立で数える

ブラウザーSDKはセッション削除を別タブにも通知する。従来の `oauth_session_deleted` は受信先でも送信されるため、手動ログアウトと意図しないセッション喪失の両方が重複して集計され得た。 [Issue #275](https://github.com/suibari/nagi_client/issues/275)

SEO-11では、ローカル削除の実行元で理由を判定する。削除と同じIndexedDBトランザクションで保存キーの有無を確認し、コミットが成功した場合に記録する。トランザクションが競合を直列化するため、Web Locksを使えないブラウザーでも同じ削除を複数件に数えない。SDK本来の削除通知は認証状態と復元用マーカーを同期するために使う。削除処理とデータベースへの接続点は `NagiOAuthClient` にまとめ、SDK更新時に実ブラウザーのテストで確認する。

ログアウト操作の種類は呼び出し元が渡し、SDKの失効エラーと同一アカウントのサインアウト処理を照合する。更新拒否はSDKのエラー型とOAuth応答の `invalid_grant` で判定する。発生画面のURLにアカウント情報が含まれ得るため、OAuth診断のページ欄には固定パス `/oauth` を使う。

更新拒否の `failure` は、同じページを開いている間に同じアカウントの更新が一時的に失敗していたかで `refresh-rejected-after-transient` と `refresh-rejected` に分ける。更新が認可サーバーに届いて回され、応答だけが失われると、手元の更新トークンは使い終えたものになり、次の更新が拒否される。この経路を、最初から拒否された場合（約14日の上限による満了を含む）と分けて見るためである。記録は端末に保存しないので、読み込み直した後の拒否は `refresh-rejected` に数える。イベントと項目の種類は増やさない。 [Issue #465](https://github.com/suibari/nagi_client/issues/465)

認可からの戻りで、ログインし直した同じアカウントの古いセッションをライブラリが消す分は、喪失に数えない。直前まで保存分が残っていた印でしかなく、失効が続いたように読めたためである。置き換えのイベントも送らない（オーナー承認、2026-12-28）。戻りの処理の間にライブラリが呼ぶ `revoke` だけを置き換えとする。2026-12-28より前の `oauth_session_lost_other` には置き換えが含まれるので、件数は単純に比べられない。 [Issue #564](https://github.com/suibari/nagi_client/issues/564)

診断には、失敗の段階（`stage`）、認可サーバーの `error`（`oauthError`）、説明文の分類（`reason`）、保存したセッションが残っているか（`storedSession`）を付ける。`error` と説明文は認可サーバーが自由に書けるので、端末の中で固定値に直し、当てはまらなければ `other` にする。段階が分からなければ `null` にし、推測で寄せない。理由の分からない失敗で確認を続けるときは、終わりの計測が届かないことがあるので、案内を出す時点で `oauth_restore_failed` を1回送る。再発したときの読み方は [auth-sessionの設計D20](../auth-session/design.md) にある。

### D6c. シェア操作は押した回数を許可値だけで数える

SEO-12では、シェアの操作を押した時点で `share_click` を送る。X・Blueskyのタブを開いたあと実際に投稿されたかは分からないため、シェアの成立数ではなく押した回数として扱う。宛先とシェアの種類は許可値だけに絞り、共有するURL・文・DIDを送らない。URL欄は他のイベントと同じく固定のルートIDにする。送信条件はSEO-08の登録イベントと同じ判定（`activeUmamiScript`）を使う（change [unify-share-actions](../../changes/unify-share-actions/proposal.md)）。

2026-12-10に `share_kind` へ `blog`・`news` を加えた。スレッドにはシェアの操作を置かないので `thread` は許可値にしない。ポストのメニューのURLのコピー（FEED-16・BSKY-17）はシェアの操作ではないため計測せず、プライバシーポリシーの範囲を広げない（change [add-page-share-and-post-url-copy](../../changes/add-page-share-and-post-url-copy/proposal.md)）。

2026-12-10に、いまのbotたんの画像（UI-18）の「Nagiに投稿」「画像を保存」も同じ `share_click` で数えるようにした。新しいイベント名を作らず、シェアの種類 `bot_now` と宛先 `save_image` を許可値に足して、既存の集計の形に合わせた（オーナーの指示）。「Nagiに投稿」は投稿欄を開く操作で「Nagiでシェア」と同じ意味なので、既存の `nagi` で数える。最初は端末の共有シートを使い宛先 `share_sheet` を足していたが、共有シートが Nagi へ届かないためオーナーの決定で外し、許可値からも除いた。画像・状態のラベル・時刻・本文は送らない（change [add-bot-now-image-share](../../changes/add-bot-now-image-share/proposal.md)、[#375](https://github.com/suibari/nagi_client/issues/375)）。

### D6d. ログアウトと通知OFFは認可からの経過日数とPush購読の遷移で見分ける

毎日使っていても突然ログアウトされる主因は、public clientのOAuthセッション全体の約14日の上限だと推定している。既存の `hoursSinceSuccess` は復元のたびに改まるため、上限による満了と異常を区別できなかった。通知OFFも、購読が外れた時点と経路が記録されていなかった。 [Issue #459](https://github.com/suibari/nagi_client/issues/459)

SEO-14では、callbackでセッションを得た時刻を、DIDをキーとして端末の `nagi.oauth.authorized-at` に保存する。SDKの保存するセッションには認可時刻が無いためである。複数アカウントの端末（AUTH-12）があるので、端末全体で1つの値にはしない。復元とトークン更新では改めない。ログアウト・データ削除・取り外しでは、終了の計測を送った後に消す。経過日数は14日の境界の前後を見分けられるよう0.1日単位で切り捨て、365日を上限とし、記録が無ければ `null` とする。callbackの失敗では、マーカーが以前のアカウントを指し得るので `null` にする。

SEO-15では、Pushの購読・解除・消失の検出・サーバー側の無効化の検出を、OAuth診断と同じくUmamiへ送る。Umamiのページ欄は `/push` とする。サーバー側の無効化は、AppViewがプッシュサービスの404・410で購読行のcapabilityを消した後、クライアントのcapabilityでの更新が `401 invalid_capability` で拒否されたことで検出する。AppView側の理由とは突き合わせない（理由コードは #461）。消失は登録の解除を始める前に1回送り、Service Workerの `pushsubscriptionchange` は画面が無いと送れないので計測しない。Pushの意思による自動の購読し直し（NOTIFY-16、issue #462）は、AppViewへの登録まで成功したときだけ `push_subscription_repaired` を送り、成功件数だけを数える（オーナー判断、2026-12-20）。同期は契機を受け取らず、起動・ログイン・アカウントの切り替えはどれも画面全体の読み込みから同じ同期を通るので、契機の項目は付けない。消失の後に購読し直した場合は、同じ同期で `push_subscription_lost` の後に送られる。

各イベントの読み方（期待どおりの満了と異常の見分け方）は change [measure-session-and-push-lifecycle](../../changes/measure-session-and-push-lifecycle/design.md) の「計測の見方」にまとめた。

### D7. Nagi Space とブラウザ用 favicon の角丸を揃える

共通 HTML の `rel="icon"` でブラウザ用の透過 PNG を参照する。既存の 96 × 96 px のアイコンから半径 21 px の角丸を作り、輪郭の透明度に中間値を付けて縮小表示でも滑らかにする。半径の比率は Nagi Space の元画像（512 × 512、`rx="112"`）に基づく。 [Nagi Space の元画像](https://github.com/suibari/nagi_space/blob/78889fcc33af040db14facd036b1181d049307b1/static/icons/icon.svg) [favicon 生成処理](https://github.com/suibari/nagi_space/blob/78889fcc33af040db14facd036b1181d049307b1/scripts/build-icons.mjs)

ブラウザ用に固有のファイル名を使うことで、更新した HTML から新しい URL で取得できる。ログイン画面や共有画像などの素材はそれぞれの配信経路で管理する。

### D8. ハッシュ付きビルド成果物を長期キャッシュさせる

**課題**：adapter-staticの成果物はVercelの既定で `max-age=0, must-revalidate` が付き、前段のCloudflareとブラウザが `/_app/immutable/` 配下のJSやCSSを読み込むたびにVercelへ再検証する。1画面で百前後のファイルを読むため、VercelのCDN Requestsの大半をこの再検証が占め、Hobbyプランの上限に近づいた。

**採用判断**：`vercel.json` で `/_app/immutable/` 配下だけに `public, max-age=31536000, immutable` を付ける。HTML、`200.html`、ハッシュの無い `static/` の画像・音声・フォントは対象にしない。

**理由と制約**：`/_app/immutable/` のファイル名には内容のハッシュが入り、内容が変わればURLも変わるため、長期キャッシュしても古い版が配信されることはない。ハッシュの無いファイルは同名で差し替えると古い版が残るので、キャッシュ期間を延ばす場合は別に判断する（D11で判断した）。Cloudflareの「Browser Cache TTL」はオリジンより短い値で上書きしないこと。

`vercel.json` の `headers` は応答のステータスを見ず、Vercel自身の404にも付く。2026-12-19、AppViewのデプロイフックによる再ビルドの切り替わり中に新しいチャンクへの要求が404になり、この長期キャッシュ付きの404をCloudflareが保持し続けたため、フィードの画面がチャンクを読めず500になった（#457）。再ビルドは記事の公開のたびに走るので、同じ競合は今後も起こりうる。そこで `/_app/immutable/` 配下でファイルが無い要求だけを rewrite で `api/missing-asset` に回し、`Cache-Control`・`CDN-Cache-Control`・`Cloudflare-CDN-Cache-Control` を `no-store` にした404を返す。Vercelはファイルを rewrites より先に返すので、存在するファイルの長期キャッシュは変わらない。関数が付けた `Cache-Control` は `headers` の値より優先される（プレビューで確認）。長期キャッシュを付けるパスを増やすときは、同じ404の扱いを加える（`api/_missing-asset.test.ts`）。

### D9. 共有画像のライブラリは実描画で確かめてから上げる

**課題**：依存の脆弱性修正（#434）で `@vercel/og` を 1.0.1 から 1.0.3 に上げたところ、本番の共有画像の関数がすべて、ハンドラに入る前に `FUNCTION_INVOCATION_FAILED` で落ちた（#445）。1.0.2・1.0.3 の Node 用ビルドは satori 0.33 系とともに harfbuzzjs を同梱するが、ESM のバンドル内で `require("fs")` を呼ぶため、読み込んだ時点で未処理の reject が起きてプロセスが終わる。既存のテストは `@vercel/og` をモックしていたため、この失敗に気づけなかった。

**採用判断**：`@vercel/og` は動作を確かめた 1.0.1 に完全一致で固定する（`^` を付けない。付けると lockfile を作り直したときに 1.0.3 へ戻る）。共有画像の関数は本物の `ImageResponse` で描き、PNG 1200×630 が返ることをテストする（`og/cards/card-render.test.ts`）。本番は GitHub Actions で毎日、5種の関数を日英で点検する（`scripts/check-share-images.mjs`）。引数なしで既定の画像への 307 になること（読み込みで落ちていない）と、点検に使えるデータがある種類では 307 に逃げずに PNG を返すことを確かめる。

**理由と制約**：1.0.1 が依存する satori 0.29.0 には、SVG のエスケープ不備（GHSA-wx4j-mvgx-mqwp、moderate）が残る。共有画像は SVG を外に出さず、resvg で PNG にしてから返す。1.1.0 以降（satori 0.65 以降）は読み込めるが、描画の変化を確かめていないので、上げるときは実描画テストと本番の点検に加え、各カードの見た目を確かめる。Vercel の関数は Node で動くため、点検は workerd ではなく Node の実行で行う。ふりかえりとおみくじは、期間外やデータが無い時期には読み込みの点検だけになる。

### D10. developのPreviewは公開のまま索引から外し、Pushを止める

**課題**：`develop` のPreviewを固定ドメイン `nagi-dev.suibari.com` で公開すると、検索エンジンに拾われうる。本番と同じAppViewにつながるので、Pushを購読すると本番の通知と重なり、共有URLや解析もPreviewの値になりうる。 [SEO-16](spec.md#seo-16) / [SEO-17](spec.md#seo-17)

**採用判断**：`vercel.json` にホスト条件（`has` の `host`）付きの規則を置き、`nagi-dev.suibari.com` の全パスに `X-Robots-Tag: noindex, nofollow` を付ける。PushはPreviewの `PUBLIC_VAPID_KEY` を空にして、既存の判定で購読を作らない。開いているoriginから作る共有URLはnagi-devになるのを許容し、canonical・OGP・sitemapは定数の本番originのままにする。UmamiはSEO-08の条件（本番ビルドかつ本番ホスト）のまま（2026-12-22 オーナー決定、change [add-develop-preview-origin](../../changes/add-develop-preview-origin/design.md)）。

**理由と制約**：Previewはアクセス制限をかけない方針で、noindexは索引の除外だけを担う。同じキーのヘッダーが複数の規則に当たったときの優先はVercelの文書に無いので、X-Robots-Tagを返す規則はすべてnoindexを含める（テストで固定）。どれが勝ってもnagi-devはnoindexになる。Pushを環境変数で止めるのは、コードに環境の分岐を増やさないため。共有URLは開いているoriginで作る作りで、Previewだけ本番へ書き換えると検証中のリンクが本番へ飛ぶ。Vercel Web Analyticsを外した（D6）ので、Previewの閲覧はどの解析にも記録しない。

### D12. どのページでも読むJSを少数のチャンクに束ねる

**課題**：D8の後も、`/_app/immutable/*` のCloudflareのミスが8日間で約9.9万回（月約37万回）あり、VercelのCDN Requestsの最大の要因だった（#527・#529）。Vite 8（Rolldown）の自動分割は、モジュールを「どのルートから使われるか」の組み合わせごとにチャンクへ分ける。SvelteKitは各ルートを別の入口として組むため、ルートレイアウトが使う部品も組み合わせの違いで細かく割れ、トップのHTMLが参照するJS・CSSは175ファイル（うち2KB未満が約120）になっていた。初回の訪問・bot・ヘッドレスのブラウザは、これを毎回すべて取得する。

**採用判断**：クライアントのビルドだけ、`build.rolldownOptions.output.codeSplitting.groups` で、SvelteKitのクライアント本体（`entry.js`）・ルート表（`app.js`）・ルートレイアウト（`nodes/0.js`）から静的importで辿れるモジュールを、依存パッケージの `vendor` と自前のコードの `app` の2つのチャンクに束ねる。辿れる範囲はRolldownの `getModuleInfo` でビルドのたびに求める。それ以外のモジュール（各ページだけが使う部品や遅延読み込み）はRolldownの自動分割のままにする（`src/lib/build/always-loaded-chunks.ts`）。トップの取得は実ブラウザで185ファイルから43ファイルになり、JS・CSSの合計（brotli）は約702KBから約610KBに減った。トップで読むモジュールの集合は変わらず、遅延ルートのコードは混ざらない。

**理由と制約**：束ねる対象は、もともとどのページでも最初に読むものだけなので、まとめても余分な取得は増えない。`vendor` と `app` を分けるのは、依存パッケージの更新が無いデプロイで `vendor` を再取得させないため。2つのグループは `vendor` を高い優先度にして先に取らせる（`app` のグループは依存を再帰的に取り込むため、優先度が同じだとパッケージも `app` に入る）。

ルート表（`app.js`）は束ねない。ルート表は全ルートを動的importで持つので、各ルートが静的importするチャンクに入れると、SvelteKitがHTMLに書く依存を集める処理（`find_deps`）が、ルートの依存を動的import側から先に訪問済みにする。その結果、トップの `modulepreload` と `<link rel="stylesheet">` が21ファイル分漏れ、漏れたCSSは読み込まれなくなった（実験で確認）。

次の案は採らなかった（数値は #529 のPRに残した比較表）。

- 共有回数だけで束ねる（`minShareCount: 2` など）：ファイル数は8〜85まで減るが、トップに遅延ルートのコード（26〜92モジュール）が混ざる。
- 小さいCSSのHTMLへのインライン化（`inlineStyleThreshold`）：SvelteKitは埋め込んだ `<style>` を外部CSSの `<link>` より前に置く。単独では見た目は変わらなかったが、上の束ね方と組み合わせると、ページの部品のCSSが `app` のCSS（tailwindを含む）より前に回り、`/news` の記事カードの `display` が変わった。束ね方だけでCSSは14ファイルになるため、組み合わせない。
- `bundleStrategy: 'single'`：ファイルは2つになるが、全ルートのコードを最初に読み（約972KB）、どの変更でも全体を再取得させる。

束ね方を変えたときは、トップの参照ファイル数に加えて、HTMLの `modulepreload` とCSSのリンクが静的importの閉包と一致すること、ページのCSSの規則がそろっていることを確かめる。CSSの並びは、`app` のCSSが部品のCSSより前になる（ルートレイアウトで `layout.css` を部品より先にimportする順と同じ）。主要な画面の計算済みスタイルが変わらないことは、PC・モバイル幅とライト・ダークで確かめた。

### D11. 共有画像はZorinの別サービスで描き、止まれば既定の画像へ劣化させる

**課題**：Vercel Hobbyの上限に近づき、Cloudflare Workers Freeへ移る（#527・#532）。Workers Freeは1要求のCPUが10msまでで、共有画像の描画（Zorinで1枚78〜188ms、Pi 5で580〜1,025ms）は収まらない。Workers Paid（$5/月）は使わない（2026-12-24 オーナー決定）。 [SEO-19](spec.md#seo-19)

**採用判断**：描画をZorin（suibari-zorin）の別サービスに出す（2026-12-24 オーナー決定）。コードはこのリポジトリの `og/` に置き、カードの関数（`og/cards/`）をworker_threadsで呼ぶ素のNodeのHTTPサーバーにする。同時2枚・待ち16件・受け付けから4.5秒で諦め、混雑・時間切れ・失敗は `no-store` の503で返す。前段（Vercelの `api/*-card`、移行後はWorker）は鍵のヘッダーを付けて中継し、5秒以内に画像が返らなければ保存させない307で `/nagi_ogp.jpg` へ逃がす。データはAppViewの公開APIから取る。キャッシュは前段のCDNだけで、カードの `Cache-Control` をそのまま返す。

**理由と制約**：AppViewはIndexerとAPIでビューを作るところで、OG生成は表示層の仕事なので、AppViewのプロセス・リポジトリには置かない（オーナー判断）。カードはクライアントのデザインの定数と `src/lib/og` の判定を使うので、このリポジトリに置けば写しが要らない。Zorinが止まると新しく作られる共有カードは既定の画像になり、外部サービスが保存したカードは戻らない。オーナーはこの劣化を受け入れた。`vercel.json` の外部rewriteはリクエストヘッダーを足せないため、中継は関数で行う。前段のCloudflareは `.png` のURLを既定でキャッシュするので、劣化の307には3種のCache-Controlの `no-store` を付ける（D8と同じ）。描画の取得はすべてZorinの1つのIPから来るため、AppViewのゲスト用レート制限（xrpc 毎分60回）に当たらないかを観察する。手順と観察項目は `og/README.md`。

### D12. Cloudflare Workers Freeでは vercel.json を表として、アセットに無い要求だけをWorkerで扱う

**課題**：Vercel Hobbyの上限に近づき、恒常費用を増やさずにCloudflare Workers Freeへ移る（#527・#532）。Workersには `vercel.json` も Functions も無く、`VERCEL_ENV`・`VERCEL_URL` も無い。 [SEO-20](spec.md#seo-20)

**採用判断**：静的アセットはCloudflareが先に返し（`not_found_handling: none`）、残りの要求だけをWorker（`worker/index.ts`）が扱う。Workerは `vercel.json` を取り込み、rewrite・redirect・headersをVercelと同じ意味で当てる（`worker/routes.ts`）。静的アセット向けには、ビルドの後に同じ表から `_headers`・`_redirects` を作る。`/api/spa` の差し込みとカードの中継は、Vercelの関数と同じ中身（`api/_spa-shell.ts`・`api/_og-relay.ts`）を使う。デプロイ先の判定はWorkers Buildsの `NAGI_DEPLOY_ENV`（AUTH-01）で、Umamiの本番の判定にも同じものを使う（SEO-08）。本番の切り替えはfail openのrouteで、DNSは変えない。

**理由と制約**：移行の間は2つの配信先が同じ表を使うので、片方だけを直す食い違いが起きない。rewriteを `_redirects` の200にしないのは、`_redirects` がファイルの有無にかかわらず先に効くため。`_headers` はWorkerの応答に付かないので、Workerが同じ規則を付ける。アセットの配信はパスの `:` を `%3A` に直して307を返すので、`/blog/did:*` だけWorkerを先に通す。Workerの応答はエッジに載らないので、カードとblobは取得側で保存させ、失敗は保存しない。手順と、確かめていない点（ゾーンのキャッシュ設定、ダッシュボードのrouteと `wrangler deploy`）は `worker/README.md` と change の design に置く。

### D13. 外部へ告知するページは初期HTMLにカードの情報を入れる

**課題**：`/hatsunagi` は `/200` へのrewriteで、shellをそのまま返していた。shellには `title`・`og:title`・`og:url` を置いておらず（ページごとのlayoutがJavaScriptで入れる）、2027-01-01の朝にXとMisskeyで告知したとき、リンクカードが付かなかった。 [SEO-22](spec.md#seo-22)

**採用判断**：告知するページは `/api/spa?kind=...` の差し込みかプリレンダに寄せる。初凪は `kind=hatsunagi` を足し、DID無しで差し込む（2027-01-01 オーナー決定）。

**理由と制約**：

- `src/app.html` に静的な `title` を足すと、ほかのすべてのページに波及するので採らない。
- 文はおみくじ1枚の公開ページと共有し、画像は既定のままにして、新しい文案と画像を作らない。
- `og:url` は、layoutがJavaScriptで入れる値と同じく問い合わせを含めない。`og:url` を正規のURLとして取得し直すサービスでは、`lang=en` のリンクも日本語のカードになりうる。
- 問い合わせは結果に影響しないので、流入元の計測とプレビューの動きは変わらない。Workerは行き先にある名前を引き継がないため、`kind` は上書きされない。

## 実装の入口

現在のコードを調べるための入口。行番号は管理せず、ファイル内の処理名・責務で探す。ファイル移動時はこの一覧を更新する。

| ファイル                                                                                           | 探す処理・責務                      |
| -------------------------------------------------------------------------------------------------- | ----------------------------------- |
| [src/lib/seo/seo.ts](../../../src/lib/seo/seo.ts)                                                  | PageSeo / SITE_ORIGIN               |
| [src/routes/sitemap.xml/+server.ts](../../../src/routes/sitemap.xml/+server.ts)                    | 公開URL集合                         |
| [api/\_spa-shell.ts](../../../api/_spa-shell.ts)                                                   | shell取得と索引制御                 |
| [og/cards/post-card.tsx](../../../og/cards/post-card.tsx)                                          | 投稿OGPの非公開境界と添付の選択     |
| [og/cards/card-render.test.ts](../../../og/cards/card-render.test.ts)                              | 共有画像の実描画テスト              |
| [og/server.ts](../../../og/server.ts)、[og/pool.ts](../../../og/pool.ts)                           | OG描画サービスの鍵・待ち・締め切り  |
| [api/\_og-relay.ts](../../../api/_og-relay.ts)                                                     | 共有画像の中継と既定画像への劣化    |
| [worker/index.ts](../../../worker/index.ts)、[worker/routes.ts](../../../worker/routes.ts)         | Workersでの振り分けと規則の解釈     |
| [scripts/check-share-images.mjs](../../../scripts/check-share-images.mjs)                          | 本番の共有画像の毎日の点検          |
| [vite.config.ts](../../../vite.config.ts)                                                          | 静的生成とCSP                       |
| [src/lib/build/always-loaded-chunks.ts](../../../src/lib/build/always-loaded-chunks.ts)            | どのページでも読むJSのチャンク      |
| [vercel.json](../../../vercel.json)                                                                | ヘッダー・rewrite・Previewのnoindex |
| [src/lib/analytics/umami.ts](../../../src/lib/analytics/umami.ts)                                  | Umamiの読み込み条件と送信属性       |
| [src/lib/oauth/diagnostics.ts](../../../src/lib/oauth/diagnostics.ts)                              | OAuth診断と認可からの経過日数       |
| [src/lib/notifications/push-diagnostics.ts](../../../src/lib/notifications/push-diagnostics.ts)    | Push購読の状態遷移の計測            |
| [src/app.html](../../../src/app.html)、[static/nagi-favicon.png](../../../static/nagi-favicon.png) | ブラウザ用 favicon の指定と画像     |

## 出典と変更時の扱い

- [導入時コメント原文](../../reference/comment-snapshot/seo-deployment.md)は、基準コミット `24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf` の固定資料である。原文内の行番号はそのコミットだけを指す。
- [機械可読台帳](../../comment-catalog.json)に元ファイル・行範囲・原文・SHA-256を保持する。コメント削減後も履歴として残し、現在のコードに合わせて書き換えない。
- [既知の不整合](../../known-gaps.md)に現在の要件と旧説明の違いを記録する。改善が実装済みとは扱わない。
- 振る舞いの変更はspec.md、判断の変更はこの文書へ反映する。原文資料は増補・修正する現行設計書として使わない。

### D11. ハッシュの無い静的ファイルに種類ごとの期間のキャッシュを付ける

**課題**：D8の後も、`static/` のアイコン・画像と `theme-init.js`・`auth-init.js` などは、前段で `public, max-age=14400, must-revalidate` として扱われ、前段のCloudflareの再検証が8日間で約2.1万回（月約7.8万回）、VercelのCDN Requestsを使っていた（#527・#528）。 [SEO-18](spec.md#seo-18)

**採用判断**：`vercel.json` の `headers` で対象を絞り、次の値を付ける。

| 対象                                                                                                                  | Cache-Control                                            |
| --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| 画像・フォント・音声（`png`・`jpg`・`jpeg`・`webp`・`svg`・`ico`・`gif`・`woff2`・`mp3`。`/_app/` と `/api/` は除く） | `public, max-age=604800, stale-while-revalidate=2592000` |
| `theme-init.js`・`auth-init.js`                                                                                       | `public, max-age=86400, stale-while-revalidate=604800`   |
| `robots.txt`・`manifest.webmanifest`・`manifest.en.webmanifest`                                                       | `public, max-age=86400`                                  |
| `client-metadata.json`・`.well-known/assetlinks.json`                                                                 | `public, max-age=3600`                                   |

各規則と同じパスを、ファイルが無いときだけ `api/missing-asset` へrewriteし、D8と同じ `no-store` の404を返す。rewriteは既存のページのrewriteより後ろに置き、`/profile/:did` などのページの扱いを先に決める。

**理由と制約**：issueの提案値に、フォント（`woff2`）と音声（`mp3`）を加えた。どちらも `static/` にあるハッシュの無いファイルで、差し替えの頻度と扱いが画像と同じだからである。`/_app/` を除くのは、`/_app/immutable/` の画像がD8の規則と重ならないようにするため（同じキーが複数の規則に当たったときの優先はVercelの文書に無い）。`/api/` を除くのは、共有画像や `/api/blob/` が関数・中継先のヘッダーで決まるため。

`service-worker.js` は更新の検知に使うので対象にしない。`/_app/env.js` は公開の環境変数でデプロイごとに変わり、`/_app/version.json` も版の検知に使うので対象にしない。HTMLは、欠けたチャンクとの組み合わせの事故（#457）を避けるため変えない。`.well-known/` のうち `site.standard.publication` はAppViewへの中継で、AppViewの応答のヘッダーに任せる。OAuthのメタデータは `client-metadata.json` だけがこのリポジトリにあり、`.well-known/` 配下には無い。

同名のまま差し替えると、画像は最大7日（期限切れの後も30日までは裏で再検証しながら古い版を返しうる）、起動用スクリプトは最大1日（同7日）、古い版が届く。画像・フォント・音声を差し替えるときはファイル名を変え、参照を新しい名前にする。起動用スクリプトは新旧のHTMLのどちらとも動くように変える。`client-metadata.json` の変更は最大1時間遅れて届くので、OAuthの設定を変えるデプロイでは、その間の認可サーバーの取得に旧版が返りうる。

Cloudflareは既定で、拡張子が `json`・`webmanifest` のファイルをキャッシュしないので、これらはブラウザの再取得が減るだけになる。Cloudflare側の設定はこの変更では変えない（#527の別の子issueで扱う）。対象のパスと値、除外するパス、欠けたファイルの404は `src/lib/routing/vercel-rewrites.test.ts` で固定する。
