# Design

## Context

「Nagiの名刺」の画面は `SettingsSection` を使っていたが、候補が無いときの文言を面の中に余白なしで置き、候補の欄には独自の余白を付けていた。

## Goals / Non-Goals

ほかの設定の画面と同じ部品と余白に揃え、URLを短くする。名刺の見た目そのもの（`BusinessCard`）と、画面の内容・順序は変えない。

## Decisions

- **行の部品に載せる**：候補の欄も、候補が無いときの文言も `SettingRow` に載せ、余白を設定の行と同じにする。候補の列は、名刺の部品が読みやすい幅で止まる（30rem）のに合わせる。
- **旧URLは転送する**：`/settings/bot-reply-freq`・`/settings/diary` と同じく、旧URLを開いたら新しいURLへ転送する。通知やブックマークに残った旧URLからも着く。
- **名前を寄せる範囲**：画面と開発用の確認ページ・E2E・画面の文言のキーは `card` に寄せる。AppViewとの契約である `businessCard`・`businessCardCandidate` と、通知・プロフィール・Aboutで共有する名刺の部品とCSS（`BusinessCard`、`.business-card`）は、契約や影響範囲が大きいので変えない。

## Risks / Trade-offs

- 候補のひとことの枠の余白と見出しの太さは、通知画面の候補にも効く。どちらも同じ部品なので揃うほうを選ぶ。
