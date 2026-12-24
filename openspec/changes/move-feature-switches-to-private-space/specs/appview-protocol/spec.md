# Spec Delta

## ADDED Requirements

### Requirement: API-47 機能のスイッチの保存先

保存先が自分のPDSで機能のスイッチも移し終えた利用者（PREF-10）では、AppViewはspaceの `com.suibari.nagi.private.featureSwitch` と `com.suibari.nagi.private.activityAnalysisPause` を正本として取り込み、取り込んだ値を `featureSwitches`（API-44）で返さなければならない（MUST）。この利用者からの `featureSwitches` の保存は、止める（false）だけを受け付け、戻す（true）は `moved_to_private_space`（409）で断る。受け付けた停止は、spaceにそれ以降の記録が入るまで優先する。止めていた期間は、重なる・隣り合うものをまとめ、100を超えたら古い側から1つに束ねる。

#### Scenario: 移した人が戻そうとする

- **WHEN** 機能のスイッチを移し終えた利用者のクライアントが、AppViewへ `featureSwitches: { radio: true }` を保存する
- **THEN** AppViewは `moved_to_private_space` で断り、クライアントは保存先を読み直してspaceへ書く

### Requirement: API-48 機能のスイッチの移行の状態

AppViewは `getPrivateSpaceStatus` で、機能のスイッチの保存先（`settingsStorage`）、受け付けた停止（`pendingFeatureOffs`）、束ねた停止期間の数（`bundledPausePeriods`）を返さなければならない（MUST）。移行済みでまだ移していない利用者の値は、`exportPrivateData` と `completePrivateSpaceMigration` の `scope: settings` で書き出して照合する。照合が一致するまでは、spaceの設定を取り込まない。

#### Scenario: 移していない人のspaceが空

- **WHEN** 機能のスイッチを移していない移行済みの利用者のspaceに、設定のレコードが無い
- **THEN** AppViewは止めている機能を止めたまま返す
