# Tasks

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate move-feature-switches-to-private-space --strict` で検証する。

## 2. AppViewとlexicon（別リポジトリ、suibari/bot-tan-core#422）

- [x] 2.1 lexiconに `com.suibari.nagi.private.featureSwitch` と `com.suibari.nagi.private.activityAnalysisPause` を定義し、space型宣言の `collections` に加える。
- [x] 2.2 AppViewが設定を移した人のspaceの設定を取り込む（切り替わったスイッチだけを設定画面と同じ書き込みに通す）。止めていた期間はまとめ、100を超えたら古い側から束ねる。
- [x] 2.3 `exportPrivateData` と `completePrivateSpaceMigration` に `scope: settings`、状態に `settingsStorage`・`pendingFeatureOffs`・`bundledPausePeriods` を加える。設定を移した人からの停止は受け付け、再開は409で断る。

## 3. クライアント

- [x] 3.1 `private-space/records.ts` に2つのコレクションと停止期間のrkeyを加え、AppViewと一致することを単体テストで確かめる。
- [x] 3.2 設定を移した人の機能のスイッチをspaceへ書く。書けなかったときは停止だけをAppViewへ送る（PREF-10・PREF-11）。
- [x] 3.3 開いたときに、移行済みの人の設定を移し、受け付けられた停止をspaceへ書き直す（PREF-11・PREF-12）。
- [x] 3.4 「データの保存先」の移るもの・残るもの、設定がまだNagiにあること、束ねた期間の数を表示し、i18n（日本語・英語）を足す（PREF-04・PREF-12・PREF-13）。全データ削除の棚卸しに2つのコレクションを加える（PROFILE-09）。

## 4. 仕上げ

- [ ] 4.1 主仕様（preferences-profile・appview-protocol）と `design.md` を実装に合わせる。
- [ ] 4.2 AppView（2.x）が本番に出てからクライアントを出す。
