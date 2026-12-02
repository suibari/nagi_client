# Proposal

## Why

change `add-report-actions` で、通報するときに「自分には表示しない」を選ぶと、その投稿・リアクション・絵文字が通報者に見えなくなるようにした。この記録は、ユーザーやハッシュタグのミュートと同じく、本人だけが持つ非公開の設定である。いわば投稿ミュート・リアクションミュート・絵文字ミュートにあたる。

ところが実装では、ミュートとは別の表（`report_hides`）としてNagiのサーバーにだけ保存した。そのため次の2点が実態と合わない。

- 「データの保存先」で自分のPDSへ移した人でも、この記録だけはNagiのサーバーに残る。PREF-04は「移るもの」にミュートを挙げており、利用者は非公開データが自分のPDSに置かれると考える。
- プライバシーポリシーが、この記録を保存することに触れていない。

本番へ出す前の今なら、保存の仕組みをミュートへ寄せられる。後から移すと、別の表に溜まった記録の移行が要る。

## What Changes

- 「自分には表示しない」の記録を、ミュートの種類として保存する。ミュートの対象に、ユーザー・ハッシュタグに加えて **投稿・リアクション・絵文字** を足す。リアクションは「送り手と投稿」の組を対象にする。
- 保存先はミュートに従う。保存先がNagiの人はNagiのサーバーに、自分のPDSの人はPDSの非公開の領域（`com.suibari.nagi.private.mute`）に書く。移行・Nagiへ戻す・取り込みも、ミュートと同じく扱う。
- 書き込みは、通報が運営に届いたあとに、クライアントがミュートの保存として行う（保存先の振り分けはミュートと同じ）。通報の要求から `hideForMe` を外す。
- 一覧と解除はミュートの一覧（`getMutes`）と解除（`setMute`）に統合し、専用のAPI（`getReportHides`・`deleteReportHide`）は作らない。設定のミュート画面の見出しを「ミュートした投稿・リアクション・絵文字」にする。
- プライバシーポリシー（日英）に、ミュートの対象に投稿・リアクション・絵文字が含まれること、通報時に「自分には表示しない」を選ぶとそれを保存すること、相手に知らされないことを追記し、更新日を改める（MOD-05）。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `moderation-privacy`：MOD-06 の保存の仕方をミュートの種類に改める。
- `preferences-profile`：PROFILE-05・PREF-04 で、ミュートの対象に投稿・リアクション・絵文字を含める。
- `appview-protocol`：API-18 を、ミュートの種類としての保存・読み取り・取り込みに改める。

## Impact

- クライアント：`ReportDialog`（届いたあとにミュートとして保存）、`mutes.svelte.ts`（一覧を `getMutes` から読み、解除を `setMute` で行う）、`private-space/writes.ts`・`records.ts`（spaceへの書き込みで新しい種類を受け付ける）、設定のミュート画面、プライバシーポリシー（日英）と `legal/meta.ts`、i18n。
- lexicon・AppView（別リポジトリ）：`com.suibari.nagi.private.mute` の `subjectType` に `post`・`reaction`・`emoji` を足す。`nagi.mutes` の種類（enum）を広げ、`report_hides` を作らない（未公開なので移行は不要）。`setMute` と space の取り込みで新しい種類を検証する。`getMutes` の応答に投稿・リアクション・絵文字の一覧を足す。`createReport` から `hideForMe` を、`getReportHides`・`deleteReportHide` を外す。
- 非対象：通報を経ずに投稿・リアクション・絵文字を直接ミュートする操作（入口は通報の「自分には表示しない」だけのまま）。
