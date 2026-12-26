# Proposal

## Why

ふりかえりのシェアの文とリンクカードのタイトルは、年だけで作った「Nagiの{year}年のふりかえり」で、誰のふりかえりかが分からない。外部サービスに貼られたときも、本人の表示名で「誰の1年か」が伝わるようにする（2026-12-26 オーナー依頼）。

## What Changes

- `seasonal-events`
  - SEASON-07 を改める。ふりかえりのシェアの文（Nagi・Bluesky・Xでシェア）とリンクカードのタイトル（`og:title` と画像の代替テキスト）を「{displayName}の{year}年のふりかえり」（英語は「{displayName}'s {year} on Nagi」）にする。ハンドルは使わない。
  - 表示名が空・空白だけ・取得できない（失敗・時間切れ・シェアしていない）ときは、これまでの名前なしの文言（日本語「Nagiの{year}年のふりかえり」、英語のシェアの文「My {year} on Nagi」、英語のタイトル「{year} on Nagi: a look back」）にする。ハンドルには戻さない。
- 置かないもの：共有画像の中の文字の変更、ほかのシェアの文・タイトル・画面表示の変更、新しい保存データ、お知らせ。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `seasonal-events` — SEASON-07 を変更する。

## Impact

- クライアント：シェアの文（`wrappedShareText`、日英）、リンクカードのタイトル（`wrappedCardTitle`・`withWrappedCardMeta`）、OGPを差し込むSPA shell（`api/_spa-shell.ts`）。SPA shellは、ふりかえりのリンクのときだけ AppView の `getWrapped` を1.5秒の時間切れ付きで呼ぶ。
- AppView：変更なし（既存の `getWrapped` の公開応答の `actor.displayName` を使う）。
- 保存されるデータ・外部サービスへの書き込み：増えない。
- お知らせは同梱しない。
