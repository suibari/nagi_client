# Proposal

## Why

季節イベントごとにシェアの操作が違っていた（アドカレとふりかえりは「Nagiでシェア」「Blueskyでシェア」「リンクをコピー」、おみくじは端末の共有シートとリンクのコピー）。2026-12-03、アドカレに揃え、今後のイベントも同じ3つにすると決めた。

## What Changes

- おみくじのシェアを「Nagiでシェア」「Blueskyでシェア」「リンクをコピー」にする（端末の共有シートはやめる）。
- 季節イベントの結果をシェアする操作は、イベントを問わずこの3つに揃えることを、カテゴリ共通の要件として定める（SEASON-14）。

## Capabilities

### Modified Capabilities

- `seasonal-events`：SEASON-12（おみくじのシェア）を変え、SEASON-14（シェアの操作をそろえる）を加える。

## Impact

クライアントの `SeasonalShareActions`（共有シートの分岐を外す）、おみくじの紙の画面と公開ページ、i18n。AppView は変わらない。
