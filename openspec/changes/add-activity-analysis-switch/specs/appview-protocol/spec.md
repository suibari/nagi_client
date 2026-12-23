# Spec Delta

## ADDED Requirements

### Requirement: API-44 機能のスイッチの取得と保存

AppViewは、本人が止められる機能の状態を、設定の取得（`getPreferences`）の `featureSwitches` で機能の名前ごとの真偽値として返さなければならない（MUST）。保存（`putPreferences`）の `featureSwitches` には変えた機能だけを送り、送らなかった機能は変えない。知らない機能の名前や真偽値でない値は、保存せずに要求の誤りとして断る。クライアントは、応答に無い機能を使うものとして扱い、知らない機能の名前は無視する。

最初の機能は `activityAnalysis`（PROFILE-22）とする。止めているあいだ、AppViewは止めた機能の結果（称号・関心タグ・おすすめ理由・ふりかえり）を返さず、Blueskyからの感情グラフの引き継ぎの開始を `activity_analysis_paused` で断る。

#### Scenario: 1つだけ変える

- **WHEN** クライアントが `featureSwitches: { activityAnalysis: false }` を保存する
- **THEN** AppViewはアクティビティ解析だけを止め、応答の `featureSwitches` で確定した値を返す

#### Scenario: 項目が無い

- **WHEN** 応答に `featureSwitches` が無い、または機能の名前が無い
- **THEN** クライアントはその機能を使うものとして表示する

#### Scenario: 止めているあいだに引き継ぎを始める

- **WHEN** 止めている人が感情グラフの引き継ぎを始めようとする
- **THEN** AppViewは `activity_analysis_paused` で断り、クライアントはアクティビティ解析を止めているためと示す
