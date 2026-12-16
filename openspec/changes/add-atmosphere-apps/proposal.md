# Proposal

## Why

「使っているアプリ」（change `auto-profile-apps`）は姉妹アプリだけを対象にしている。登録者の公開レコードを匿名で集計すると、ほかの開発元のアプリも使われており、中身を出せるものではNagi以外のブログが最も多い。一方、他人のアプリの記録がNagiに自動で出ることは本人が予想しにくい。

## What Changes

- 姉妹アプリ以外は、本人が選んだものだけをプロフィールとホバーの名刺に出す。最初の対象は外部のブログ（`site.standard`）とTangled。
- 「プロフィール」の設定の「使っているアプリ」に、使っているアプリの候補とスイッチを足す。
- 審査済みのアプリの一覧をAppViewに置く。定義には、読んでよいレコードと項目の許可リスト、審査の記録（項目の根拠・アイコンの出典と利用条件）を書き、公開条件の判定は名前付きのコードで行う。

姉妹アプリの出し方は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile` — PROFILE-13に選択制のアプリとの関係を加え、PROFILE-17・PROFILE-18を加える。
- `appview-protocol` — API-28として、候補と選択の契約を加える。

## Impact

AppView（bot-tan-core）に移行 `0120_actor_apps_selected.sql`（`nagi.actor_apps` に選択の列を追加）、審査済みの一覧、`getPreferences`・`putPreferences` の項目が増える。クライアントはプロフィールの設定、共通部品の小さな追加、日英の文言に影響する。反映は移行0119・0120、AppView、クライアントの順に行う。
