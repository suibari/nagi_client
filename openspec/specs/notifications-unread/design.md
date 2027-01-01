# 通知・Web Push・既読位置：設計判断

## この文書の役割

[spec.md](spec.md) が定める振る舞いについて、課題・採用判断・理由と制約を説明する。実装の行番号に依存せず、判断が変わるときに更新する。原文にない過去の議論や、採用されなかった案を推測で補わない。

## 設計判断

### D1: 購読の意思とサーバー登録を別状態にする

**課題**：端末に有効な購読があっても、AppViewの行だけが失われたり一時的に再登録が失敗したりする。

**採用判断**：subscribedとregisteredを分け、起動・復帰時に冪等な再登録を行う。

**理由と制約**：一時障害で利用者のONの意思をOFFにしない。端末で解除成功なら表示はOFFを保ち、失効したサーバー行は配信時の失敗でも掃除される。

### D2: SWは新旧の混在を前提に薄くする

**課題**：サーバーだけ先に更新されることや、古いSWが端末に残ることがある。

**採用判断**：payloadはoptionalな値とフォールバックで受け、判断をできるだけサーバーへ寄せる。

**理由と制約**：tag欠落時にtypeを使うと同種通知が静かに置き換わった過去の障害があるため、一意なtagを作る。重複より通知の消失を避ける。

### D3: 既読は表示した事実からだけ進める

**課題**：取得後に到着した未表示通知や、既読化前に出した古い件数取得を取り込むと表示が戻ったり未読が消えたりする。

**採用判断**：seenAtを表示済み最新createdAtに限定し、件数応答を世代管理する。画面の未読基準は開いた時点で凍結する。

**理由と制約**：通知件数はサーバreadAtを正本とし、セクション位置はindexedAtとuriで前進のみ。未初期化端末は現在位置を基準にして過去全件を未読にしない。

### D4: 同期する範囲と本人境界を明示する

**課題**：ニュース・フィード・guestを一つの既読へまとめると、別の情報や別アカウントまで読んだことになる。

**採用判断**：セクションとDIDごとに状態を共有し、同期対象だけpreferencesへ接続する。

**理由と制約**：guestは端末内へ閉じ、remote取り込みをそのまま送り返さない。全削除時はメモリ上のインスタンスも破棄し、削除したキーの復活を防ぐ。

フィードの既読は端末だけに保存するが、ニュースと同じくアカウント（またはguest）とタブの組ごとにキーを分ける。以前はタブごとに1つで、1台で複数のアカウントを使うと、あるアカウントで読んだ分が別のアカウントの既読になっていた。分ける前の共通の既読はどのアカウントの分か分からないので、引き継がずに捨てる（最初に開いたアカウントへ渡す案は、混ざった既読を渡すことになるので採らなかった）。その代わり、更新直後は前回開いてから更新するまでに届いた投稿に一度だけ未読の印が付かない。ログアウトでは消さず、全データ削除でそのアカウントの分を消す。全データ削除の後片付けには以前フィードの既読が含まれていなかった。change [scope-feed-read-by-account](../../changes/archive/2026-12-08-scope-feed-read-by-account/proposal.md)（2026-12-08）。

### D5: 通知件数はセッション公開前に優先取得する

**課題**：通知ポーリングの購読開始をレイアウトで前へ動かすだけでは、モジュール初期化時からsessionを購読しているプロフィール等の通信が先行する。

**採用判断**：レイアウトのonMountでは通知の起動登録を最初に行う。OAuth復元時の`rememberSession()`は、通常のstoreへ公開する前に`onOAuthSessionReady()`の同期フックを呼ぶ。通知側は復元済みセッションを明示して`getUnreadCount()`を起動し、結果を待たずにセッション公開へ進める。OAuth層から通知APIへの依存を作らない。

