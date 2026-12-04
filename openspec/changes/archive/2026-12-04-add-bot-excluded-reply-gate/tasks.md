# Tasks

## 1. クライアント

- [x] 1.1 `NagiReplyGate` に `human` を加え、保存・復元とレコードへ書く値（`replyGate` なし）のユニットテストを追加する
- [x] 1.2 `postSilentFlags` で `human` のとき `botSilent: true` だけを返すようにし、POST-10の新しいシナリオのユニットテストが通ることを確認する
- [x] 1.3 `PostScopeDialog` の選択肢を4択にし、3行日記では `human` を出さない。i18n（ja/en）を追加する
- [x] 1.4 3行日記で保存値が `human` のとき「誰でも」として書き、保存値は変えないことをテストする（D3）
- [x] 1.5 `Composer`・`TrilinesComposer` の公開範囲ボタンに「botたん以外」の目印を出す
- [x] 1.6 `reply-gate.spec.ts` に「botたん以外」で投稿するE2Eを足し、`pnpm test`・`pnpm check`・関連するE2Eを確認する

## 2. 仕様書の同期

- [x] 2.1 `post-composer` のspec.mdとdesign.md（D10）を実装と一致させる
- [x] 2.2 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` が通ることを確認する

## 実施記録

- 1.6：`npx vitest run src/lib/post` は83件成功。`pnpm check` のエラー26件はいずれも既存のテストファイル（`@types/node` の未解決など）で、変更したファイルにはない。E2Eは `reply-gate.spec.ts`（「botたん以外」と3行日記での扱いを追加）・`post-assist.spec.ts`・`bsky-interactions.spec.ts` の34件が成功。

## Workflow follow-up

- 主仕様（POST-10）とdesign.md（D10）は実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- lexicon・AppView・botの変更は不要で、クライアントの反映だけで有効になる。
