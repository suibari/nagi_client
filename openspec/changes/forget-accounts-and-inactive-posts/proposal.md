# Proposal

## Why

AppViewは、アカウントの削除・停止・凍結を反映するようになる（[bot-tan-core#331](https://github.com/suibari/bot-tan-core/pull/331)）。停止・凍結中のアカウントの投稿は、スレッドの中では本文の無い印として返り、`unavailableReason: "account-inactive"` が付く。[Issue #448](https://github.com/suibari/nagi_client/issues/448)。

このとき、クライアントには事実と食い違う表示と、利用者が自力で解消できない状態が1つずつある。

- 表示できない投稿の印は、知らない理由を「この投稿は削除されました」と出す。停止中のアカウントの投稿は削除されていない。本人が見ると「投稿の正本はあなたのPDSに残っています。」も出る。
- 登録済みアカウントの一覧（AUTH-11）からアカウントを外せるのは、そのアカウントでログアウトしたときだけである。削除したアカウントは、選ぶと認可に進んで詰まり、今のアカウントになれないので、ログアウトで外すこともできない。サイトのデータを消すしかない。Blueskyのアカウントを誤って削除し、新しいアカウントで戻ってきた利用者の端末に、前のアカウントが残り続けている。

表示できない投稿の理由ごとの表示は、どの `spec.md` にも書かれていない（MOD-07は運営の非表示だけを扱う）。

## What Changes

- 表示できない投稿の印の要件をFEED-28として加える。既存の理由（削除・モデレーション・処理の失敗・運営の非表示）の表示を書き、`account-inactive` では「この投稿は表示できません」を、削除と同じ控えめな見た目で出し、本人にもPDSの注記を出さない。
- 設定の「アカウント操作」で、使用中でないアカウントの行の横に「この端末から削除」を置く（AUTH-11）。押すと確認なしでこの端末の一覧から外し、そのアカウントのPush登録の解除と、保存してあるOAuthセッションの取り消しを試みる。失敗しても端末からは消す。使用中のアカウントには置かない。PCのアカウントのメニューには置かない。
- 一覧から外したアカウントのPush登録も解除する（NOTIFY-10）。
- AppViewの型契約（API-07）に、表示できない投稿の理由の値を加える。

停止中のアカウントの専用のプロフィール表示、`accountStatus` を使った新しい表示は作らない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `feed-thread`：FEED-28（表示できない投稿の印）を加える。
- `auth-session`：AUTH-11に、この端末の一覧からの削除を加える。
- `notifications-unread`：NOTIFY-10に、一覧から外したアカウントのPush登録の解除を加える。
- `appview-protocol`：API-07に、表示できない投稿の理由の値を加える。

## Impact

- クライアント：`src/lib/api/types.ts`、`PostUnavailableNotice.svelte`、`src/lib/oauth/`（`session.svelte.ts`・`client.ts`）、`src/lib/notifications/push.svelte.ts`、`src/routes/settings/+page.svelte`、表示文言（日本語・英語）、テスト。
- AppView：`account-inactive` を返すのは bot-tan-core#331 の公開後。それまでは印が出る場面が無い。
- お知らせは同梱しない。
