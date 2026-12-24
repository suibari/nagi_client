# Proposal

## Why

botたんの自動機能のスイッチ（PROFILE-23、bot-tan-core #405）、名刺のスイッチ（#406）、アクティビティ解析を止めていた期間（PROFILE-22、#407）は、AppViewのDBにだけ置いている。ミュートやブックマークなどの非公開データは、利用者が選べば自分のPDSのspace（`com.suibari.nagi.private`）へ移せる（PREF-04〜08）。同じく本人が決めて本人だけが見る設定なのに、これらだけが移らない。bot-tan-core #421で、ほかの非公開データと同じ同期コピーの形に合わせることがオーナー承認された（2026-12-24）。

## What Changes

- 保存先が自分のPDSの利用者は、機能のスイッチをspaceへ書き、直後にAppViewへ取り込みを依頼する。activityAnalysis以外は1スイッチ1レコード（`com.suibari.nagi.private.featureSwitch`）、アクティビティ解析は止めていた期間のレコード（`com.suibari.nagi.private.activityAnalysisPause`）。
- すでに移行した利用者は、次にNagiを開いたときに、AppViewの今の値を書き出してspaceへ書き、AppViewに照合させてから設定の保存先を切り替える。切り替わるまではAppViewへ書く。新しく移行する利用者は、移行と同時に切り替わる。
- spaceへ書けなかったとき（PDSの不調など）は、止める操作だけをAppViewへ送る。AppViewは止めた状態をspaceに反映されるまで優先する。次に開いたときに、その分をspaceへ書き直す。再開する操作は、spaceへ書けなければ失敗として示す。
- 止めていた期間が100を超えると、AppViewは古い側から1つに束ねる。束ねたことを「データの保存先」と「アクティビティ解析」の画面で示す。
- 「データの保存先」の移るものに機能のスイッチと止めていた期間を、残るものに名刺と解析の結果を加える。

## Capabilities

### New Capabilities

### Modified Capabilities

- `preferences-profile`：移るもの・残るものの表示（PREF-04）を変え、機能のスイッチの保存先（PREF-10）、spaceへ書けないときの停止（PREF-11）、移行済みの人の移行（PREF-12）、束ねた停止期間の表示（PREF-13）を加える。
- `appview-protocol`：機能のスイッチの保存先（API-47）と移行の状態（API-48）を加える。

## Impact

- Nagiクライアント：`private-space`（コレクション・rkey・書き込み・設定の移行）、`/settings/data-storage` と `/settings/activity-analysis` の表示、i18n、全データ削除の棚卸し。
- AppView（別リポジトリ、suibari/bot-tan-core#422）：spaceの設定の取り込み、`exportPrivateData` と `completePrivateSpaceMigration` の `scope: settings`、状態の `settingsStorage`・`pendingFeatureOffs`・`bundledPausePeriods`。botたん側の判定は変わらない。
- lexicon（別リポジトリ）：2つのコレクションの定義と、space型宣言の `collections` への追加。移行済みの人の既存のセッションでは書き込みが権限不足になりうるため、そのときは再認可（AUTH-09）へ案内し、設定はAppViewに残す。
