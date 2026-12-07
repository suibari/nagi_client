# Proposal

## Why

アプリ内のシェア導線が箇所ごとに別実装で、Nagiへシェアできる箇所とできない箇所がばらついている。季節イベント（アドカレ・ふりかえり・おみくじ）は「Nagi・Bluesky・リンクをコピー」の3つだが、名刺は端末の共有シートだけで、どこもシェア先がBlueskyの外へ広がらない。どの宛先からシェアされたかも計測していない。 [#330](https://github.com/suibari/nagi_client/issues/330) [#313](https://github.com/suibari/nagi_client/issues/313)

## What Changes

- シェアの操作を共通部品にまとめ、「Nagiでシェア」「Blueskyでシェア」「Xでシェア」「リンクをコピー」の4つを同じ並びと挙動で出す。
- 「Nagiでシェア」はログインしていない人にも出し、押すとシェアのためのログインへ案内する。
- 季節イベントのシェア（SEASON-14）を3つから4つにする。
- 名刺はプロフィールURLを4つの操作でシェアし、端末の共有シートで画像を渡す操作をやめる。「画像を保存」は残す。
- シェアの操作を押したとき、Umamiに `share_click` を宛先（`destination`）とシェアの種類（`share_kind`）つきで送る。日英のプライバシーポリシーを同時に改める。
- ニュースとラジオは今回は統一しない。共有するURLが外部の記事・曲で、Nagiのページへの共有に変えるには別の判断が要るため。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `ui-platform` — UI-13として、分野をまたぐシェアの操作の共通要件を加える。
- `seasonal-events` — SEASON-14をUI-13の4つの操作に合わせ、SEASON-12の「3つの操作」の記述を改める。
- `cards-zenkatsu` — CARD-08に名刺のシェアの操作を加える。
- `seo-deployment` — SEO-12としてシェア操作の計測を加える。

## Impact

アドカレのカード、ふりかえり（本人パネル・公開ページ）、初凪おみくじ（ダイアログ・公開ページ）、名刺ダイアログ、ログイン画面の案内文、Umamiのイベント、日英のプライバシーポリシーに影響する。AppView、OGP画像、シェア文面の内容は変えない。
