## MODIFIED Requirements

### Requirement: BSKY-01 データ境界

Blueskyは本人PDSのatproto-proxyから取得し、Nagi AppViewを中継・保存先にしてはならない（MUST）。独自の表示型へ変換し、Nagi PostViewへの変換でBluesky URIをNagiリアクションAPIに渡す経路を作らない。Blueskyへの操作（いいね・リポスト・返信・引用・削除・ミュート・ブックマーク・通報）は本人PDSへ直接行い、Nagiのリアクション・返信の操作と見た目でも区別する。いいね・返信・リポスト・引用の数は取得しても捨て、画面のどこにも件数を出してはならない（MUST NOT）。

例外として、本人が引き継ぎで選んだ場合に限り、AppViewは本人のBluesky投稿を読んで気分を採点し、採点結果だけを保存してよい（DIARY-09）。本文は採点を待つあいだだけ持ち、採点の後に残さない。Blueskyのコンテンツを他の利用者へ中継しない。フォローの取り込み（PROFILE-12）では、クライアントが本人PDSの公開フォローレコードを読み、AppViewにはNagiの利用者かどうかの照会だけをする。

#### Scenario: Bluesky投稿の描画

- **WHEN** フィードと会話を取得する
- **THEN** 表示部品だけを再利用し、Nagiのリアクション・返信の操作を付けない
- **AND** Bluesky専用の操作だけを、自分がしたかどうかの状態とともに表示する

#### Scenario: 操作の送信先

- **WHEN** Bluesky投稿にいいね・リポスト・返信などの操作をする
- **THEN** 本人PDSへ送り、Nagi AppViewのAPIへBlueskyのURIを渡さない

#### Scenario: 引き継ぎの採点

- **WHEN** 本人が感情グラフの引き継ぎを選ぶ
- **THEN** AppViewは本人の投稿の採点結果（URI・時刻・日付・気分）だけを残し、採点の後に本文を残さない
