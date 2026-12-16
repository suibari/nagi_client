# Proposal

## Why

お知らせの本文は書式の無い文章で、リンクは末尾にまとめるしかない。例や手順、文の途中のリンクがあると読みやすい（2026-12-16オーナー承認、[#404](https://github.com/suibari/nagi_client/issues/404)）。

## What Changes

- お知らせの本文で、太字・リンク・箇条書き・番号付きリスト・段落・罫線を使えるようにする。
- それ以外の書き方は、テストで止め、AppViewも配信しない。
- Pushには、記号を外した文面を渡す。
- 本文の後にまとめるリンク（`links`）は、主な行き先用に残す。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `ui-platform` — UI-23に、お知らせの本文の書き方を加える。

## Impact

お知らせの右サイドバーの枠と一覧、AppView（別リポジトリ）の検査とPushの文面に影響する。データの形と承認の記録は変えない。お知らせの文面は変えない。
