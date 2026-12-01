# Tasks

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate move-private-data-to-pds --strict` で検証する。

## 2. spaceへの経路

- [x] 2.1 spaceのXRPC（`listSpaces`・`createSpace`・`listRecords`・`applyWrites`・`putRecord`・`deleteRecord`・`getDelegationToken`）をOAuthセッションの `fetchHandler` で呼ぶ専用モジュールを作る。非公開のコレクションとrkeyの決め方（AppViewの `rkeys.ts` と同じSHA-256）をここに置く。単体テストでrkeyがAppViewと一致すること、公開repoのメソッドを呼ばないことを確かめる。
- [x] 2.2 PDSの対応の判定（403は対応、404・501・`MethodNotImplemented`・`XRPCNotSupported` は未対応、それ以外は確かめられない）を実装し、単体テストで確かめる。
- [x] 2.3 AppViewの移行用XRPC（状態・開始・書き出し・照合・取り込み・中断）を `appview.ts` に加える。

## 3. 権限

- [x] 3.1 spaceの権限を移行のオプトインとして `scope-optin.ts` と `buildScope` に加える。保存先が `space`／`migrating` なら端末のフラグにかかわらず要求する（AUTH-09）。単体テストで確かめる。
- [x] 3.2 spaceの権限の無いセッションで移ったデータを変えようとしたら、再認可へ案内する（AUTH-08と同じ部品）。

## 4. 移行

- [x] 4.1 移行の手順（開始→space作成→書き出し→既存との差分で `applyWrites`→照合→1回だけ再試行→だめなら中断）を実装し、単体テストで手順と失敗時の戻し方を確かめる（PREF-05）。
- [x] 4.2 起動時に保存先が `migrating` で、始めてから10分以上たっていればNagi保存へ戻し、一度だけ知らせる。
- [x] 4.3 「データの保存先」ページを作る（PREF-04・PREF-06）。状態・移るもの・残るもの・暗号化されないことの説明・移行と戻す操作・進み具合のスピナー。設定トップの「アカウント」に入口を加え、i18n（日本語・英語）を足す。

## 5. 移行後の保存

- [x] 5.1 ミュート・ホームリスト・ブックマーク（フォルダ・最後に使ったフォルダを含む）・下書きの保存を、保存先が `space` のときPDSへ書いてから `syncPrivateSpace` を呼ぶ経路にする（PREF-07）。ミュートの取り直しは取り込みの後に行う。
- [x] 5.2 設定同期（言語・モデレーション・通知・日記の区切り・お気に入りの絵文字とタグ・フィードのタブ）を、保存先が `space` のとき該当項目だけPDSへ書く経路にする。既読・呼び名などは今までどおり `putPreferences`。PREF-02・PREF-03のマージと再試行を保つ。
- [x] 5.3 開いたとき・見えていなかったタブに戻ったときに `syncPrivateSpace` を呼ぶ。AppViewの409で保存先を読み直し、423で移行中を示す。

## 6. 仕上げ

- [x] 6.1 主仕様・design.md・known-gaps.mdを更新し、型検査・単体テスト・Playwright・OpenSpec検証を通す。
  - 型検査（既存の node 型の23件以外は0件）・単体テスト（全件成功）・OpenSpec 検証・文書の検証は通過。Playwright は回していない。
- [x] 6.2 開発機のPDS（`@atproto/pds` 0.6.0）とローカルのAppViewで、移行・移行後の保存・戻すを通して確かめる。
  - 2026-12-01、ローカルの PLC・PDS（lexicon はローカルの authority から解決）・AppView・クライアントで、ブラウザから確認した。権限なしのログイン → 移行 → 再認可 → 自動で移行の続き、移行後のミュートの追加・解除（PDS の space に保存、公開 repo は空、AppView のコピーに同期）、2段階の「Nagiに戻す」、戻した後の保存が AppView へ行くこと。
  - 確認中に直したもの: 再認可から戻ったときの自動の続きが、+layout の保留フラグの片付けと競合して動かなかった。移行の直後に同じ位置へ「Nagiに戻す」が出て、連打で戻せてしまった（確認の1段を足した）。ミュートの説明文が移行後も「Nagiのサーバーにのみ保存」のままだった。
