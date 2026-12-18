# Spec Delta

## MODIFIED Requirements

### Requirement: BLOG-06 静的公開と翻訳の責務

プリレンダは原文の本文を残し、AppView取得失敗でもPDSから取得済みの記事を公開し続けなければならない（MUST）。本文翻訳はhydration後にlangsとcidが揃ってから行い、原文のfacetのバイト位置を訳文へそのまま当てない。カスタム絵文字とメンションの facet だけは、I18N-05のとおり訳文へ当て直して描画する。一覧カードはキャッシュ済み翻訳だけを取得する。

#### Scenario: 補助情報の取得失敗

- **WHEN** 記事本文は読めるがAppViewやタグ取得が失敗する
- **THEN** 本文を維持し補助情報だけ省く

#### Scenario: 本文翻訳

- **WHEN** 訳文へ差し替える
- **THEN** 原文のbyte位置を訳文に当てない
- **AND** 訳文に残ったカスタム絵文字は画像、メンションはリンクとして表示される
