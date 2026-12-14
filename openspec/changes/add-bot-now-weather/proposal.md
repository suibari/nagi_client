# Proposal

## Why

いまのbotたんの空（UI-15）は時刻だけで決まり、外が雨でも雪でも同じ空になる。botたん側では横浜の天気を晴・雨・雪に分けてドット絵へ反映する準備が進んでいる（bot-tan-core [#304](https://github.com/suibari/bot-tan-core/pull/304)）。Nagi側でも背景の空に雨や雪を降らせ、botたんが「いまの天気の中にいる」と感じられるようにする（オーナーの決定）。botたんのドット絵そのものは変えず、太陽と月の移動と同じ層の演出として加える。

## What Changes

- 天気が雨のときは空に雨粒が落ち、雪のときは雪が舞うアニメーションを、太陽・月・星と同じ背景の層（botたんの絵より奥）に描く。晴（曇り・霧を含む）、天気が無い・分からない、取得に失敗したときは従来どおり何も降らせない。
- 天気は AppView の `GET /api/bot-sprite` が返す `sprite.weather`（描いたときの横浜の天気の区分 `sunny` / `rainy` / `snowy`、無ければ `null`）を使う。クライアントから天気サービスへ直接は問い合わせず、地点は横浜固定で位置情報は使わない。
- 右サイドバーの枠（UI-14）、フィードの畳んだ帯と展開した枠（UI-17）のすべてで同じ天気を出す。
- 動きを減らす設定（`prefers-reduced-motion: reduce`）では雨粒・雪を止めて表示する。
- 画面の文言は追加しない（雨・雪は飾りとして読み上げない）。画像でシェア（UI-18）の画像には天気を描かない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `ui-platform` — UI-15 に天気の演出を加える。

## Impact

`$lib/bot-now/` のシーン（`BotNowStage`）と天気の区分・粒の配置、`BotSpriteView` の型。AppView の呼び出し方と頻度は変えない。`sprite.weather` は bot-tan-core #304 で加わる予定の未マージのフィールドで、届かない間は従来どおり何も降らない。
