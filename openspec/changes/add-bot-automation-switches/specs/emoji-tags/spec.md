# Spec Delta

## ADDED Requirements

### Requirement: EMOJI-21 おたすけを止めているときのおすすめ絵文字

おたすけ（API-45 `postAssist`）を止めているあいだ、リアクションのクイックパレットは「おすすめ」の行（EMOJI-15）を出さず、`suggestEmojis` も引いてはならない（MUST NOT）。行が無いぶんの高さは取らない。ほかの絵文字の選び方は変えない。

#### Scenario: 止めているときにパレットを開く

- **WHEN** おたすけを止めている人がポストのリアクションのパレットを開く
- **THEN** 「おすすめ」の行を出さず、候補を問い合わせない
