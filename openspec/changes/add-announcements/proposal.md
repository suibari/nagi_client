# Proposal

## Why

Nagiのアップデート情報は、運営者個人の投稿でしか伝わっていない。読んだかどうかが流れに左右され、運営者の投稿とサービスの知らせも混ざる。投稿から独立した「お知らせ」を設け、見落としにくく、読み終えたら消せるようにする（[#404](https://github.com/suibari/nagi_client/issues/404)、2026-12-16オーナー承認）。

## What Changes

- お知らせを1件だけ、PCでは右サイドバーの検索の下、右サイドバーの無い幅ではページの一番上に出す。「通常」と「重要」の2段階とする。
- 閉じた記録をAppViewに保存し、別の端末でも出さない。
- 設定に、これまでのお知らせの一覧を置く。
- 英語表示には用意した英訳を出し、自動翻訳であることと原文を示す。
- お知らせにリアクションを付けられるようにする。数と送り手は出さない。
- オーナーが文面を承認したお知らせだけを配信する。お知らせは専用のPRに分け、承認した中身のハッシュと違えばテストを失敗させ、配信もしない。
- 重要なお知らせは、運営者が手動で1回だけPushできる。通知設定に項目を足し、既定はオンとする。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `ui-platform` — UI-19〜22に、置き場所・閉じた記録・過去分とリアクション・承認を加える。
- `notifications-unread` — NOTIFY-13に、お知らせのPushを加える。

## Impact

- クライアント：共通レイアウト、右サイドバー、設定、通知設定、Service Workerのバッジ。
- AppView（別リポジトリ）：本文と承認の記録のファイル、`getAnnouncements`、テーブル2つ、`getPreferences`・`putPreferences` の項目、`getAnnouncementReactions`、Push送信スクリプト、全データ削除。
- botたんのPDSに `com.suibari.nagi.announcement` のレコードを置く。lexiconとpermission-setの公開が要る。
- 管理画面、予約送信、対象者の絞り込みは作らない。
