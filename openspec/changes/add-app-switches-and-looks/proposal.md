# Proposal

## Why

使っているアプリ（change `auto-profile-apps`・`add-atmosphere-apps`）は、姉妹アプリを全体でしか止められず、1つだけ隠したい人は全部を止めるしかない。また、どのアプリも同じ行の見た目で、ウィジェットとしての楽しさが無いとの指摘があった（オーナー、2026-12-16）。

## What Changes

- 全体のスイッチに加えて、アプリごとのスイッチを置く。姉妹アプリは既定で表示、ほかの開発元のアプリは既定で非表示のままとする。
- 1枚の縦の一覧をやめ、大きさの違うウィジェットを並べる。はじめに出す数を3つから4つにする。
- 姉妹アプリのウィジェットに、アプリごとの色と意匠を付ける。どの見た目を使うかはAppViewの定義が返す。

出してよい中身の条件（PROFILE-14・16・18）は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-13・PROFILE-15を変え、PROFILE-19を加える。
- `appview-protocol` — API-27に見た目の名前を加え、API-28をアプリごとの表示の設定に広げる。

## Impact

AppView（bot-tan-core）の移行 `0120` を、選んだアプリの配列から、アプリごとの表示の有無（`choices`）へ作り直す。未適用で未公開のため、データの移し替えは要らない。`getPreferences`・`putPreferences` の項目名も変わる。クライアントはプロフィールのウィジェットとプロフィールの設定に影響する。反映は移行0119・0120、AppView、クライアントの順に行う。
