# Proposal

## Why

[#344](https://github.com/suibari/nagi_client/issues/344)（change [add-news-day-archive](../add-news-day-archive/proposal.md)）でニュース一覧のカードを小型化してサムネイルを外し、「すべて」の先頭に「今日のおすすめ」枠を設けた。枠はbotたんのイチオシとして大きく見せる特集枠だが、文字だけなので、右サイドバーのbotたんニュース（画像あり）と比べても目立たない。 [#351](https://github.com/suibari/nagi_client/issues/351)

## What Changes

- 「今日のおすすめ」枠にだけ、記事のサムネイル（OGP画像）を出す。
- サムネイルの飛び先はNagiの詳細ページ（`/news/<rkey>`）とし、同じタブで開く。外部へ出ないので↗印は付けない（NEWS-10の作法どおり）。
- 選ばれた記事に画像が無いとき、画像のURLが安全でないとき（HTTPS以外）、画像を読み込めなかったときは、枠を文字だけで出す。
- 一覧と日付別ページの小型カードは今までどおりサムネイルを出さない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `news-chronicle` — NEWS-11 に、今日のおすすめ枠だけサムネイルを出すことと、その飛び先・画像が無いときの扱いを加える。

## Impact

ニュースカード（`NewsCard`）とニュース一覧（`src/routes/news/+page.svelte`）。閲覧者のブラウザが、おすすめに選ばれた記事の配信元から画像を1枚読むようになる（詳細ページ・右サイドバーと同じ読み方）。AppViewの呼び出し・保存されるデータ・認証・計測は変えない。
