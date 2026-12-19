# Spec Delta

## MODIFIED Requirements

### Requirement: API-07 型に記録された契約

APIのoptional項目、本人にだけ返る項目、合成URI、時刻、ページング、旧レスポンスの意味は[導入時原文資料](../../../../reference/comment-snapshot/appview-protocol.md)のsrc/lib/api/types.ts出典を保持しなければならない（MUST）。型に値が存在しないことをゼロ・未読・公開許可と読み替えない。サーバ実装はこのリポジトリで検証済みとは扱わない。

表示できない投稿は `deleted: true` で返り、理由が分かるときは `unavailableReason` に `moderation-policy`（モデレーションで表示対象外）、`processing-failed`（処理の失敗）、`operator-hidden`（運営の全体非表示、API-19）、`account-inactive`（投稿者のアカウントが停止・凍結中）のいずれかが付く。理由が無いものは削除として扱い、知らない値も同じにする（FEED-28）。

#### Scenario: 旧レスポンス

- **WHEN** 新規optionalフィールドが無い
- **THEN** 対応する機能の未確認・互換フォールバック規則を使う

#### Scenario: 停止中のアカウントの投稿

- **WHEN** AppViewが、停止・凍結中のアカウントの投稿をスレッドや引用先として返す
- **THEN** 本文を持たず、`deleted: true` と `unavailableReason: "account-inactive"` が付く
