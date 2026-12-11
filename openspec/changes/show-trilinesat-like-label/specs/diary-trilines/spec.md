# Spec Delta

## ADDED Requirements

### Requirement: DIARY-12 TriLinesAtの♡の表示

AppViewが投稿ビューの `trilines.liked` を true で返した3行日記ポストでは、TriLinesAtの♡を、Nagiで❤️を選んだときと同じリアクションの並びに溶け込ませなければならない（MUST）。Nagiの❤️の並びがあれば合流し、無ければ末尾に足す。ラベルなど別の表示は出さない。投稿の持ち主が見ているときは、❤️の横のアバターの位置にTriLinesAtのアイコン（favicon）を円形で表示する。アイコンを見せる範囲はNagiのリアクションのアバターと同じとし、持ち主以外には出してはならない（MUST NOT）。アイコンは個人のアバターの代わりではなく、TriLinesAtの日記を別タブで開くリンクとし、自動ログインのため閲覧者のDIDを `?did=` で付ける。❤️のボタンは通常の❤️の絵文字リアクションとして扱う。♡の数を表示してはならず（MUST NOT）、通知には出さない。

#### Scenario: Nagiの❤️がある自分の日記

- **WHEN** 投稿の持ち主が、`trilines.liked` が true でNagiの❤️のリアクションも付いている自分の3行日記ポストを表示する
- **THEN** ❤️の並びは1つのままで、その横のアバターの位置にTriLinesAtのアイコンが円形で表示される
- **AND** アイコンの横に、Nagiで❤️を付けた人のアバターも表示される

#### Scenario: Nagiの❤️が無い自分の日記

- **WHEN** 投稿の持ち主が、`trilines.liked` が true でNagiの❤️のリアクションが付いていない自分の3行日記ポストを表示する
- **THEN** リアクションの並びの末尾に、まだ押していない状態の❤️のボタンとTriLinesAtのアイコンが表示される
- **AND** 個人のアバターは表示されない

#### Scenario: 他人の日記

- **WHEN** 持ち主以外（ログインしていない閲覧者を含む）が、♡の付いた3行日記ポストを表示する
- **THEN** ❤️の並びは表示するが、TriLinesAtのアイコンは表示しない

#### Scenario: アイコンを押す

- **WHEN** 投稿の持ち主が、自分の3行日記ポストのTriLinesAtのアイコンを押す
- **THEN** `/entry/{持ち主のDID}/{rkey}?did={閲覧者のDID}` が別タブで開く

#### Scenario: Nagiで❤️を押す

- **WHEN** 投稿の持ち主が、TriLinesAtのアイコンが付いた❤️のボタンを押す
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
