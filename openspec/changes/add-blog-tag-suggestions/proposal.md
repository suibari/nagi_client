# Proposal

## Why

執筆ページのタグ欄は完全な自由入力で、候補が出ない。タグの無い記事はブログ一覧に載らず（[#343](https://github.com/suibari/nagi_client/issues/343)）、棚はタグから自動で作るため表記ゆれがあると棚が割れる（[#348](https://github.com/suibari/nagi_client/issues/348)）。付け忘れを減らし、既存タグの再利用を促したい。 [#353](https://github.com/suibari/nagi_client/issues/353)

## What Changes

- タグ欄に、入力前から候補のチップを出す。「あなたのタグ」（本人の公開済み記事のタグ）を先に、「よく使われているタグ」（ブログ一覧の3件以上の記事に付いたタグ）を後に、合わせて10個まで。押すとタグが付く。
- 入力中は、打ちかけを含む既存タグを候補に出す（前方一致を先に10個まで）。
- 候補に無いタグも、今までどおり Enter や入力欄から離れることで付けられる。変換確定の Enter でタグを付けないガードも保つ。
- 候補に記事数は出さない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `blog-publication` — BLOG-07 に、タグ欄の候補（入力前・入力中）と自由入力の維持を加える。

## Impact

`ComposerArticleMeta`（記事メタ欄）、`$lib/blog/directory.ts`（候補の元データの取得）、新しい `$lib/blog/tagSuggestions.ts`、日英の文言。AppView は変えない。候補の元は既存の `listIndexableBlogs`（閲覧者なしの公開一覧。ブログ一覧と同じメモを共有する）。PDS への書き込み・保存するデータ・計測は変えない。
