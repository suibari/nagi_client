# Tasks

## 1. クライアント

- [x] 1.1 `/settings/bot-reply` に返信の確率と返事の長さを並べたページを作り、変えた項目だけを1回で保存する。i18n（ja/en）を整理する
- [x] 1.2 `/settings/bot-reply-freq` を新しいページへの転送にし、`/settings/bot-reply-length` と確認用ページを削除する
- [x] 1.3 設定画面の「botたん」グループの項目を1つにまとめる
- [x] 1.4 E2Eで、未設定の初期値・変えた項目だけの保存・保存値の復元・旧URLの転送を確認し、`pnpm check` を確認する

## 2. 仕様書の同期

- [x] 2.1 `preferences-profile` のspec.mdとdesign.md（D8）を実装と一致させる
- [x] 2.2 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` で、今回の変更にエラーがないことを確認する

## 実施記録

- 1.1：`SettingRow` の `control` に3択を置き、スマホ幅では既存の設定画面と同じく幅いっぱいに広がることを390px・1100pxの画面で確かめた。
- 1.4：E2Eの `bot-reply-settings.spec.ts` 3件（長さだけの保存、両方を1回で保存、旧URLの転送）が成功。`pnpm check` のエラー26件はいずれも既存のテストファイルで、変更したファイルにはない。

## Workflow follow-up

- 主仕様（PROFILE-02）とdesign.md（D8・実装の入口）は実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- AppView・botの変更はない。クライアントの本番反映は `add-bot-reply-length` と同じく、AppViewの反映の後に行う。
