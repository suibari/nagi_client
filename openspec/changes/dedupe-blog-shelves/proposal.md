# Proposal

## Why

[#343](https://github.com/suibari/nagi_client/issues/343) でブログ一覧に棚を入れたが、記事は付いているタグのすべての棚に載る。複数のタグを持つ連載の記事が、いくつもの棚を同じ記事で埋めてしまい、棚を並べても別の記事に出会えない。 [#348](https://github.com/suibari/nagi_client/issues/348)

## What Changes

- 棚を表示順に埋め、先の棚に載った記事は後の棚に出さない。後の棚は残りの記事から新しい順に4件まで並べる。
- 重複を除いて記事が0件になった棚は表示しない。
- 棚の見出しの記事数は、重複を除いた後にその棚に並ぶ記事の数にする。
- 棚を作る条件（3件以上）・棚の並び順・「もっと見る」先（`/blog?tag=`）は、重複を除かないそのタグの全件のまま変えない。
- 新着一覧・著者チップ・タグの一覧は対象外。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `blog-publication` — BLOG-08 に、棚同士で記事を重複させないことを加える。

## Impact

`src/lib/blog/shelves.ts` の棚の生成だけ。AppView の呼び出し・保存データ・計測は変えない。
