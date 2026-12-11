## 1. 仕様とプライバシー

- [x] 1.1 オーナー決定（#365 2026-12-09）と利用者への確認（由来の点の扱い・導線・取り込みの既定・取消と再開）をchangeの差分仕様と設計に記録する。
- [x] 1.2 DIARY-09・PROFILE-03/09/10・BSKY-01・API-22を主仕様へ反映し、design.mdと既知の不整合（サーバー側の未実装）を揃える。
- [x] 1.3 日英のプライバシーポリシーに、引き継ぎで保存する情報と使い道を追記し、更新日（MOD-05）を改める。

## 2. 実装（クライアント）

- [x] 2.1 API型（`BlueskyMoodImportView`、`BlueskyMoodView`、`DiaryPage.blueskyMoods`）と、引き継ぎ・照会APIの呼び出し、明示スコープを追加する。
- [x] 2.6 サーバー側の実装（bot-tan-core#291）に契約を合わせる：4つのメソッド、7つの状態、snake_caseのエラー、1時間の始め直しの間隔、別配列 `blueskyMoods`、`getProfiles` 未実装時の準備中。
- [x] 2.2 感情グラフ・月カレンダー・横バー・日別一覧で、Bluesky由来の点を描き分け、注記と凡例を出し、修正の操作を出さない。
- [x] 2.3 新規作成直後の「Blueskyから引き継ぐ」案内を、チュートリアルより先に一度だけ出す。
- [x] 2.4 設定の「Blueskyからの引き継ぎ」で、状態の表示・開始・再試行・止める・取消と、フォローの取り込みを行う。
- [x] 2.5 本人PDSのフォローを読み、Nagi利用者に絞った候補をホームリストへ一度きりで取り込む。

## 3. 検証

- [x] 3.1 単体テスト：フォローの候補の選定（除外・順序・残り枠）、取り込みの途中失敗、由来の区別の集計。
- [x] 3.2 E2E（AppViewとPDSをモック）：案内からチュートリアルへの順序、設定の状態・止める・取消・始め直しの待ち・開始の拒否理由、フォローの取り込みと照会の未対応、グラフの区別表示。
- [x] 3.3 OpenSpecの検証、型検査、単体テスト、関連E2Eを通す。

## 4. 別リポジトリ（サーバー側、このchangeの範囲外）

- [ ] 4.1 AppView：`startBlueskyMoodImport`・`getBlueskyMoodImport`・`cancelBlueskyMoodImport`・`deleteBlueskyMoodImport` と採点ジョブ、`getDiaries` の `blueskyMoods`、他機能からの除外（bot-tan-core#291、レビュー中）。
- [ ] 4.2 lexiconとpermission set（`com.suibari.nagi.appviewAccess`）へ4つのAPIを追加して公開する（bot-tan-core#291）。
- [ ] 4.3 AppView：`com.suibari.nagi.getProfiles`（API-24）を実装し、lexiconとpermission setへ追加する（未着手）。
