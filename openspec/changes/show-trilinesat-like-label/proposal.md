# Proposal

## Why

TriLinesAtで♡が付いた3行日記は、Nagiの表示ではそれと分からない。Nagi側でも♡をもらったことが見えるようにし、TriLinesAtの該当の日記へ誘導したい。 [#371](https://github.com/suibari/nagi_client/issues/371)

## What Changes

- AppViewの投稿ビューの `trilines` に `liked`（真偽値、省略可）を受け取る。AppView側の対応は bot-tan-core#295 で、契約は共通とする。
- `liked` が true の3行日記ポストでは、リアクションの並びの末尾（リアクションが無ければその位置）に「♡ TriLinesAtより」のラベルを出す。ラベルはTriLinesAtの該当の日記を別タブで開くリンクにする。ログイン中の閲覧者なら、TriLinesAtの自動ログインのため閲覧者のDIDを `?did=` で付ける（TriLinesAt #39・#40 の形式）。未ログインなら付けない。
- ラベルは書いた本人だけでなく、そのポストを見る全員に出す。♡の数は出さない。
- 通知には出さない。`liked` が無い・false のとき、または `liked` を返さない旧AppViewでは何も出さない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `diary-trilines` — 3行日記ポストのTriLinesAtの♡のラベルを DIARY-12 として加える。
- `appview-protocol` — 投稿ビューの `trilines.liked` の受け取りを API-25 として加える。
- `auth-session` — AUTH-06 のDIDヒントを付ける先に、TriLinesAtの♡のラベルだけを加える。

## Impact

投稿の表示（`ChatBubble`）、リアクションの並び（`ReactionBar`）、投稿ビューの型（`PostView.trilines`）、日英の翻訳文言。AppViewへの要求・書き込み・計測は変えない。
