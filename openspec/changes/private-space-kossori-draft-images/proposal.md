# Proposal

## Why

非公開データを自分のPDSのspaceへ移せるようになった（PREF-04〜08）。spaceのレコードはblobを参照できるので、今まで「参照レコードが無いとblobが消える」ために断っていた、こっそり投稿の画像と下書きの画像を扱えるようになる。こっそり投稿も本人が書いた文章で、本人の持ち物にしたい。

## What Changes

- 保存先が自分のPDSの利用者のこっそり投稿を、本人のPDSのspaceに置く。画像（ALT・画像のCWを含む）を付けられる。リンクカード・動画・外部公開は今までどおり付けない。
- botたんの返信はNagiに置く（personalspaceに書けるのは本人だけのため）。移す前のこっそり投稿は移さない。
- spaceの権限が今のセッションに無ければ（移行済みの人の古いログインなど）、こっそり投稿を送らずに再認可を案内する。Nagiに代わりに保存はしない。
- 保存先が自分のPDSの利用者の下書きに、画像（ALT・画像のCWを含む）とリンクカードのサムネイルを保存し、復元する。動画は保存しない。
- 「移すとできること」に、こっそり投稿の画像と下書きの画像・サムネイルを足す。
- 保存先がNagiの利用者は、こっそり投稿・下書きとも今までどおり。

## Capabilities

### New Capabilities

### Modified Capabilities

- `post-composer`：こっそりの制約（POST-04）と下書き（POST-06）に保存先が自分のPDSの例外を足し、自分のPDSに置くこっそり投稿（POST-13）と下書きの画像（POST-14）を加える。
- `preferences-profile`：移すとできること（PREF-08）に画像に関わる2項目を足す。

## Impact

- Nagiクライアント：投稿欄（こっそりの添付）、こっそり投稿の作成・削除、下書きの保存・復元、データの保存先ページ、i18n。
- AppView（別リポジトリ）：spaceの `com.suibari.nagi.post`（こっそり）と画像付きの下書きの取り込み。こっそり投稿はAppView発行のURI（`at://<AppView>/com.suibari.nagi.post/<rkey>`）で、今のこっそりと同じ仕組みに載せる。
- lexicon：space typeの宣言の `collections` に `com.suibari.nagi.post` を足し、下書きのレコードに画像とサムネイルを足して再公開する。発行済みのトークンには新しいコレクションの権限が無いため、移行済みの人は一度再認可が要る。
- PDS：画像は `com.atproto.repo.uploadBlob` で上げ、spaceのレコードから参照する。参照されている間は消えない。
