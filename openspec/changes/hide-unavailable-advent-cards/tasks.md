# Tasks

## 1. 仕様

- [x] 1.1 SEASON-15・SEASON-16の差分仕様を作成し、厳格検証する。

## 2. AppView（bsky-affirmative-bot）

- [x] 2.1 `nagi.advent_cards` の本人の列をnull可にし、`withdrawn_at` と検査制約を足す（スキーマと手動適用用SQL）。
- [x] 2.2 `getAdventCalendar` で、使えないアカウントと `withdrawn_at` のある日を `unavailableDays` で返す。lexiconと型を更新する。
- [x] 2.3 `deleteAccountData` で、公開済みのカードを抜け殻にし、公開前のカードを消してジョブを戻す。アドカレの既読も消す。
- [x] 2.4 選出ワーカーの通知・選出済みの判定がnullの列を扱えるようにする。
- [x] 2.5 テストを追加・更新する。

## 3. クライアント

- [x] 3.1 型に `unavailableDays` を足し、ツリーで無地の飾りにする。押したときのダイアログと日英の文言を足す。
- [x] 3.2 ツリーの飾りのアバターの読み込み失敗で頭文字に切り替える。
- [x] 3.3 単体テストを追加する。

## 4. 文書

- [x] 4.1 主仕様・設計・全データ削除の対象一覧を実装と一致させる。
