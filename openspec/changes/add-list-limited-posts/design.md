# Design

## Context

ATproto Spaces（提案0016、beta）では、読む権限はspace単位で決まる。「partial, per-record, per-collection, or per-author read grant」は無い。読める人の組ごとにspaceが1つ要る。`memberspace` はauthorityがメンバーを `com.atproto.memberspace.putMembers` / `removeMembers` で管理し、メンバーごとに `read` / `write` を持つ。既定で `publicRead` も `publishMembers` もfalseである。

spaceのレコードは、書いた人自身のPDSに置かれる。authorityは書いた人の集合（writer set）を記録する。メンバーが読むには、本人のPDSが出すdelegation token（既定60秒）をspace hostに示してspace credential（既定10分、最大60分）を受け取る。credentialはspace内のすべてのrepoに使える。暗号化はされない（「access control, not confidentiality」）。

Nagiは非公開データのpersonalspace `com.suibari.nagi.private` を持ち、書いた直後にクライアントがdelegation tokenをAppViewへ渡して取り込ませている（PREF-07、`syncPrivateSpace`）。こっそり投稿はspaceへ置く案を一度実装したうえで見送った（change `private-space-draft-images`）。credentialが切れた後に画像を配信できず、botたんの返信もspaceを読めないためである。

## Decisions

### 閲覧者はホームリスト（利用者判断、2026-12-08）

閲覧者のリストを新しく作らず、ホームリストを使う。利用者は、ホームリストを「気を許せる相手として登録した相手」と捉えている。複数のリストは後のchangeで扱う。

ホームリストに入れることの意味が広がるので、初めてリストの範囲で投稿するときに一度だけ、ホームリストの人が読めることを示す。ホームリストの名前は変えない。

### 投稿者の `memberspace` にメンバーも反映する

検討した案は次のとおり。

- **投稿者の `memberspace` に、ホームリストの人をメンバーとして反映する（採用）**：Nagi以外のSpaces対応アプリでも、読める人がプロトコルで絞られる。
- **投稿者のpersonalspaceに置き、絞り込みはAppViewだけで行う**：リアクションのchange（`move-reactions-to-private-space`）と同じで安い。ただし、Nagi以外では誰も読めず、「Spacesで閲覧者を絞る」ことにならない。
- **Atmosphere Groups**：グループが自前のDIDとgroup hostを持ち、参加には本人の `confirmation` が要る。投稿者が一方的に選び、本人には示さないという要件に合わない。

メンバーへの反映は投稿者のクライアントが行う。AppViewは投稿者のOAuthセッションを持たないためである。ホームリストの保存先（Nagi／自分のPDS）にかかわらず反映する。反映に失敗したときの扱いはPROFILE-13に書く。

`publishMembers` はfalseのままにする。ただし、リスト限定投稿が読めることから、メンバー本人は自分が入っていると分かる。これは避けられない。

### 読む人の絞り込みはAppViewが担う

Nagiの画面は、すべての読み取りをAppView経由で行う。閲覧者が開くたびに各自のPDSでdelegation tokenを取る方式は、通知・Push・botたんと相性が悪い。画像だけは例外として、閲覧者のクライアントが取る（下の「画像は閲覧者のクライアントが…」）。

AppViewは、投稿者・メンバーが書いた直後に渡すdelegation tokenでspaceを取り込み、写しを持つ。応答では、その時点のホームリストで閲覧者を絞る。このため、ホームリストから外した人はNagiでは直後から読めなくなる。過去の投稿も同じである。プロトコルの上では、外した人のcredentialが切れた時点で読めなくなる（最大60分）。外す前にNagi以外のアプリが写したデータを消す義務は、仕様に無い。

後からホームリストに加えた人は、過去のリスト限定投稿も読める。space単位の読み取り権限と同じ振る舞いである。

