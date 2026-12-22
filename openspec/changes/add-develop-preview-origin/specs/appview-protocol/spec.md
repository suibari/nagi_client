# Spec Delta

## ADDED Requirements

### Requirement: API-37 AppView API・lexicon・DB変更の後方互換

AppView API・lexicon・DBの変更は後方互換を原則としなければならない（MUST、2026-12-22 オーナー決定）。常設のPreview AppViewは置かず、`develop` のPreviewも本番AppView（https://nagi-api.suibari.com）へ接続する。AppViewを先にデプロイし、新しいendpointや項目は追加だけにする。lexiconの公開とOAuth scopeの追加もクライアントより先に行う。DBのrenameやdropはすぐに行わない。項目やenumの意味は書き換えず、新しい項目かendpointにする。互換を壊す変更はv2相当を作り、旧APIを一定期間残す。手順と理由は設計判断D15に置く。

保証する期間は、少なくとも本番クライアントの1つ前の版と `develop` のクライアントが両方動く間とする。レコードとlexiconの意味は長く互換を保つ。

#### Scenario: AppViewに新しい項目を足す

- **WHEN** 新しい機能のために応答へ項目を足す
- **THEN** AppViewを先にデプロイし、古いクライアントは知らない項目を無視して動き続ける

### Requirement: API-38 AppViewの新しい項目が無いときのクライアント

クライアントは、AppViewの新しい項目やendpointがまだ無いとき、その機能だけを出さないか無効にし、画面全体を失敗させてはならない（MUST NOT、2026-12-22 オーナー決定）。知らないenumの値は安全な既定へ戻す。

#### Scenario: 先に出たクライアント

- **WHEN** 新しい項目を読むクライアントが、項目をまだ返さないAppViewにつながる
- **THEN** その機能だけを出さず、他の表示は続ける

#### Scenario: 知らないenumの値を受け取る

- **WHEN** クライアントが知らないenumの値を含む応答を受け取る
- **THEN** 画面を失敗させず、安全な既定の表示にする
