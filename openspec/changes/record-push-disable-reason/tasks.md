# Tasks

## 1. 仕様

- [x] 1.1 NOTIFY-14を加える差分仕様を書き、厳格検証する。

## 2. クライアント

- [x] 2.1 `deletePushInstallation`・`deletePushSubscription` に理由を加え、installationの解除ではDIDを送らない。
- [x] 2.2 設定でのオフ・ログアウト・データ削除・一覧から外す・起動時の購読消失で、それぞれの理由を送る。
- [x] 2.3 端末全体の理由を端末に残し、登録の成功で消す。
- [x] 2.4 単体テストで、経路ごとの理由と端末の記録を確かめる。
- [x] 2.5 主仕様・設計・既知の不整合を実装と一致させる。

## 3. AppView・lexicon（bot-tan-core）

- [ ] 3.1 両APIで `reason` を受け取り、`invalidation_reason` に保存する（[bot-tan-core#340](https://github.com/suibari/bot-tan-core/issues/340)）。
- [ ] 3.2 反映後、各経路で解除した行の理由を確かめる。
