# Proposal

## Why

TriLinesAtで♡が付いた3行日記は、Nagiの表示ではそれと分からない。Nagi側でも♡をもらったことが見えるようにし、TriLinesAtの該当の日記へ誘導したい。 [#371](https://github.com/suibari/nagi_client/issues/371)

## What Changes

- AppViewの投稿ビューの `trilines` に `liked`（真偽値、省略可）を受け取る。AppView側の対応は bot-tan-core#295（PR #296）で、契約は共通とする。
- `liked` が true の3行日記ポストでは、TriLinesAtの♡をNagiの❤️の絵文字リアクションと同じ並びに溶け込ませる。Nagiの❤️が付いていればその並びに合流し、無ければ❤️の並びを末尾に足す。ラベルなどの別の表示は出さない。
- 日記を書いた本人（投稿の持ち主）が見ているときは、❤️の横のアバターの位置にTriLinesAtのアイコン（favicon）を円形で表示する。「TriLinesAtの利用者1人以上から」の意味で、個人のアバターは出さない。見せる範囲はNagiのリアクションのアバターと同じで、他人の日記では❤️の並びだけを出し、アイコンは出さない。
- アイコンを押すと、TriLinesAtの該当の日記を別タブで開く。TriLinesAtの自動ログインのため、閲覧者のDIDを `?did=` で付ける（TriLinesAt #39・#40 の形式）。
- ❤️のボタンを押す操作は、通常の❤️の絵文字リアクションとして扱う。
- ♡の数は出さない。通知には出さない。`liked` が無い・false のとき、または `liked` を返さない旧AppViewでは何も変わらない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `diary-trilines` — TriLinesAtの♡の表示を DIARY-12 として加える。
- `appview-protocol` — 投稿ビューの `trilines.liked` の受け取りを API-25 として加える。
- `auth-session` — AUTH-06 のDIDヒントを付ける先に、TriLinesAtのアイコンのリンクだけを加える。

## Impact

投稿の表示（`ChatBubble`）、リアクションの並び（`ReactionBar`）、投稿ビューの型（`PostView.trilines`）、日英の翻訳文言、同梱する画像（`static/trilinesat-favicon.png`）。AppViewへの要求・書き込み・計測は変えない。
