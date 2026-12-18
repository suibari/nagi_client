# Proposal

## Why

ログイン画面で「アカウント作成」を押すと出る登録先の選択で、Nagi（おすすめ）の選択肢に「リスト投稿は、いまはご利用いただけません。」と添えている。リスト投稿はまだ提供していない当面先の機能で、いまのNagiのサーバーのアカウントの制約として書くのは不適切である（2026-12-18、オーナー指示）。

## What Changes

- Nagiの選択肢の説明から、リスト投稿についての一文を外す。代わりの文は入れない。日本語・英語とも同じにする。
- 「Nagiが運営するサーバーに登録します。」（英語は「Creates your account on a server run by Nagi.」）は残す。
- Nagiのサーバーの許可の画面（`pds-ui`）で、リスト投稿の許可を断られたときに出す一言は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-07（Nagiのサーバーが登録を受け付けているときの選択肢の説明）。

## Impact

- i18n（日本語・英語）の `loginSignupNagiNote`。
- E2E `tests/e2e/signup-analytics.spec.ts` の期待値。
- 認可の開始、保存するデータ、外部サービスへの書き込み、計測のイベントは変わらない。
- お知らせは同梱しない。
