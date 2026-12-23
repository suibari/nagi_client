# Proposal

## Why

「Nagiの名刺」の画面は、候補が無いときの文言が枠に密着し、候補の欄も独自の余白で、ほかの設定の画面と見た目が揃っていなかった。URLも `/settings/business-card` と長かった（オーナー指示、2026-12-24）。

## What Changes

- 「Nagiの名刺」の画面のURLを `/settings/card` にし、旧URL `/settings/business-card` は転送する。設定一覧と通知からの入口も新しいURLへ向ける。
- 候補の欄と、候補が無いときの文言を、ほかの設定の画面と同じ行の余白に揃える。候補のひとことの枠の余白と見出しの太さを揃える（通知画面の候補にも効く）。
- コード上の名前（ルート、開発用ページ、E2E、文言のキー）を `card` に寄せる。AppViewとの受け渡しの名前（`businessCard`、`businessCardCandidate`）と、名刺の部品（`BusinessCard`）は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-25に、画面のURLと旧URLの転送を加える。

## Impact

クライアントだけの変更。お知らせは出さない。
