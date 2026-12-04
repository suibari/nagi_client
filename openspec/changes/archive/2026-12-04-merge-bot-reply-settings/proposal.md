# Proposal

## Why

`add-bot-reply-length` で、設定画面の「botたん」グループに「返事の長さ」を「返信の確率」とは別の項目として加えた。どちらも「自分の投稿にbotたんがどう返事をするか」の設定で、項目が分かれていると探しにくく、グループの項目数も増える。返事の長さはまだ公開していないので、出す前に1つにまとめる。

## What Changes

- 設定画面の「返信の確率」と「返事の長さ」を、1つの項目「返事の設定」にまとめる。1つのページに返信の確率と返事の長さを並べ、保存ボタンは1つにする。
- 効く範囲の違い（確率はBlueskyと共用、長さはNagiの通常の返事だけ）は、それぞれの行の説明で示す。
- 新しいページは `/settings/bot-reply` とする。旧 `/settings/bot-reply-freq` を開いたら新しいページへ転送する。`/settings/bot-reply-length` は公開前なので残さない。
- 保存するデータ・AppViewのAPI・botの生成は変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile`: PROFILE-02 に、返信の確率と返事の長さを1つの画面で設定するシナリオを加える。

## Impact

- クライアント：`src/routes/settings/bot-reply/`（新規）、`src/routes/settings/bot-reply-freq/`（転送だけにする）、`src/routes/settings/bot-reply-length/`（削除）、設定画面の項目、i18n、E2Eの確認用ページとspec。
- AppView・bot（別リポジトリ）：変更なし。
- 仕様書：`preferences-profile` のspec.mdとdesign.md（D8の画面の記述）。
