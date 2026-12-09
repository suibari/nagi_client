# Design

## Context

3行日記は本人PDSの `com.suibari.trilinesat.diary` を正本とし（DIARY-05）、AppViewが投稿ビューの `trilines` に行を載せて返す。TriLinesAtの♡はTriLinesAt側の記録で、Nagiのクライアントからは見えない。AppView（bot-tan-core#295、PR #296）が♡の有無を `trilines.liked` として付ける。

## Goals / Non-Goals

♡が付いたことを、Nagiのリアクションと同じ見た目で示し、TriLinesAtへ行けるきっかけにする。♡の数、♡を付けた人、♡の通知は扱わない。Nagi側からTriLinesAtへ♡を付ける操作も扱わない。

## Decisions

- 最初は「♡ TriLinesAtより」のラベルをリアクションの横に出す案で実装したが、オーナー判断で取りやめた。TriLinesAtの♡は、Nagiで❤️（絵文字ピッカーの「赤いハート」、U+2764 U+FE0F）を選んだときと同じ並びに溶け込ませる（オーナーの決定）。Nagiの❤️の並びがあればそこに合流し、無ければ空の❤️の並びを末尾に足す。異体字セレクタの無い ❤（U+2764）のリアクションも同じ❤️として合流させる。
- ❤️の横のアバターの位置に、TriLinesAtのfaviconを円形で出す（オーナーの決定）。意味は「TriLinesAtの利用者1人以上から」で、個人のアバターは出さない。Nagiでリアクションした人のアバターは、これまでどおり投稿の持ち主にだけ見せ、faviconの右に並べる。faviconは人を示さないので、本人・他人の区別なく全員に出す（オーナーの決定）。
- faviconはTriLinesAtのサイトから読み込まず、縮小したものをNagiに同梱する。閲覧のたびに外部サイトへリクエストが飛ぶのを避け、CSPも変えずに済む。TriLinesAtのfaviconが変わったら差し替える。
- faviconを押すと、既存の `trilinesEntryUrl` で作るTriLinesAtの日記のURLを別タブで開く（オーナーの決定）。ログイン中の閲覧者なら閲覧者のDIDを `?did=` で付ける（TriLinesAt #39 の自動ログインとの連携、TriLinesAt #40 がこの形式を前提にする）。未ログインならDIDが分からないので付けない。DIDは誰としてサインインするかのヒントでしかなく、認証はTriLinesAtのOAuthが担う（AUTH-06と同じ考え方）。付ける先はこのリンクだけにし、TriLinesAtを姉妹アプリの許可リスト（`SSO_APPS`）には加えない。加えると本文・リンクカードのTriLinesAtのリンクや本文下の「TriLinesAtで見る」にも閲覧者のDIDが付き、依頼の範囲を超えるためである。
- ❤️のボタンは通常の絵文字リアクションのボタンのまま扱う（オーナーの決定）。押せば自分の❤️が付き、もう一度押せば外れる。外して❤️を付けた人がいなくなっても、TriLinesAtの♡があれば空の❤️の並びとfaviconは残る。
- 数値は出さない（オーナーの決定）。Nagiは他人と比べられる数を見せない。契約も真偽値だけにする。
- 通知には出さない（オーナーの決定）。通知の一覧は投稿の表示とは別の部品で描くため、変更しない。
- faviconのリンクの読み上げ用の名前は「TriLinesAtで♡が付いています。TriLinesAtで日記を開きます」、ツールチップは「TriLinesAtで♡が付いています」とする（実装の細部としてここで決めた）。
- 表示だけの埋め込み（`displayOnly`）、送信中・取り込み待ちの楽観表示ではリアクションの並びを出さないので、faviconも出さない。

## Risks / Trade-offs

AppViewが `liked` を返すまで、何も表示されない（旧AppViewとの互換）。♡が外れた場合は、次に投稿ビューを取得したときに消える。誰もNagiで❤️を付けていない空の❤️の並びは、押せば自分の❤️が付くボタンになるため、TriLinesAtの♡とNagiの❤️の区別はfaviconの有無とリアクション済みの強調表示で見分ける。
