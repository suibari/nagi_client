# Proposal

## Why

Nagiアドベントカレンダーは、12月1〜25日に毎日ひとつのポストを選んでカードにし、選ばれた人のアバターをツリーの飾りにする。枠は25しかなく、選ばれなかった人はツリーに一切現れない。Nagiの「比べない」考え方に照らすと、選ばれなかった人にとって悲しいイベントになっている（issue #384）。毎日のカード公開の形は変えずに、この悲しさを和らげたい。

## What Changes

- 12月に投稿（こっそり投稿を含む）かリアクションをした利用者全員の飾りを、25日0時にツリーへ一斉に灯す。25日24時までに新しく対象になった人も加わり、26日以降は増えない。
- 25日より前は、人数によらない決まった数の空の枠だけをツリーに出す。誰の飾りになるかも人数も出さない。
- 一度付いた飾りの位置は変わらない。位置はAppViewが「座標と人のリスト」として返し、クライアントは将来Canvasへ移せるようそのまま描く。
- ログイン中は、対象者が19人以下ならアバターの丸、それを超えたら光の点にし、ホバー・フォーカス・タップで名前とアバターを出す。自分の飾りは常にアバターで光らせ、「自分の飾りを見る」で強調する。ゲストには光の点だけを出し、名前・アバターを出さない。ミュートした相手の飾りは名前のない光の点にする。
- 対象者のうち、その年のカードに選ばれなかった人へ、25日からbotたんのプレゼントカードを渡す。見た目と仕組み（手紙の開封演出・拡大表示・4つのシェア操作・OGP画像）は日ごとのカードと同じにし、文面は全員同じ定型文にする。
- プレゼントカードには受け取った人ごとの推測できない公開URLを付ける。URLにDIDやハンドルを入れず、URLから対象者を割り出せないようにする。
- 人数・順位・投稿かリアクションか・件数・日時は、どの画面にも出さない。

## Capabilities

### New Capabilities

### Modified Capabilities

- `seasonal-events`：みんなの飾り（SEASON-18・19）とプレゼントカード（SEASON-20・21）を加え、全データ削除（SEASON-16）に飾りとプレゼントカードの扱いを加える。
- `appview-protocol`：ミュートの除外（API-15）に、みんなの飾りとプレゼントカードの扱いを加える。

## Impact

- Nagiクライアント：`AdventCalendar`・`AdventTree`・`AdventCardDialog`・`AdventLetter` の拡張、飾りの層（`AdventOrnaments`）の追加、`advent.ts` の固定枠、`getAdventPresent` の取得、`/advent?present=` のOGP（`api/spa.ts`・`api/advent-card.tsx`・`src/lib/og/html.ts`）、i18n、開発用ページ。
- AppView・botたん（別リポジトリ bot-tan-core）：`nagi.advent_ornaments` テーブル、25日の前後に対象者を取り込んで位置を決めるワーカー、`getAdventCalendar` の `ornaments`・`present`、新しいクエリ `getAdventPresent`、全データ削除での行の削除。
- lexicon（bot-tan-core の nagi-lexicon）：`getAdventCalendar` の出力に `ornaments`・`present` を加え、`getAdventPresent` を定義する。
- AppViewの反映前は、25日以降も空の枠のまま灯らず、プレゼントカードも出ない（クライアントは欠けた項目を無いものとして扱う）。
