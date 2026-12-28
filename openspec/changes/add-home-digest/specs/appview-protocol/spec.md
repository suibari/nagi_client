# Spec Delta

## ADDED Requirements

### Requirement: API-49 おるすばんbotたんの取得と「わかった」

まとめは `com.suibari.nagi.getHomeDigest`（本人の認証が必要）で取り、`digest` が無ければまとめは無いものとして扱わなければならない（MUST）。各件の `post` は FeedItem で、`heavy` の件には `post` が無く `author` だけが届く。`summary` は botたんの1文（日本語）で、作れなかった件には無い。時刻（「さっき」「昨日の夜」など）は AppView が返す時点から数えたものなので、クライアントは書き換えずにそのまま出す。「わかった」は `com.suibari.nagi.ackHomeDigest` に、表示したまとめの `digestId` と `coveredUntil` をそのまま送る。409 `home_digest_updated` は、まとめが作り直されたことを表す（FEED-33）。AppView が `getHomeDigest` を持たない（404・501）ときは、まとめが無いものとして扱い、エラーを出さない。

#### Scenario: 通知で見られる投稿

- **WHEN** ホームに、閲覧者の投稿への返信や閲覧者へのメンションがある
- **THEN** AppView はそれをまとめに載せない（通知で見られるため。別枠は3行日記と作品だけ）

#### Scenario: 古いAppView

- **WHEN** AppView が `getHomeDigest` を持たず、まだまとめを出していない
- **THEN** まとめも点も出さず、エラーも出さない
