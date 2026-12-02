# Proposal

## Why

アドカレのツリーには、カードを書いた人のアバターが飾りとして並ぶ。誰のカードか知るには飾りを開くしかない。タイムラインなどのアバターと同じように、ホバーで名刺を出せば、開く前に書いた人が分かる。

## What Changes

- ツリーの公開済みの飾りにマウスを乗せるか、キーボードでフォーカスすると、書いた人の名刺を出す。タイムラインのアバターと同じ待ち時間と閉じ方を使う。
- クリックの動作は変えない（カードのダイアログを開く。プロフィールへは移動しない）。
- ホバーができる端末（`hover: hover` かつ `pointer: fine`）だけで有効にする。タッチ端末では出さない。
- 未公開の飾りとカードのダイアログ内のアバターは対象外。

## Capabilities

### New Capabilities

### Modified Capabilities

- `seasonal-events` — アドカレのツリーでホバーの名刺を出す要件を加える（SEASON-02）。

## Impact

`src/lib/components/AdventTree.svelte`、`AvatarLink.svelte` のホバー処理（共通化する）、`ActorHoverCard.svelte`。AppViewと保存データには影響しない。名刺の取得は既存の `loadCard()` とそのキャッシュを使う。
