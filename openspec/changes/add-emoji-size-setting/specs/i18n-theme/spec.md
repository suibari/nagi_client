# Spec Delta

## MODIFIED Requirements

### Requirement: I18N-02 初回テーマとCSP

保存済みテーマ・ロケール・絵文字を選ぶときの大きさ（EMOJI-08）は初回描画前に外部theme-init.jsで適用しなければならない（MUST）。インラインscriptの固定ハッシュを増やさずscript-src selfのCSPへ対応する。読み取り失敗時は静的なlang等の既定を残す。

#### Scenario: 保存済みテーマ

- **WHEN** ダーク設定で再訪する
- **THEN** 初期の明色点滅を抑える

#### Scenario: 保存値の不正

- **WHEN** ロケールを読み取れない
- **THEN** 静的langのフォールバックを壊さない

#### Scenario: 保存済みの絵文字の大きさ

- **WHEN** 絵文字の大きさを「大」にして再訪する
- **THEN** 付いたリアクションを最初の描画から大に応じた大きさで表示する
