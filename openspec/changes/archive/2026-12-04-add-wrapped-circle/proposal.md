# Proposal

## Why

ふりかえりで、その1年に自分がよく関わった人を見返したい（2026-12-04、参考：[Bluesky Wrapped](https://blueskywrapped.madebyolof.com/) の「Their Circle」）。日記にはその日に関わった人が出るが、1年を通した顔ぶれは見られない。

## What Changes

- ふりかえりに「よく関わった人」を加える。自分から相手へのリアクション・返信・引用の回数（日記の「関わった人」と同じ数え方）で上位30人を選び、回数が多い人ほどアバターを大きくして並べる。
- 本人だけに見せる。シェアした画面・共有画像・botたんの総評には使わない。本人の画面では、アバターのホバー（タップ）で名刺と回数を出す。
- 非公開spaceのリアクションと、botたんへの返信・リアクションも数える。こっそり投稿（スレッド）へのリアクション・返信・引用は数えない（SEASON-04と同じ）。
- SEASON-05の「リアクションを送った相手は表示に使わない」を改め、本人だけの「よく関わった人」には使えるようにする。総評に渡さないことは変えない。

## Capabilities

### Modified Capabilities

- `seasonal-events`：SEASON-04（集計の対象）、SEASON-05（内容）、SEASON-13（本人だけの表示と数値）、SEASON-07（シェアに出さない）。

## Impact

- AppView・botたん（別リポジトリ bsky-affirmative-bot）：12月25日24時の固定時に関わった相手の順位と回数を `wrapped_results.stats` に入れ、`getWrapped` の本人向け応答にだけ載せる。表示時に閲覧者のミュートと、消えたアカウントを外す。日記の `rankDiaryInteractionActors` と数え方をそろえる。
- lexicon：`WrappedView` に本人向けの項目を加える。
- クライアント：アバターを大きさの段階で並べる表示（ワードクラウドの配置計算を流用）、ホバーの名刺、本人だけの表示の明記。