外された人が外される前に書いた返信とリアクションは、残っているメンバーと投稿者に見せ続ける（利用者判断、2026-12-08）。隠すと会話が歯抜けになる。レコードは外された人のPDSにあり、投稿者のspaceの中のものとしてプロトコル上も残る。外された人はNagiでスレッドを開けなくなるので、Nagiからは自分の返信を消せなくなる。

### 読める人にはどのタブにも出す（利用者判断、2026-12-08）

リスト限定投稿は、読める人には公開投稿と同じくホーム・グローバル・おすすめ・タグ・検索のどこにも出す。Blueskyへのクロスポストが公開投稿と同じ並びに出て、バッジで区別できるのと同じ扱いである。専用のタブを作ると、メンバーが自分の入っているリストを意識させられ、投稿者の側からも見えにくくなる。読めない人には、どのタブにも出さない。ふりかえりは公開投稿（「Nagiに」「Blueskyにも」）だけを数える（SEASON-04）ので、変えない。

### 画像は閲覧者のクライアントが自分のcredentialで取る（利用者判断、2026-12-12）

Spacesはblobに対応している。spaceのレコードからだけ参照されるblobは、公開の `com.atproto.sync.getBlob` では取れず（BlobNotFound）、`com.atproto.space.getBlob` にspace credentialと、credentialの鍵によるHTTP署名（audienceは書き手のDID）を付けたときだけ取れる。PDSはspaceのレコードとblobの結び付きを別に持ち、レコードを消せばblobも消す。

`<img src>` にはヘッダーを付けられず、`space.getBlob` には署名付きURLへのリダイレクトも無い。そのため、AppViewがcredentialを持って中継するか、閲覧者のクライアントが自分でcredentialを取るかの2つになる。AppViewのcredentialは最長60分で、更新にはメンバーのdelegation tokenが要るので、誰も開かない間に切れる。写しを持てば解消するが、画像がNagiのサーバーに残る。

閲覧者のクライアントが取る方式を採った。読めるかどうかをPDSのメンバー判定でも決められ、サーバーに画像も持ち回るcredentialも残らない。代わりに、PDSがSpacesに対応していないメンバーは画像を見られず、Pushに画像は出せない。表示は、取得した画像をblob URLにする部品で行い、ブラウザのHTTPキャッシュの代わりにメモリかCache APIに持つ。

2026-12-12に、ローカルの `@atproto/pds` 0.7.0（dev-env）で次を確かめた。公開の `getBlob` は400（BlobNotFound）を返す。`authorizeSpaceSync` と `space.getBlob` のpreflightは、オリジンを問わず署名ヘッダーを許す（`access-control-allow-origin: *`）。メンバーは投稿者と他のメンバーの画像を取れ、メンバーでない人はcredentialを取れない（SpaceNotFound）。audienceの違う署名と署名なしは401になる。外されたメンバーは新しいcredentialを取れないが、取得済みのcredentialは期限まで使える。`@atproto/space` と `@atproto/crypto` はNodeの組み込みモジュールに依存しない。

公開投稿の画像の配信（AppViewの `/api/blob` の中継とCDN）は変えない。公開投稿の中継は認証ではなく、閲覧者のIPを各PDSに見せない、画像以外の型を返さない、canvasのCORSのためにある。

### 動画は当面付けない、引用は自分・botたん・ニュース・ラジオだけ（利用者判断、2026-12-12）

Nagiの動画は video.bsky.app で変換し、BlueskyのCDN（HLS）から再生している。この経路は公開なので、リスト限定には使えない。`uploadBlob` でmp4をそのまま置けば技術的には可能だが、変換が無く、PDSの既定のblob上限（5MB）に収まる短いものに限られる。こっそりと同じく当面は付けない。

リスト限定投稿から引用できるのは、自分の公開投稿・botたんの投稿・ニュース・ラジオだけにする。他の人の投稿を引用すると、ホームリストにいないその人へ引用の通知が届き、リスト限定投稿の存在が伝わるためである。

リスト限定投稿の画像はAppViewが取得しないので、モデレーション（OpenAI）は本文だけを判定する。画像の判定は、閲覧者がPDSから直接取るため挟む場所が無い。

