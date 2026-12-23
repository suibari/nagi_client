# Proposal

## Why

VercelのHobbyプランのCDN Requestsが上限（1M/1M）に達した（issue #527、2026-12-24）。Hobbyは超過分を買えず、rolling 30日で上限を超えるとチームが止められる。2026-12-16〜23のCloudflareの実測では、コードだけで減らせる分として、Vercel Web Analyticsの閲覧の送信が8日間で約1.1万回（月約4.2万回）、ハッシュの無い静的ファイルの再検証が約2.1万回（月約7.8万回）あった（issue #528）。

## What Changes

- Vercel Web Analyticsを外し、アクセス解析をUmamiに一本化する。`@vercel/analytics` の依存を消す。OAuthとPushの診断はUmamiだけへ送る（項目と固定パスは変えない）。
- プライバシーポリシー（日本語・英語）からVercel Web Analyticsへの送信の記載を外し、診断の説明をUmamiの行へ移す。更新日を改める（MOD-05）。
- `vercel.json` で、ハッシュの無い静的ファイルに種類ごとの期間のキャッシュを付ける（画像・フォント・音声は7日、起動用スクリプトは1日、`robots.txt`・マニフェストは1日、OAuthのクライアントメタデータとアプリリンクの宣言は1時間）。
- 長期キャッシュを付けたパスにファイルが無いときは、既存の不変成果物と同じ `no-store` の404を返す（#457・#458）。
- `service-worker.js`、`/_app/env.js`、HTMLのキャッシュは変えない。
- Umamiの計測項目、チャンクの統合、Cloudflareの設定は変えない（#527の別の子issue）。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `seo-deployment` — SEO-08・SEO-11・SEO-13・SEO-15の送信先からVercelを外す。SEO-18（ハッシュの無い静的ファイルのキャッシュ）を加える。

## Impact

- `src/routes/+layout.ts`、`src/lib/oauth/diagnostics.ts`、`src/lib/notifications/push-diagnostics.ts`、`src/lib/compose-intent/intent.ts`、`package.json` とlockfile、`vercel.json`、プライバシーポリシー（日本語・英語）、`src/lib/legal/meta.ts`。
- 画面の見た目は変わらない（プライバシーポリシーの文面だけが変わる）。
- 同名で差し替えた画像などは、期間が過ぎるまで古い版が届く。差し替えるときはファイル名を変える。
- Previewの閲覧と診断はどの解析にも記録しなくなる（UmamiはPreviewで読み込まない、SEO-17）。
- お知らせは同梱しない。
