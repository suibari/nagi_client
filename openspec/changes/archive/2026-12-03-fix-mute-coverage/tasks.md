# Tasks

## 1. lexicon・AppView（別リポジトリ）

- [x] 1.1 `orca worktree create` でAppViewの作業ツリーを用意する
- [x] 1.2 リアクション表示の行取得（`reactionRowsQuery` とそれを使う投稿・ゼンカツ・プロフィール等の全経路）で、閲覧者が対象の所有者のときだけミュートした相手の行を除く。公開repoとspaceのリアクションの両方で、API-15のリアクションの3シナリオのテストが通ることを確認する
- [x] 1.3 `getThread` にミュートを渡し、ミュートした相手の返信とその下を除き、引用にもミュートを効かせる。要求された投稿とその祖先は残す。API-15のスレッドの2シナリオのテストが通ることを確認する
- [x] 1.4 `getCardNews` でミュートした相手のドローとゼンカツのハイライトを除き、テストで確認する
- [x] 1.5 `getAdventCalendar` に任意の認証を加え、ミュートした相手のカードの日を伏せた日として返す（lexiconの `AdventCalendarView` に伏せた日を加える）。閲覧者付きの応答を `private, no-store` にする。未ログインで従来どおりであることも含めてテストで確認する
- [x] 1.6 （変更）絵文字の候補は認証なしで呼ぶため、AppViewではなくクライアントで除く（design D7）。`withoutMutedEmojis` のユニットテストで確認する
- [x] 1.7 通報用の送り手一覧のクエリ（lexiconの追加を含む）を実装する。所有者以外は「見つからない」、6人以上・ミュートした相手を含むこと、上限で切ることをテストで確認する
- [x] 1.8 ミュートを読まずに他人の内容を返すクエリが残っていないかを、API一覧と照合して記録する（例外に当たるものは理由を添える）
- [ ] 1.9 AppViewを本番へ反映する（lexiconの公開を含む）

## 2. クライアント

- [x] 2.1 `appview.ts`・`types.ts` に送り手一覧の取得と、アドカレの伏せた日を追加する。`getAdventCalendar` をログイン時は閲覧者付きで呼ぶ
- [x] 2.2 `ReportDialog` のリアクションの通報で、選択肢を取得した一覧から作る。読み込み中・空・取得失敗・権限不足の表示を追加し、i18n（ja/en）を足す。MOD-04のシナリオをユニットテストまたはE2Eで確認する
- [x] 2.3 `ChatBubble` で、自分の投稿（端末ゲスト投稿を除く）に「リアクションを通報」を常に出す
- [x] 2.4 アドカレのツリーで伏せた日を無地の飾りにし、名刺を出さず、押すと案内だけのダイアログを出す。i18n（ja/en、aria含む）を足し、SEASON-03のシナリオをE2Eで確認する
- [ ] 2.5 ミュート・解除の後にフィードを取り直したとき、自分の投稿のリアクションが追従することを確認する（PROFILE-05の既存の取り直しに任せており、個別のテストはまだ無い）
- [x] 2.6 `pnpm test`・`pnpm check`・関連するE2E（`report.spec.ts`・アドカレを含む）を確認する

## 3. 仕様書の同期

- [x] 3.1 `preferences-profile`・`moderation-privacy`・`seasonal-events`・`appview-protocol` のspec.mdとdesign.mdを実装と一致させる。preferences-profileのdesignにミュートの原則と例外の判断（design D1）を、moderation-privacyのdesignに「リアクションは受け取った人の判断を基本にする」判断を加える
- [x] 3.2 `npx --yes @fission-ai/openspec@1.17.0 validate --all --strict --no-interactive` と `node openspec/tools/comment-catalog.mjs --check` が通ることを確認する

## 実施記録

- AppView（`bsky-affirmative-bot` のブランチ `suibari/report-moderation-299`）：unitテストは `NAGI_BOT_DID` を設定して568件成功・1件失敗。失敗の1件（`the representative SQL uses the same thread key...`）は変更前から失敗している。使い捨てのローカルDBで、アドカレ（`nagi_advent_test`）・カードニュース（`nagi_card_news_test`）・送り手一覧（`nagi_report_test`）の結合テストが成功した。スレッドの除外は `mutedThreadUris` のユニットテストで確かめ、`getThread` をDBに通すテストは書いていない。
- クライアント：`pnpm test` は、変更前から失敗している `session-boundary.test.ts` の3件を除いて成功。`svelte-check` のエラーは既存の `@types/node` 関連と `vercel-rewrites.test.ts` だけ。E2Eは `report.spec.ts` と新しい `advent-muted.spec.ts` の9件が成功。
- 3.2：`openspec validate` は、このchangeと無関係な `track-signup-funnel` の既存エラーだけ。`comment-catalog --check` は、coverage.mdの既存のリンク切れだけを報告する。
- 1.8の照合結果は `appview-protocol` のdesign D8に記録した。
- 1.9（AppViewの本番反映とlexiconの公開 `lex:publish`）は利用者が行う。クライアントの本番反映はAppViewの後にする。

## Workflow follow-up

- 主仕様（PROFILE-05・PROFILE-07・MOD-04・SEASON-03・API-15・API-16）とdesign.mdは実装と同時に同期済みのため、アーカイブでは差分仕様を再適用していない。
- 2.5（ミュート・解除後に自分の投稿のリアクションが追従するテスト）は未実施のまま残す。
- 1.9（AppViewの本番反映とlexiconの公開）は利用者が実施する。アーカイブの時点では未実施。クライアントの本番反映はAppViewの後に行う。
