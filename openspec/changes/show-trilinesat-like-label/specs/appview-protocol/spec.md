# Spec Delta

## ADDED Requirements

### Requirement: API-25 3行日記のTriLinesAtの♡

クライアントは、投稿ビューの `trilines` に省略可能な真偽値 `liked` を受け取り、TriLinesAtでその日記に♡が付いているかの表示（DIARY-12）にだけ使わなければならない（MUST）。♡の数や♡を付けた人は受け取らず、`liked` が無い場合は false と同じに扱う。この値のためにAppViewへ別の要求を送らない。

#### Scenario: 旧AppView

- **WHEN** AppView が `trilines` に `liked` を含めない
- **THEN** ♡の無い3行日記として表示し、エラーにしない
