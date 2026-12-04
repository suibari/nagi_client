# Proposal

## Why

非公開データを自分のPDSのspaceへ移せるようになった（PREF-04〜08）。spaceのレコードはblobを参照できるので、今まで「参照レコードが無いとblobが消える」ために断っていた下書きの画像を扱えるようになる。

## What Changes

- 保存先が自分のPDSの利用者の下書きに、画像（ALT・画像のCWを含む）とリンクカードのサムネイルを保存し、復元する。動画は保存しない。
- 「移すとできること」に、下書きの画像・サムネイルを足す。
- 保存先がNagiの利用者の下書きは今までどおり画像なし。
- こっそり投稿は自分のPDSに置かない。一度実装したうえで見送った（design.md）。

## Capabilities

### New Capabilities

### Modified Capabilities

- `post-composer`：下書き（POST-06）に保存先が自分のPDSの例外を足し、下書きの画像（POST-13）を加える。
- `preferences-profile`：移すとできること（PREF-08）に下書きの画像の項目を足す。

## Impact

- Nagiクライアント：下書きの保存・復元、下書き一覧の注記、データの保存先ページ、i18n。
- AppView（別リポジトリ）：spaceの下書きの画像・サムネイルの参照を検証して取り込む。
- lexicon：下書きのレコード（`com.suibari.nagi.private.draft`）に画像とサムネイルを足して再公開する。space typeの宣言は変えないので、移行済みの人に再認可は要らない。
- PDS：画像は `com.atproto.repo.uploadBlob` で上げ、spaceのレコードから参照する。参照されている間は消えない。spaceからしか参照されない画像は公開の `getBlob` では返らないので、復元は本人のOAuthで `com.atproto.space.getBlob` を呼ぶ。今のスコープ（`blob:image/*` とspaceの許可）で足りる。
