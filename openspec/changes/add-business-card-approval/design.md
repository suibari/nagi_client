# Design

## Context

名刺の正本は bot-tan-core の `nagi.actor_analyses`、候補は `nagi.actor_card_candidates`（DIDごとに1件）、ON/OFFは `affirmative_bot.feature_opt_outs` の `businessCard` にある。新しいXRPCメソッドは足さず（permission set の再同意を避ける）、`getPreferences`・`putPreferences`・`getNotifications` に載せる。

## Goals / Non-Goals

本人が選ぶまで名刺を変えないこと、非表示にした名刺をどこにも出さないこと、通知を切っていても候補を選べることを目指す。候補の履歴、候補の編集、自動更新だけのON/OFFは扱わない。

## Decisions

- **候補は通知と設定の2か所から選ぶ**：どちらも同じ `BusinessCardCandidate` の部品を使う。選んだ結果は `featureSwitches` のストアへ反映し、名刺のキャッシュを捨ててプロフィールに今の名刺を出す。
- **選ぶときは候補のidを送る**：押すまでに新しい候補へ置き換わっていれば、AppViewが409で断る。古い候補を公開しない。
- **非表示にするのは機能のスイッチ**：#405 と同じ `featureSwitches` に `businessCard` を足す。ただし設定の「botたんの自動機能」には並べず、「Nagiの名刺」の1ページにまとめる。
- **候補の通知は名刺の通知設定に従う**：新しい設定の項目は足さず、「名刺の候補」（旧「名刺の更新」）の1つで切り替える。

## Risks / Trade-offs

- AppViewだけが先に新しくなると、古いクライアントは候補の通知を見慣れない種類として出す。反映の間を空けない。
- 別の端末で選んだ結果は、次に通知と設定を読み直すまで反映されない。
