# Proposal

## Why

`/hatsunagi` はSPAのshellをそのまま返し、初期HTMLに `title`・`og:title`・`og:url` が無かった。2027-01-01の朝のXとMisskeyでの告知で、リンクカードが付かなかった。同日20:00の再告知までに直す（2027-01-01、オーナー承認）。

## What Changes

- `/hatsunagi` を `/api/spa?kind=hatsunagi` へ流し、タイトル・説明・`og:url` を差し込む（SEO-22）。
- 外部へ告知するURLは、JavaScriptなしでカードの情報を持つことを要件にする（SEO-22）。

## 非対象

- `/hatsunagi/:did`・`/advent`・`/wrapped` に `title` と `og:url` が無いこと、`/emoji`・`/cards` に差し込みが無いこと。[known-gaps.md](../../known-gaps.md) に記録する。
- 文面の変更、共有画像の新規作成、`src/app.html` の変更、プレビュー（SEASON-28）の変更。

## Capabilities

### Modified Capabilities

- `seo-deployment` — SEO-22を加える。

## Impact

`vercel.json`、`api/_spa-shell.ts`、`src/lib/og/html.ts`・`html.js`。画面の表示、保存されるデータ、AppView、lexiconは変えない。`/hatsunagi` の応答の `Cache-Control` は、`/advent` などと同じ値になる。
