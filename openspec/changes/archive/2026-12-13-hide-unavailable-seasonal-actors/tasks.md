# Tasks

## 1. 仕様

- [x] 1.1 SEASON-17の差分仕様を作成し、厳格検証する。

## 2. AppView（bsky-affirmative-bot）

- [x] 2.1 `getOmikujiBoard`・`getOmikuji` で使えないアカウントを `unavailable` にする。lexiconと型を更新する。
- [x] 2.2 `getWrapped`（本人以外）・`getSharedWrappedYear` で使えないアカウントをシェアしていない扱いにする。
- [x] 2.3 テストを追加する。

## 3. クライアント

- [x] 3.1 紐の無地の紙・ダイアログ・公開ページで `unavailable` を扱い、日英の文言を足す。共有画像の関数で既定の画像に落とす。
- [x] 3.2 `Avatar.svelte` で原寸も読めないときに頭文字へ切り替える。
- [x] 3.3 単体テストとE2Eを追加する。

## 4. 文書

- [x] 4.1 主仕様・設計・既知の不整合を実装と一致させる。
