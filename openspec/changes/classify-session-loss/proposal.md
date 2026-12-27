# Proposal

## Why

confidential clientへの切り替え（#534）の後、Android PWAのBlueskyアカウントで、短時間に2回ログインし直しを求められた（2026-12-28、[issue #564](https://github.com/suibari/nagi_client/issues/564)）。1回目は復元が理由の分からない失敗（`unknown`）で終わり、2回目は更新が `invalid_grant` で拒否された。認可から0〜0.1日なので、期限の満了ではない。真因は特定できていない。

いまの計測では、どの段階で失敗したか、`invalid_grant` がなぜ返ったか、保存したセッションが残っていたかが分からない。ログインし直すだけで古いセッションの置き換えが `oauth_session_lost_other` に数えられ、失効が続いたようにも見える。また、理由の分からない失敗では、保存したセッションが端末に残っていてもログアウトした表示になる。

## What Changes

- OAuth診断イベントに、固定の分類値の項目を4つ足す（`stage`・`oauthError`・`reason`・`storedSession`）。DID・トークン・エラーの原文は送らない。
- 認可からの戻りで同じアカウントの古いセッションを置き換える削除を、`oauth_session_lost_other` に数えない。置き換えを示す別のイベントも送らない。
- 起動時の復元が理由の分からない失敗で終わっても、保存したセッションが残っていれば、未ログインと確定せずに確認を続ける。この場合だけ「ログインし直す」を添える。
- 次に再発したときの判定手順を設計に書く。

`invalid_grant` による失効そのものは、この変更では止まらない。原因を次の再発の分類で判定してから、別の変更で直す。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-02に、理由の分からない失敗での確認の継続と「ログインし直す」を加える。
- `seo-deployment` — SEO-11に、診断の4項目と、置き換えを喪失に数えないことを加える。

## Impact

- `src/lib/oauth/`（`diagnostics.ts`・`client.ts`・`client-assertion.ts`・`restore-retry.ts`・`session.svelte.ts`）、`SessionRestoreNotice.svelte`、i18n（日本語・英語の文言2つ）、単体テスト・E2E。
- 端末に保存するデータ、AppView、認可の範囲は変えない。Umamiへ送る項目が4つ増える。
- `oauth_session_lost_other` と `oauth_restore_failed` の件数の意味が変わり、前の期間と単純には比べられない。
- プライバシーポリシーの文面は同梱しない。`storedSession` は現在の診断項目の列挙に無いので、文面の承認を別に求める。
- お知らせは同梱しない。
