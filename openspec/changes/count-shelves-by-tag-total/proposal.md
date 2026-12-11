# Proposal

## Why

[#348](https://github.com/suibari/nagi_client/issues/348) で棚同士の重複除去を入れた際、見出しの記事数が並ぶカードの数より多くなる件について、当初は「並んでいる件数に合わせる」と決め、[PR #349](https://github.com/suibari/nagi_client/pull/349) で棚に並ぶ記事の数にした。その後オーナーが再検討し、見出しはそのタグが付いた記事の総数にすると判断を変更した（2026-12-09）。 [#357](https://github.com/suibari/nagi_client/issues/357)

## What Changes

- 棚の見出しの記事数を、そのタグが付いた記事の総数に戻す。重複除去でカードが減った棚では、見出しの記事数がカードの数より多くなる。
- カードの並び（棚同士の重複除去・最大4枚）、棚を作る条件（3件以上）と並び順、「もっと見る」先（`/blog?tag=` の全件表示）は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `blog-publication` — BLOG-08 のシナリオ「棚を自動で作る」「複数の棚のタグを持つ記事」の見出しの記事数を、タグの総数にする。

## Impact

`src/lib/blog/shelves.ts` の棚の件数だけ。AppView の呼び出し・保存データ・計測は変えない。