**理由と制約**：通知取得の応答待ちを初期表示の条件にすると通信障害でアプリ全体が止まるため、制御するのは開始順だけとする。セッションの同一性で優先起動と通常購読の二重送信を防ぎ、セッション変更と既読化の世代を進めて古い件数や再試行を破棄する。ログアウト後に以前の既読更新が完了しても次の利用者のバッジを消さない。件数は永続化せず、認可も変更しない。ネットワークの送信・応答到着順と本番の表示時間は保証しない。

**比較資料**：[Bluesky公式の未読Provider](https://github.com/bluesky-social/social-app/blob/main/src/state/queries/notifications/unread.tsx)はセッション確立時に即時確認する。[Mastodon Web UI](https://github.com/mastodon/mastodon/blob/main/app/javascript/mastodon/features/ui/index.jsx)も起動時に通知を取得するが、ホーム取得のdispatchが先にある（2026-11-12公開ソース確認）。起動時の並行取得の参考であり、一般のアプリが通知を必ず最初に取得する根拠ではない。

### D6: Blueskyの通知はタブで分け、Bluesky側の既読を正本にする

**課題**：Nagiの通知の既読はNagi AppViewのreadAtが正本で、Blueskyの通知の既読はBluesky側のseenAtが正本である。1つの一覧に混ぜると、どちらかの既読がずれる。

**採用判断**：通知画面にNagiとBlueskyのタブを分け、それぞれのタブが見えているときだけ、表示した最新分まで既読にする。Blueskyの通知はグループ化せず1件ずつ並べ、件数の表現を作らない。いいね・リポストの対象投稿は`getPosts`で引いてラベルごと添え、年齢の保護で隠す投稿に付いた通知は行ごと出さない。通知を押すと、その投稿の会話をその場に開く。ナビのバッジはNagiの通知だけを数え、Blueskyの未読はタブの印で示す。

Blueskyタブの印は、通知一覧APIの先頭ページにある未読行を、一覧と同じ種別・表示条件で絞って判定する。対象外の通知を含みうる未読総数を使うと、タブに表示できる未読がなくても印が残るためである。復帰やタブ切替で再確認し、取得に失敗した場合は直前に確認した状態を保持する。

Bluesky AppViewは、記録したseenAtより厳密に前の通知だけを既読と判定する。表示した最新の通知の時刻をそのまま送ると、その1件が未読に残り、タブを離れるたびに印が戻る。そのため、送る時刻は表示した最新の通知の時刻に1ミリ秒を足した値にする。現在時刻を送ると、取得後に届いた未表示の通知まで既読になるので使わない。

**理由と制約**：ミュート・ブロックはBluesky側で除外済みの一覧が返るので、Nagi側では判定しない。Bluesky投稿だけを表示する独立した画面は持たないため、別画面へ移らずに読んで返信できる形にした。バッジにBlueskyを混ぜないのは、起動時の優先取得（D5）にBlueskyへの問い合わせを入れないためでもある。自分のクロスポストのコピーへの通知から元のNagi投稿へ移る操作は持たない。必要になったら、Constellationの被リンク索引による逆引きかAppViewのAPIを検討する。

### D7: BlueskyのPushはAppViewが公開された操作から作る

**課題**：Nagiのログインはブラウザだけで完結するOAuthで、AppViewは本人の認証情報を持たない。そのためBlueskyの通知を本人として取得してPushすることはできない。

**採用判断**：利用者が以前作ったSkyPutterと同じく、AppViewがJetstreamを受信し、Pushを有効にした利用者宛ての返信・メンション・引用・いいね・リポスト・フォローを見つけて1件ずつ送る。受信はNagiの取り込みとは別の接続で、botと同じ自作のproxyへ向ける。設定は通知設定の同じ行に既定オフのカテゴリとして持ち、Pushの購読はNagiと共用する。tagはイベントのレコードのURIで一意にし、開いた先はBlueskyタブとする。

**理由と制約**：proxyはcursorを上流へ渡さないので、AppViewが止まっていた間のPushは送らない。Pushは取りこぼしても通知タブで確かめられるので許容する。ミュートは本人の認証なしに取得できないので反映しない（2026-11-21に許容）。ブロックは公開APIで確かめ、確かめられなければ送らない。表示名・本文は公開APIから引くだけで保存しない。成人確認できない人には、セルフラベル・作者のラベル・対象投稿のラベルのいずれかが成人向けなら本文を入れない。返信などのラベルは投稿直後にはまだ付いていないことが多いので、後から付いたラベルは反映できない。アプリのバッジはNagiの通知だけを数えるので、BlueskyのPushでは増やさない。

### D8: 同じ端末の購読をアカウントごとに登録する

**課題**：AppViewは端末の購読（endpoint）を主キーにしていたので、1つの端末に1つのアカウントしか紐づけられなかった。アカウントを切り替えると、前のアカウントの通知が届かなくなるか、登録が衝突した。 [NOTIFY-10](spec.md#notify-10)

**採用判断**：一般的なサービスに合わせ、端末で使った全アカウントの通知が届き、開くと宛先のアカウントへ切り替わる形にした（2026-12-02の調査。Bluesky公式アプリは使ったアカウントのpush tokenを順に登録して切り替えでは解除せず、通知の `recipientDid` で切り替えて開く。Misskeyは同じendpointをユーザーごとに登録し、`loginId` 付きで開く）。AppViewの主キーを `(endpoint, recipient_did)` にし、installationはアカウントごとに作る。クライアントはinstallationをDIDをキーにIndexedDBへ保存する（以前の `current` の1件も同じDIDの分として読む）。ログアウトではそのアカウントのinstallationだけを消し、残りがあればブラウザの購読を外さない。設定でPushを切ったときは全アカウントの分を消す。SWの購読鍵の更新は全installationについて行う。

配信内容に `recipientDid` と `recipientHandle` を加える。2つ以上のアカウントが登録されているかは端末しか知らないので、SWがinstallationの件数を見て宛先を添えるかを決める。通知を開くと `/switch-account` を経由し、アプリが宛先へ切り替えてから対象を開く。SWからOAuthセッションは扱えないので、切り替えはアプリが行う。

**理由と制約**：`deletePushInstallation` はcapabilityだけで認可されるので、ほかのアカウントの登録もセッションを復元せずに消せる。installationを持たない旧クライアントの行は認証済みの経路でしか消せないため、今のアカウントの分だけを消す。プッシュサービスが404/410を返したときは購読そのものが無効なので、そのendpointの全アカウントの行を止める。クライアントをAppViewより先に出すと2つ目のアカウントの登録が衝突するため、AppViewを先に出す。

### D7: 未読の線は共通のスタイル1か所で、通知とニュース一覧にだけ出す

**課題**：未読の線は部品ごとに書き写され、カードの影と並べて `inset 3px 0 0 var(--accent), var(--shadow-card)` と書いていた。テーマの更新で `--shadow-card` が `none` になり、`none` は影の並びに入れられないため、通知・フィード・右サイドバーのニュース・ラジオの枠で線が出なくなっていた。

**採用判断**：`--shadow-card` を見えない影（`0 0 #0000`）にし、線の指定を `components.css` の1か所にまとめる。線を出すのは未読の通知（NOTIFY-11）とニュース一覧のカードだけにする。フィードは区切り線（FEED-14）で境目を示し、右サイドバーのニュースとラジオの枠は1件だけを見せる枠なので、線もそのためのクラスも持たない。

**理由と制約**：値の側で直したので、影を並べる別の指定でも同じ無効化は起きない。部品のスタイルで `box-shadow` を打ち消すと共通の指定より優先されるため、線を出す部品では影を打ち消さない。change [unify-unread-accent-bar](../../changes/archive/2026-12-08-unify-unread-accent-bar/proposal.md)（2026-12-08）。

`inset` の影は角丸の内側に沿って描かれるので、角丸のあるカード（通知の `.card`）では線の上下端が曲がり、左カッコ形に見えていた。共通の指定で角丸を外し、影の並びを線だけにして、ニュース一覧と同じまっすぐな1本にそろえた。線を出す要素は背景・枠・影を持たないので、角丸を外しても線以外の見た目は変わらない。将来これらの要素に背景や枠を付けるときは、角丸と両立する描き方（擬似要素など）に変える。change [straighten-unread-accent-bar](../../changes/archive/2026-12-09-straighten-unread-accent-bar/proposal.md)（2026-12-09）。

### D9: Pushの文面の言語は購読ごとに持つ

**課題**：通知の文面はAppViewが作るが、AppViewは受信者の言語を知らず、英語表示の人にも日本語で届いていた。

**採用判断**：購読の登録（NOTIFY-03）で今のUI言語を送り、AppViewが購読の行に保存して、送るときに購読の言語ごとに1回だけ文面を組み立てる。UI言語が変わったら今のアカウントを登録し直す（NOTIFY-12）。

**理由と制約**：同じ人でも端末ごとに表示言語が違うことがあるので、アカウントではなく端末×アカウントの購読に持たせる。言語を送らない旧クライアントの購読は日本語のままにし、送られなかった登録では保存済みの言語を変えない。SWのcapabilityによる鍵の更新（NOTIFY-05）はUI言語を知らないので言語を変えない。今のアカウント以外の購読はOAuthが無く登録し直せないため、そのアカウントへ切り替えた時点で追従する。投稿本文・日記本文は訳さず、添付だけの投稿の説明・カード名・お題などNagiが付ける文言だけを日英の組で渡す。change [localize-push-and-page-titles](../../changes/localize-push-and-page-titles/proposal.md)（2026-12-15）。

### D10: お知らせのPushは、デプロイと切り離して手動で1回送る

**課題**：メンテナンスなどの重要なお知らせは、アプリを開かない人にも届けたい（change [add-announcements](../../changes/add-announcements/proposal.md)）。

**採用判断**：運営がAppViewのスクリプトで、配信中の `getAnnouncements` を読み、本文の記号を外して1回だけ送る（NOTIFY-13）。送信済みの印は送り始める前に付ける。通知設定の項目は既定をオンにする。

**理由と制約**：デプロイに連動させると、再デプロイで二重に届くことがある。途中で落ちると残りの人に届かないが、画面内のお知らせでは見られるので、二重に届くことを避けるほうを優先する。通知一覧に行を作らないため、件数とバッジにも数えない。数えると、一覧を開いても消えない未読になる。

### D11: 使用中でないアカウントのPush登録は、そのアカウントの登録情報でだけ解除する

**課題**：設定画面からこの端末の一覧から外すアカウント（AUTH-11）は、使用中のアカウントではない。ログアウトの解除は、インストール情報を持たない旧クライアントの登録を、使用中のアカウントの認証で消す。使用中でないアカウントに同じ経路を使うと、使用中のアカウントの登録を消してしまう。 [NOTIFY-10](spec.md#notify-10) [forget-accounts-and-inactive-posts](../../changes/forget-accounts-and-inactive-posts/design.md)

**採用判断**：そのアカウントのインストール情報があるときだけ、それで解除する。旧クライアントの経路は、解除するアカウントが使用中のときだけ使う。ブラウザの購読は、ログアウトしたときと未ログインのときにだけ、残りの登録が無ければ外す。

**理由と制約**：使用中のアカウントが旧クライアントの登録だけを持つ場合、インストール情報の一覧からは見えないので、ログイン中に購読を外すと使用中のアカウントの通知も止まる。旧クライアントで登録した、使用中でないアカウントの登録は解除できず、通知が届き続けることがある。届いた通知を開くと、そのアカウントは一覧に無いのでログイン画面が開く（NOTIFY-10）。

### D12: 通知設定の読み込みと保存は、セッションのDIDに結び付ける

**課題**：通知設定のページはマウント時に一度だけ設定を読んでいた。OAuthの復元より先に開くとセッションが無いので読まずに終わり、既定値のまま表示した。保存は設定全体を送る（NOTIFY-01）ため、復元後にトグルを1つ操作すると、ほかの種別の保存済みの設定が既定値で上書きされた（issue #460）。

**採用判断**：DIDが決まったら、そのDIDについて1回だけ読む。保存は今のDIDの設定を読めたときだけ送り、表示の条件とは別に保存の処理でも確かめる。応答時点でDIDが変わっていたら結果を捨てる。復元中は既存のスピナーを出し、未ログインの案内は復元が終わってから出す。change [fix-notification-settings-restore-race](../../changes/fix-notification-settings-restore-race/proposal.md)（2026-12-20）。

**理由と制約**：保存は設定全体を送るので、読めていない状態で送ると必ず上書きになる。表示の条件だけに頼ると、表示を変えたときに同じ不具合が戻る。アカウントの切り替えは画面全体を読み込み直す（AUTH-11）ので、同じページのままDIDが変わる場面は通常の操作では起きず、DIDが変わったときの扱いは防御として置く。botの返信・botの名前・日記の設定ページも、change [fix-bot-diary-settings-restore-race](../../changes/fix-bot-diary-settings-restore-race/proposal.md)（issue #476）で同じ形に揃えた（preferences-profile の設計D18）。

### D13: Push登録の解除には経路ごとの理由を付け、端末には端末全体の理由だけを残す

**課題**：AppViewの購読行には無効化の理由の列があるが、クライアントからの解除はどの経路でも `explicit_unsubscribe` になり、本人がオフにしたのか、ブラウザ・OSが購読を消したのかを後から追えなかった（issue #461）。「Push意思と自動修復」（issue #462）にも、修復するかを判断する材料が端末に無かった。

**採用判断**：解除の経路ごとに固定の理由コードを送る（NOTIFY-14）。設定でのオフは今までの行と意味を揃えるため `explicit_unsubscribe` のまま、起動時の購読消失は通知の許可で `subscription_lost` と `permission_revoked` に分ける。端末全体の理由だけを `localStorage` に理由と時刻で1件残し、AppViewへの登録が成功したら消す。AppViewの保存は [bot-tan-core#340](https://github.com/suibari/bot-tan-core/issues/340) で扱う。

**理由と制約**：#462 が起動時に知りたいのは端末全体の性質なので、DIDを端末に残さない。ログアウトや一覧から外したアカウントのDIDを残すと、端末から外す（AUTH-11）と合わない。登録が無い端末で購読が無いのは「消えた」ではないので記録しない。VAPID鍵の不一致の張り替え（D15）は登録を解除せずに移すので、理由の値は加えていない。AppViewは本文の未知の項目を無視するので、クライアントとAppViewのどちらが先に出ても壊れない。change [record-push-disable-reason](../../changes/record-push-disable-reason/design.md)（2026-12-20）。

### D14: Pushの意思を購読とは別に端末へ残す

**課題**：設定画面のスイッチはブラウザの購読を映していた。購読はブラウザやOSの都合、ログアウトで消え、起動時の同期は購読が無いと登録を片付けて終わるので、一度消えると利用者がオンにし直すまで戻らなかった（issue #462）。 [NOTIFY-15](spec.md#notify-15) [NOTIFY-16](spec.md#notify-16)

**採用判断**：端末・アカウント（DID）ごとの意思を、localStorageの `nagi.push-intent.v1` に `on`・`off` で保存する。オンにしたとき、または同期で購読を見つけたときに今のアカウントをONにし、オフにしたときは全アカウントをOFFにする。記録が無ければONとみなさない。同期で購読が無く、意思がONで、通知が許可されていれば購読し直して登録する。許可が無ければ確認を出さず、設定画面で案内する。ログアウトでは意思を残し、この端末からのアカウントの削除（AUTH-11）では消す。change [keep-push-intent](../../changes/keep-push-intent/design.md)（2026-12-20）。

**理由と制約**：購読は端末ごとで、AppViewは購読の無い端末を識別できないので、サーバーには置かない。installationのIndexedDBは、ログアウトやオフで消す資格情報の置き場所なので分ける。オフで全アカウントをOFFにするのは、一部をONに残すと、そのアカウントへ切り替えた時点で利用者がオフにした端末が購読し直すため。許可の確認は利用者の操作に結び付けるべきで、起動時に出すと拒否されてブロックに変わりうる。許可がある状態で利用者の操作なしに購読できるかはブラウザに依存し、失敗しても意思は残して登録失敗の表示から再試行できる。localStorageを消すと意思も消え、従来どおり戻らない。端末の解除の理由（D13、NOTIFY-14）は修復の条件に使わない。`explicit_unsubscribe` はオフの操作で意思がOFFになっているので意思だけで足り、`permission_revoked` は許可が無いので購読しない。理由を条件にすると、オフの後にオンにして登録だけ失敗した端末（記録が `explicit_unsubscribe` のまま残る）の購読が後で消えたとき、利用者がオンにしたのに戻らなくなる。購読が無いときは、D13の解除と記録を先に行い、その後に購読し直す。登録に成功すると記録は消える。VAPID鍵の不一致での張り替え（#464）でも、意思がONでないアカウントでは購読し直さない。

### D15: VAPID鍵の違う購読は、意思と許可があるときだけ作り直す

**課題**：Push購読は作ったときのVAPID公開鍵に結び付く。鍵の入れ替え後も古い鍵の購読が端末に残ると、AppViewからの送信はプッシュサービスに拒まれ、通知が届かない。端末には購読があるので、トグルはオンに見える（issue #464）。SWの `pushsubscriptionchange` も古い購読の鍵を引き継いで購読し直していた。 [NOTIFY-17](spec.md#notify-17)

**採用判断**：起動時・通知設定の画面を開いたとき・通知をオンにしたときに、`PushSubscription.options.applicationServerKey` と今の公開鍵を比べる。違えば古い購読を外して今の鍵で購読し直し、今のアカウントは認証済みの登録、ほかのアカウントはcapability（D8）で新しい購読へ移す。今のアカウントの意思（D14）がOFFのときと、通知の許可が無いときは作り直さない。意思の記録が無いアカウントは、購読があることをONとみなす（D14）。作り直す前に意思をONで残す。失敗は通知設定の画面に1つの文言で出し、「もう一度試す」は通知をオンにする操作と同じ処理で購読を作り直す。SWの購読し直しは今の公開鍵を使う。change [repair-push-vapid-mismatch](../../changes/repair-push-vapid-mismatch/proposal.md)（2026-12-20）。

**理由と制約**：ブラウザは鍵の違う購読がある間、別の鍵での購読を断るので、先に外すしかない。外したあとに作り直せないと端末に購読が無くなるが、意思をONで残してあるので、次の同期でD13の解除と記録（`subscription_lost`）の後にD14の自動修復で購読し直す。張り替えは登録を解除せず同じ行のままendpointを移すので、解除の理由（D13）の値は加えない。AppViewは変えない。旧クライアントの行は外した購読への配信の404/410で止まる。鍵を返さないブラウザでは照合できないので張り替えない。

## 実装の入口

現在のコードを調べるための入口。行番号は管理せず、ファイル内の処理名・責務で探す。ファイル移動時はこの一覧を更新する。

| ファイル                                                                                                            | 探す処理・責務                                            |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| [src/lib/notifications/push.svelte.ts](../../../src/lib/notifications/push.svelte.ts)                               | 購読と修復、アカウントごとの解除                          |
| [src/lib/notifications/push-installation.ts](../../../src/lib/notifications/push-installation.ts)                   | アカウントごとのinstallationの保存                        |
| [src/lib/notifications/push-intent.ts](../../../src/lib/notifications/push-intent.ts)                               | アカウントごとのPushの意思の保存                          |
| [src/lib/notifications/push-key.ts](../../../src/lib/notifications/push-key.ts)                                     | 購読の公開鍵とVAPID公開鍵の照合                           |
| [src/lib/notifications/push-disable-reason.ts](../../../src/lib/notifications/push-disable-reason.ts)               | 解除の理由コードと端末の記録                              |
| [src/lib/notifications/push-display.ts](../../../src/lib/notifications/push-display.ts)                             | 宛先の表示と開き先の判断                                  |
| [src/lib/notifications/push-navigation.ts](../../../src/lib/notifications/push-navigation.ts)                       | 通知クリックの SPA 遷移の依頼（AUTH-27）                  |
| [src/service-worker.ts](../../../src/service-worker.ts)                                                             | 受信・クリック・購読更新                                  |
| [src/lib/notifications/unread.svelte.ts](../../../src/lib/notifications/unread.svelte.ts)                           | 件数と世代管理、優先起動                                  |
| [src/lib/unread/watermark.svelte.ts](../../../src/lib/unread/watermark.svelte.ts)                                   | 位置の比較と凍結ビュー                                    |
| [src/lib/unread/sections.svelte.ts](../../../src/lib/unread/sections.svelte.ts)                                     | DID別セクションの共有                                     |
| [src/lib/feed/unread.svelte.ts](../../../src/lib/feed/unread.svelte.ts)                                             | フィード既読のアカウント別の保存と削除                    |
| [src/routes/notifications/+page.svelte](../../../src/routes/notifications/+page.svelte)                             | Nagi／Blueskyのタブと既読の出し分け                       |
| [src/lib/components/bsky/BskyNotificationList.svelte](../../../src/lib/components/bsky/BskyNotificationList.svelte) | Blueskyの通知の一覧と既読                                 |
| [src/routes/settings/notifications/+page.svelte](../../../src/routes/settings/notifications/+page.svelte)           | 通知する内容の読み込みと保存、BlueskyのPushの種類別の設定 |
| [src/lib/notifications/preferences.ts](../../../src/lib/notifications/preferences.ts)                               | BlueskyのPushの既定オフの判定と保存の形                   |

- [src/routes/+layout.svelte](../../../src/routes/+layout.svelte)：onMountでの通知ポーリングの先行起動と破棄。
- [src/lib/oauth/session.svelte.ts](../../../src/lib/oauth/session.svelte.ts)：onOAuthSessionReadyとrememberSessionの公開前フック。
- [src/lib/api/appview.ts](../../../src/lib/api/appview.ts)：getUnreadCountの明示的セッション引き渡し。
- AppView（別リポジトリ `bsky-affirmative-bot/apps/nagi_appview`）の `services/blueskyPush.ts`・`services/blueskyPushTargets.ts`：BlueskyのPushの受信・宛先判定・配信。
- AppViewの `queries/pushSubscriptions.ts`・`services/pushDispatch.ts`：アカウントごとの購読の登録・更新・解除と、宛先を含む配信。

## 出典と変更時の扱い

- [導入時コメント原文](../../reference/comment-snapshot/notifications-unread.md)は、基準コミット `24aad5eebea23501b9f7f0b9dfcbde2aa6f6bfdf` の固定資料である。原文内の行番号はそのコミットだけを指す。
- [機械可読台帳](../../comment-catalog.json)に元ファイル・行範囲・原文・SHA-256を保持する。コメント削減後も履歴として残し、現在のコードに合わせて書き換えない。
- [既知の不整合](../../known-gaps.md)に現在の要件と旧説明の違いを記録する。改善が実装済みとは扱わない。
- 振る舞いの変更はspec.md、判断の変更はこの文書へ反映する。原文資料は増補・修正する現行設計書として使わない。
