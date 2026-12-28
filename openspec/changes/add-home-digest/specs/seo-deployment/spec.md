# Spec Delta

## ADDED Requirements

### Requirement: SEO-21 おるすばんbotたん取得の診断計測

クライアントは、おるすばんbotたんのまとめ（FEED-33）の取得が発火しなかった理由と、取得の結果分類を、SEO-08・SEO-15と同じ送信条件でUmamiに記録しなければならない（MUST、#566）。イベントは、取得を試みなかったときの `home_digest_skipped` と、取得したときの `home_digest_fetch` とし、Umamiのページ欄は固定パス `/home-digest` とする。項目は固定値だけとする: トリガー種別 `trigger`（`viewer`・`visibility`・`focus`・`periodic`・`home-tab`・`push`）、試みなかった理由 `reason`（`oauth-not-ready`・`no-session`・`switch-off`・`hidden`・`throttled`・`in-flight`）、結果分類 `result`（`updated`・`empty`・`failed`・`unauthorized`・`not-implemented`）、表示モード `display`。権限不足（`unauthorized`）は一般の失敗（`failed`）と分けて記録する。

同じ内容（イベント・トリガー・理由／結果の組み合わせ）は30分以内に繰り返し記録してはならない（MUST NOT）。定期取得のたびに計測イベントを量産しないため。

#### Scenario: 取得が発火しなかった

- **WHEN** トリガーが起きたが、OAuth未準備・セッション無し・スイッチOFF・画面非表示・スロットル中・取得中のどれかで取得を試みない
- **THEN** `home_digest_skipped` を送り、トリガー種別と理由の固定値を付ける

#### Scenario: 権限不足で取得に失敗した

- **WHEN** 取得が権限不足で失敗する
- **THEN** `home_digest_fetch` を `result: 'unauthorized'` で送り、一般の失敗と区別できるようにする

#### Scenario: 診断の計測項目

- **WHEN** おるすばんbotたん取得の診断イベントを送る
- **THEN** DID、ハンドル、投稿本文、まとめの識別子（digestId）、エラー原文、URLクエリは送らない
