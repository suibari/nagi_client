## ADDED Requirements

### Requirement: API-22 引き継ぎの状態の取得・開始・止める・削除

AppViewは、本人だけが使える認証必須のAPIとして、感情グラフの引き継ぎの状態の取得（`com.suibari.nagi.getBlueskyMoodImport`）・開始（`startBlueskyMoodImport`）・止める（`cancelBlueskyMoodImport`）・削除（`deleteBlueskyMoodImport`）を提供しなければならない（MUST）。応答は `state`（`none`・`queued`・`scoring`・`done`・`insufficient`・`failed`・`canceled`）と、件数・期間・失敗の理由・次に開始できる時刻を持つ。

開始は、`queued`・`scoring`・`done` のときは新しく作らず今の状態を返す。作成済みを作り直すには先に削除する。2回目以降の開始は前回の開始から6時間あけ、それより早い開始は `rate_limited`（429、`Retry-After` 付き）で拒む。初回の開始には掛からない。止めると採点済みの分も残さない。

#### Scenario: 状態の取得

- **WHEN** 本人が `getBlueskyMoodImport` を求める
- **THEN** `state` のほか、`postCount`・`scoredCount`・`moodCount`・`queuePosition`・`windowStart`・`windowEnd`（対象期間の始まりと終わりの時刻）・`error`（`too_few_posts`・`actor_unavailable`・`fetch_failed`・`expired`）・`retryAfter`（次に開始できる時刻）を、ある分だけ返す
- **AND** 未開始と削除済みはどちらも `none` を返す

#### Scenario: 開始の重複

- **WHEN** 順番待ち・採点中・作成済みのときに再び開始を求める
- **THEN** 新しく作らず、今の状態を返す

#### Scenario: 開始し直しの間隔

- **WHEN** 止めた・削除した・失敗した後、前回の開始から6時間たたずに開始を求める
- **THEN** `rate_limited` で拒み、次に開始できる時刻を `retryAfter` と `Retry-After` で返す

#### Scenario: 開始の拒否

- **WHEN** 順番待ちが上限に達しているとき、または利用登録の無い本人が開始を求める
- **THEN** それぞれ `queue_full`（429、`Retry-After` 付き）、`not_registered`（403）で拒む

#### Scenario: 他人の状態

- **WHEN** 認証の無い要求または他人の引き継ぎを求める
- **THEN** 本人以外の状態や採点を返さない

#### Scenario: 止める

- **WHEN** 順番待ちまたは採点中の引き継ぎを止める
- **THEN** 採点済みの分も残さず `canceled` を返す

#### Scenario: 削除

- **WHEN** 作成済みの引き継ぎの削除を求める
- **THEN** 採点結果をすべて消し、`none` を返す

### Requirement: API-23 Bluesky由来の点の返し方

`getDiaries` は、期間指定に `moods=true` と `blueskyMoods=true` の両方を付けたときだけ、Bluesky由来の点を `moods` とは別の配列 `blueskyMoods` で返さなければならない（MUST）。各点は `uri`・`date`・`createdAt`・`valence`・`source: "bluesky"` だけを持ち、本文を持たない。Bluesky由来の点しか無い日にも、その日の窓（`moodDayWindows`）を返す。`blueskyMoods` を付けない要求には返さず、`moods` に混ぜない。`setPostMood` はBluesky由来の点を対象にしない。`moodPending` にBluesky由来の投稿を数えない。

#### Scenario: 由来の点

- **WHEN** 引き継ぎが作成済みの本人が、その期間を含めて `getDiaries` を `moods=true&blueskyMoods=true` で求める
- **THEN** Bluesky由来の点は `blueskyMoods` に本文なしで返り、`moods` には含まれない

#### Scenario: 旧クライアント

- **WHEN** `blueskyMoods` を付けずに `getDiaries` を `moods` 付きで求める
- **THEN** Bluesky由来の点を返さない

### Requirement: API-24 Nagi利用者の照会

AppViewは、DIDの一覧（1回に最大100件）を受けて、そのうち利用登録とNagiプロフィールのある相手だけの `ActorView` を返すAPI（`com.suibari.nagi.getProfiles`）を提供しなければならない（MUST）。登録の無い相手は応答に含めず、存在を区別できる情報を返さない。

#### Scenario: 登録の無い相手の照会

- **WHEN** `getProfiles` に登録の無い相手のDIDを含める
- **THEN** その相手を応答に含めない