### 返信とリアクションもspaceに置く（利用者判断、2026-12-08）

リスト限定投稿への返信とリアクションは、書いた人のPDSから、投稿者のspaceへ書く。公開repoへ書くと、spaceのURIと、誰が反応したかが公開される。

spaceのレコードは書いた人のPDSに置かれるので、メンバーのPDSもSpacesに対応している必要がある。未対応のメンバーは、AppView経由で読めるが、返信・リアクションは押せない（理由を示す）。公開repoへ逃がさない。

リスト限定スレッドへの返信は、こっそりスレッド（POST-02）と同じく、ルートの範囲を引き継ぐ。

### botたんは返信する。PDSの対応までは返信しない（利用者判断、2026-12-08）

botたんはホームリストにいなくても、書き込みのできるメンバーとしてspaceに加える。読み取りはAppViewの写しから行う。

botたんのPDS（`pds.nagi.nexus`）はtranquil 0.9.1で、2026-12-08時点で `com.atproto.space.listSpaces` に `501 MethodNotImplemented` を返す。spaceへ書けないので、対応するまではリスト限定投稿に返信しない。利用者はtranquilを使い続けるつもりで、PDSの対応を待つ。こっそり投稿のようにAppViewへ保存する代案は、返信をspaceに置く判断と食い違うので採らない。

### 目印は読めるすべての人に見せる（利用者判断、2026-12-08）

リスト限定投稿のスレッドには、こっそりのスレッドと同じ位置に目印を出し、投稿者だけでなくメンバーにも見せる（FEED-23）。メンバーが範囲の限られた投稿だと分からないと、公開投稿と取り違えたり、内容を外へ持ち出したりして混乱を招くためである。これを機に、範囲のバッジは読める全員に同じものを見せる方針にし、クロスポストのバッジも全員に出すことにした。方針とクロスポストの変更は、PDSの対応を待たずに出せるよう、別のchange `unify-scope-badges`（FEED-18）に分けた。

目印を見れば、メンバーは自分がホームリストに入っていると分かる。リスト限定投稿を読めること自体で分かることなので、目印で新たに明かすものは無い。メンバーの一覧・人数・「ホームリストに入った」という通知は出さない（FEED-21）。

表示名は日本語で「リスト」、英語で「List」、アイコンは錠（`lock`）とする（利用者判断、2026-12-08）。こっそりの英語表示名は既に「Limited」、アイコンは `hide` なので、重ならないものを選んだ。英語の「List」は日本語の「リスト」と対応し、ホームリストとのつながりも分かる。

### PDSが未対応の投稿者は選べない（利用者判断、2026-12-08）

PDSがSpacesに対応していない人には、リストの範囲を表示したまま押せなくし、理由を添える。こっそり投稿のようにAppViewへ保存する代案は、Spacesを使う前提から外れるので採らない。判定は「データの保存先」（PREF-04）と同じく `listSpaces` の応答で行う。

## Risks / Trade-offs

- Spacesも `memberspace` もbetaで、主要なPDSの対応状況は環境ごとに違う。Blueskyのホスト（verpa）は認証なしの `listSpaces` に `AuthMissing` を返した（2026-12-08）。エンドポイントはありそうだが、`memberspace` への対応は確認していない。
- PDSの運営者とNagiのAppViewは中身を読める。
- ホームリストの反映がspaceへ届く前に投稿すると、Nagi以外のアプリでは読める人がずれる。Nagiの画面はAppViewのホームリストで絞るので、ずれない。
- 他のアプリや別の端末でspaceに書いたものは、次にNagiを開いたときの取り込みまでAppViewに届かない（PREF-07と同じ）。
- AppViewがリスト限定の取り込みと絞り込みに対応する前にクライアントを出すと、投稿が誰にも届かないか、絞り込まれずに出る。AppViewを先に出す。

## 未決定（このchangeで確認する）

なし（2026-12-08時点）。
