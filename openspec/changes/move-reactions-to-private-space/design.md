# Design

## Context

リアクションは `com.suibari.nagi.reaction`（subject・emoji・bluemoji・createdAt）として送り手のPDSの公開repoへ書き、AppViewがfirehoseと即時取り込みで集める。他人の投稿で送り手を出さないのはクライアントの表示（`ReactionBar` の `showReactors`）であり、データとAppViewの応答には送り手が残っている。

ATproto Spaces（提案0016）は、読む権限をスペース単位で決める。スペースの中のレコードごとに読める人を変えることはできず、誰に何を見せるかはデータを取り込むアプリが決める（0016 Considerations「Access control in applications」）。暗号化はされず、PDSと取り込むアプリは中身を読める。

Nagiには、本人だけが読めるpersonalspace `com.suibari.nagi.private`（skey `self`）と、クライアントがdelegation tokenを渡してAppViewに取り込ませる経路（`syncPrivateSpace`、PREF-07）が既にある。

## Decisions

### 送り手の非公開spaceに置く

検討した案は次の3つである。

- **送り手のpersonalspace（採用）**：書くのは送り手のクライアントで、書いた直後にdelegation tokenを渡せるので、AppViewは確実に取り込める。受け手は何もしなくてよく、受け手のPDSがSpacesに対応しているかも関係しない。新しいスペースの作成・権限・取り込み経路が要らない。
- **Nagi全体で1つのスペース**（authorityはNagiのサービスDID、`managedspace`）：AppViewが自前のclient attestationで取り込みを続けられるが、新しいスペースとmanaging appの実装が要る。送り手のpersonalspaceで足りるので採らない。
- **受け手ごとの受信箱スペース**（authorityは受け手、`memberspace` + `publicWrite`）：プロトコルの上で受け手だけが読めるが、非公開の `memberspace` を読むには受け手のdelegation token（60秒）が要る。Nagiは公開クライアントで、AppViewは受け手がNagiを開いていない間に取り込めず、通知とPushが止まる。採らない。

personalspaceは本来、本人だけのデータのためのものである。リアクションは他人へ向けたものだが、レコードは送り手のデータであり、受け手へ届けるのはAppViewの役目である。送り手が自分で許可した別のSpaces対応アプリは、送り手のリアクションを読める。これは送り手自身のデータなので許容する。

### 保存先で書き先を決め、取り消しはURIで決める

書き先は、PREF-07と同じく保存先（`privateStorage`）で決める。保存先が自分のPDSなら必ずspaceへ書き、公開repoへ書いてはならない。spaceの権限が無い端末でも公開repoへ逃がさず、再認可へ案内する（AUTH-09）。黙って公開repoへ書くと、送り手が非公開にしたつもりのリアクションが公開される。

移行中（`migrating`）はリアクションを送らず、移行中であることを示す。移行は通常数十秒で終わり、その間だけ公開repoへ書くと、移行を選んだ人のリアクションが公開される。

保存先をまだ把握していない端末では、AppViewで保存先を確認してから書き込む。取得できなければ送信を中断する。端末内に移行の記録がなくても、別の端末で移行済みの場合がある。

取り消しは、保存先ではなくリアクションのURIで決める。`at://` なら公開repo、`at:space/` ならspaceから消す。保存先は後から変わりうるので、移行前の公開リアクションや、戻した後のspaceのリアクションも正しく消せる。

### rkeyは対象と絵文字から決める

spaceのリアクションのrkeyは、ほかの非公開データと同じく、種別と対象からSHA-256で決める（`reaction` + U+0000 + subjectのURI + U+0000 + 絵文字のキー）。連打や取り込みのやり直しで同じリアクションが重複しない。絵文字のキーはUnicode絵文字ならNFC正規化した文字列、カスタム絵文字ならbluemojiの参照とする。AppViewの `rkeys.ts` と同じ値にしなければならない。

### 戻した後もspaceのリアクションを有効のままにする

「Nagiに戻す」はspaceを消さない（PREF-06）。spaceのリアクションを公開repoへ書き直すと、非公開で付けたものが公開される。無効にすると、受け手から見て過去のリアクションが消える。AppViewが取り込み済みのコピーをそのまま有効にしておくのが、何も公開せず何も失わない。

このためAppViewは、保存先がNagiの人からも、spaceのリアクションの取り込み依頼を受け付ける必要がある。今の `syncPrivateSpace` は保存先が自分のPDSの人のためのものなので、リアクションだけは保存先にかかわらず取り込む（API-13）。

### 送り手を返す相手をAppViewで絞る

spaceに移しても、AppViewが誰にでも送り手を返すなら意味がない。AppViewは以前から（`groupReactionViews`）、送り手を対象の所有者にだけ返し、ほかの閲覧者には絵文字と自分が付けたかどうか、ほかの人も付けているか（`hasMoreReactors`）だけを返している。この振る舞いは主仕様に書かれていなかったので、API-14として要件にする。spaceのリアクションも同じテーブルから組み立てるので、同じ扱いになる。

## Risks / Trade-offs

- 保存先がNagiの人と、PDSがSpacesに対応していない人のリアクションは、今までどおり辿れる。過去の公開リアクションも、firehoseのアーカイブなどに残る。この変更は、移した人のこれからのリアクションだけを守る。「データの保存先」でそのことを示す（PREF-04・PREF-08）。
- PDSの運営者とNagiのAppViewは中身を読める。今もAppViewは読めるので、読める人は増えない。
- Spacesはβで、主要なPDSが本番で対応しているかは環境ごとに違う。未対応の人は公開repoへ書くので、リアクションできなくなることはない。
- PDSはspaceの権限を付与した時点でcollectionを展開して記録する。宣言にリアクションを加える前に付与したセッションでは、spaceへのリアクションが権限不足になりうる。公開repoへは逃がさず、AUTH-09の再認可で取り直してもらう。
- 保存先は開いたときに読む。開いている間にほかの端末で移行されると、次に読み直すまでリアクションを公開repoへ書く。ほかの非公開データはAppViewの409で気づけるが、公開repoへの書き込みにはその仕組みが無い。
- AppViewがspaceのリアクションを取り込むようになる前にクライアントを出すと、移行した人のリアクションは受け手に届かない。AppViewを先に出す。
- 別の端末や別のアプリでspaceに書いたリアクションは、次にNagiを開いたときの取り込みまで受け手に届かない（PREF-07と同じ）。
