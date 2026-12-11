# Proposal

## Why

通知画面の未読の線が、上下の端で内側へ曲がり「左カッコ」の形に見える（issue #341）。ニュース一覧（`/news`）の未読のカードは、まっすぐな線1本に見える。

通知のカードは `.card` の角丸（`--r-md`、8px）を持ち、未読の線は `inset` の影で描いている。`inset` の影は角丸に沿って描かれるため、線の上下端が曲がる。ニュース一覧のカードは角丸が0なので曲がらない。線の後ろに並べていた `var(--shadow-card)` は全配色で見えない影（`0 0 #0000`）であり、形には関係しない。

## What Changes

- 未読の線を、通知でもニュース一覧と同じまっすぐな線1本にする。NOTIFY-11に線の形を明記する。
- 共通の指定（`components.css` の `.notification.unread, .news-card.unread`）で角丸を外し、影の並びを線だけにする。

## 非対象

- 未読の線を出す場所（未読の通知とニュース一覧のカード）と、未読の判定・保存。
- フィード・右サイドバーのニュース・ラジオの枠。change [unify-unread-accent-bar](../2026-12-08-unify-unread-accent-bar/proposal.md) 以降、線も線のためのクラスも持たないので、この変更の影響を受けない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `notifications-unread` — NOTIFY-11「未読の通知の線」に、線がまっすぐな1本であることを加える。

## Impact

`src/routes/styles/components.css` の未読の指定だけを変える。未読の通知のカードは角丸が0になるが、`.card` の背景は透明（`--panel-bg: transparent`）で枠も影もないため、線以外の見た目は変わらない。ニュース一覧のカードはもともと角丸0で、外した影は見えないため見た目は変わらない。AppView・lexicon・保存されるデータは変えない。
