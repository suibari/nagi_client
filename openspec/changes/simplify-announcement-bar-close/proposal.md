# Proposal

## Why

お知らせのバーの閉じるボタンだけが、×を丸で囲んだ独自の見た目で、ほかの画面の閉じるボタンとそろっていない（2026-12-17オーナー指示）。

## What Changes

- バーの×の丸い枠をなくし、線の太さも含めて、ほかの画面と共通の×にする。
- 押せる範囲（44px）、読み上げの名前、閉じたときの動きは変えない。
- 右サイドバーの枠は、×ではなく「見ました」の文字のボタンなので変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `ui-platform` — UI-19の、バーの閉じる操作の見せ方。

## Impact

`AnnouncementBar.svelte` だけに影響する。AppViewとデータの契約は変わらない。
