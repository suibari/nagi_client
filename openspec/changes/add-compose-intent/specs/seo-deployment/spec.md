## ADDED Requirements

### Requirement: SEO-13 投稿インテントの文面を解析へ送らない

投稿インテント（POST-14）の `/compose` を開いたとき、Vercel Web AnalyticsとUmami Cloudのどちらへも、クエリ文字列とハッシュを送ってはならない（MUST NOT）。

#### Scenario: 文面付きで開く

- **WHEN** 本番で `/compose?text=...` を開く
- **THEN** 解析にはページのパスだけを送り、文面は送らない
