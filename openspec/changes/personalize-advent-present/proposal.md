# Proposal

## Why

アドカレの25日のプレゼントカード（SEASON-20、change [light-advent-ornaments-for-everyone](../light-advent-ornaments-for-everyone/proposal.md)）は、全員に同じ定型文を渡す形で実装・デプロイした（PR #385・suibari/bot-tan-core#306）。対象者は現時点で20人、うち12月の公開投稿がある人は14人で、一人ひとりに文面を書いてもLLMの費用と時間は読める規模だと分かった。日ごとのカードは選ばれた人の投稿から見出しと一言を書いているのに、選ばれなかった人へのプレゼントだけが誰にでも同じ文面だと、「あなたの12月を見ていた」という気持ちが伝わりにくい（issue #384 の続き）。公開投稿のある人には、その人の12月の公開投稿から、botたんが個別の見出しと一言を書く。

## What Changes

- 12月の公開投稿がある対象者のプレゼントカードには、その人の12月の公開投稿だけを材料に、botたんの口調で個別の見出しと一言（日本語・英語）を書く。
- 材料にするのは、12月1日0時（JST）から文面を作る時点までに作られた、本人の公開投稿（「Nagiに」「Blueskyにも」）のうち、消されておらず、運営・モデレーションのラベル・本人のセルフラベル・CWが付いていないもの。こっそり投稿、こっそり投稿のスレッドへの返信、他の人への返信、ブログ記事、リアクションは材料にしない。
- リアクションだけ・こっそり投稿だけの人は、今の定型文のまま。文面は、どの人についても投稿の件数・種類、リアクション、こっそり投稿、カードに選ばれなかったことに触れない。
- 文面は24日23時からの対象者の取り込みに続けて作る。25日に初めて対象になった人は、その人を取り込んだ時点で作る。生成に失敗したとき・文面が検査に通らないとき・材料が載せられないものばかりのときは定型文にし、カードは必ず出す。個別の文面ができるまでの間に開いた人には定型文を出し、できたら差し替わる。
- 個別の文面は、画面のカード・手紙の開封演出・拡大表示・シェアの公開URLのOGP画像のすべてに同じものを出す。カードの見た目・シェアの操作・公開URL・OGPの構図は変えない。
- カードに選ばれた人への追加のプレゼント、個別の通知・Pushはしない（今のまま）。

## Capabilities

### New Capabilities

### Modified Capabilities

- `seasonal-events`：プレゼントカードの受け取り（SEASON-20）から定型文の決まりを外し、文面（SEASON-23：公開投稿のある人には個別の文面、ない人には定型文）と、文面を作る時期と失敗時の扱い（SEASON-24）を加える。シェアの共有画像（SEASON-21）に、画面と同じ文面を出すことを加える。

## Impact

- Nagiクライアント：`getAdventCalendar` の `present.message`・`getAdventPresent` の `message` を受け取ってカードの文にする（`advent.ts` の `adventPresentCard`、`AdventCalendar.svelte`）、共有画像（`api/advent-card.tsx`）、型、開発用ページ。
- botたん（bot-tan-core）：プレゼントの文面を書く生成（`bot_brain` の `generateAdventPresent`）、材料の投稿の読み込みと文面の保存（`nagiAdventPresents.ts`）、ワーカーからの呼び出し（`NagiAdventWorker.ts`）、読み取り専用のシミュレーションスクリプト。
- AppView・lexicon（bot-tan-core）：`nagi.advent_ornaments` に文面の列を加える（`0117_advent_present_message.sql`）。`getAdventCalendar` の `present` と `getAdventPresent` に `message` を加える。
- **AppView・botたんの変更は12月24日23時（JST）より前に本番へ反映する必要がある。** 反映が遅れると、反映前に取り込まれた人には、反映後のワーカーが順に文面を書く（25日に入っていれば、それまでは定型文で出る）。クライアントだけが先に反映されても、`message` が無ければ定型文を出すので壊れない。
