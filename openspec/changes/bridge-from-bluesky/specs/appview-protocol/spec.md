## ADDED Requirements

### Requirement: API-22 引き継ぎの状態の取得・開始・取消

AppViewは、本人だけが使える認証必須のAPIとして、感情グラフの引き継ぎの状態の取得（`com.suibari.nagi.getBlueskySeed`）・開始（`com.suibari.nagi.startBlueskySeed`）・取消（`com.suibari.nagi.deleteBlueskySeed`）を提供しなければならない（MUST）。状態は `none`（未開始・取消済み）、`pending`（作成中）、`ready`（作成済み）、`insufficient`（対象が5件未満で作らなかった）、`failed`（失敗）のいずれかで、`ready` のときは採点した投稿の期間（日記の日付の `from`・`to`）を返す。開始は作成中・作成済みのときに重ねて作らず、今の状態を返す。取消は採点結果を削除して `none` を返す。件数は返さない。

#### Scenario: 開始の重複

- **WHEN** 作成中に再び開始を求める
- **THEN** 新しく作らず `pending` を返す

#### Scenario: 他人の状態

- **WHEN** 認証の無い要求または他人の引き継ぎを求める
- **THEN** 本人以外の状態や採点を返さない

#### Scenario: 取消

- **WHEN** 作成済みの引き継ぎの取消を求める
- **THEN** 採点結果を削除し `none` を返す

### Requirement: API-23 感情グラフの点の由来

`getDiaries` の `moods` は、Bluesky由来の点に `source: "bluesky"` を付けて同じ配列で返さなければならない（MUST）。その点の `text` は空文字で、ラベルを付けない。`setPostMood` はBluesky由来の点を受け付けない。`moodPending` にBluesky由来の投稿を数えない。

#### Scenario: 由来の点

- **WHEN** 引き継ぎが作成済みの本人が、その期間を含めて `getDiaries` を `moods` 付きで求める
- **THEN** Bluesky由来の点は `source: "bluesky"` と空の `text` で返る

#### Scenario: 由来の点の修正

- **WHEN** `setPostMood` にBluesky由来の点のURIを渡す
- **THEN** 修正を受け付けない

### Requirement: API-24 Nagi利用者の照会

AppViewは、DIDの一覧（1回に最大100件）を受けて、そのうち利用登録とNagiプロフィールのある相手だけの `ActorView` を返すAPI（`com.suibari.nagi.getActors`）を提供しなければならない（MUST）。登録の無い相手は応答に含めず、存在を区別できる情報を返さない。

#### Scenario: 登録の無い相手の照会

- **WHEN** `getActors` に登録の無い相手のDIDを含める
- **THEN** その相手を応答に含めない
