# Proposal

## Why

絵文字の通報は「絵文字ミュート」と表示するようになった（change `label-emoji-mute-in-reports`）。一方で投稿・リアクションの通報とbotたんへのFBには「自分には表示しない」が残り、同じミュートを保存する操作なのに名前が揃っていない。設定のミュート一覧の説明も二つの呼び方を併記している。

## What Changes

- 通報ダイアログのミュートの選択肢を、投稿とbotたんへのFBでは「投稿ミュート」、リアクションでは「リアクションミュート」と表示する。英語は “Mute post” / “Mute reaction”。
- 補足文・最初の選択状態・保存の条件と保存先は変えない。
- 設定のミュート一覧の説明と、日英のプライバシーポリシーの通報・ミュートの説明を同じ呼び方に揃える。

## Capabilities

### New Capabilities

### Modified Capabilities

- `moderation-privacy` の MOD-06 で、投稿・リアクション・botたんへのFBの選択肢の文言を定める。

## Impact

通報ダイアログ、ミュート設定画面、日英のi18n、日英のプライバシーポリシー、通報のE2E。AppView・保存データ・ミュートの適用範囲は変えない。
