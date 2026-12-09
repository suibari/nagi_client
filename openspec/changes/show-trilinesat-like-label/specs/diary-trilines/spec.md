# Spec Delta

## ADDED Requirements

### Requirement: DIARY-12 TriLinesAtの♡の表示

AppViewが投稿ビューの `trilines.liked` を true で返した3行日記ポストでは、TriLinesAtの♡を、Nagiで❤️を選んだときと同じリアクションの並びに溶け込ませなければならない（MUST）。Nagiの❤️の並びがあれば合流し、無ければ末尾に足す。ラベルなど別の表示は出さない。❤️の横のアバターの位置にはTriLinesAtのアイコン（favicon）を円形で表示し、個人のアバターを出してはならない（MUST NOT）。アイコンは閲覧者全員に同じく出し、TriLinesAtの該当の日記を別タブで開くリンクとする。ログイン中の閲覧者なら、自動ログインのため閲覧者のDIDを `?did=` で付ける。❤️のボタンは通常の❤️の絵文字リアクションとして扱う。♡の数を表示してはならず（MUST NOT）、通知には出さない。

#### Scenario: Nagiの❤️がある日記

- **WHEN** `trilines.liked` が true で、Nagiの❤️のリアクションも付いている3行日記ポストを表示する
- **THEN** ❤️の並びは1つのままで、その横のアバターの位置にTriLinesAtのアイコンが円形で表示される
- **AND** 投稿の持ち主には、アイコンの横にNagiで❤️を付けた人のアバターも表示される

#### Scenario: Nagiの❤️が無い日記

- **WHEN** `trilines.liked` が true で、Nagiの❤️のリアクションが付いていない3行日記ポストを表示する
- **THEN** リアクションの並びの末尾に、まだ押していない状態の❤️のボタンとTriLinesAtのアイコンが表示される
- **AND** 個人のアバターは表示されない

#### Scenario: 他人が見る

- **WHEN** 書いた本人以外（ログインしていない閲覧者を含む）が、♡の付いた3行日記ポストを表示する
- **THEN** 本人と同じく、❤️の横にTriLinesAtのアイコンが表示される

#### Scenario: アイコンを押す

- **WHEN** ログイン中の閲覧者が、♡の付いた3行日記ポスト（他人の日記を含む）のTriLinesAtのアイコンを押す
- **THEN** `/entry/{日記の作者のDID}/{rkey}?did={閲覧者のDID}` が別タブで開く

#### Scenario: 未ログインの閲覧者がアイコンを押す

- **WHEN** ログインしていない閲覧者が、TriLinesAtのアイコンを押す
- **THEN** `did` のパラメータを付けずに `/entry/{日記の作者のDID}/{rkey}` を開く

#### Scenario: Nagiで❤️を押す

- **WHEN** ログイン中の閲覧者が、TriLinesAtのアイコンが付いた❤️のボタンを押す
- **THEN** 通常の❤️の絵文字リアクションとして自分の❤️が付き、TriLinesAtのアイコンは同じ❤️の並びに残る

#### Scenario: リアクションの並びを出さない表示

- **WHEN** 表示だけの埋め込み、または送信中・取り込み待ちの楽観表示で、♡の付いた3行日記を表示する
- **THEN** リアクションの並びと同じく、TriLinesAtのアイコンも表示しない

#### Scenario: 数を出さない

- **WHEN** ♡の付いた3行日記ポストを表示する
- **THEN** ♡の数や♡を付けた人を表示しない

#### Scenario: ♡が無い、または旧AppView

- **WHEN** `trilines.liked` が false、または AppView が `liked` を返さない
- **THEN** TriLinesAtのアイコンを表示せず、Nagiのリアクションだけを表示する
