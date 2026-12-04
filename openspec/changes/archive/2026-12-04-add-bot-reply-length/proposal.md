# Proposal

## Why

自分の投稿にbotたんがくれる返事が長くて読みづらい、というフィードバックがあった。長い返事を好む人もいるため、既定の長さを短くしたうえで、利用者ごとに長さを選べるようにする。

## What Changes

- 通常の投稿と返信（こっそり投稿を含む）へのbotたんの返事の長さを、**短め**・**ふつう**・**長め** の3段階から選べるようにする。
- 既定値は「ふつう」とし、今より短くする。「長め」を今の長さにし、今の長さが好きな人はそれを選べば戻せる。未設定の人は「ふつう」になる。
- 設定は返信の頻度（`replyFreq`）と同じくAppViewの設定（preferences）に `replyLength` として保存し、botが返事を作るときに読む。
- 設定画面の「botたん」グループに「返事の長さ」を追加する。ログインが必要で、保存した後に作られる返事から効く。
- 日記へのコメント・ゼンカツ・ラジオ・季節イベントなど、機能ごとに決まった形で作る返事には効かせない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `preferences-profile`: PROFILE-02「bot設定とリアクションの所有者」に返事の長さを加える。

## Impact

- bot（別リポジトリ `bsky-affirmative-bot`）：通常の返事を作る処理で、長さに応じた文の数をプロンプトで指示し、上限を超えた出力を文の切れ目で切る。既定値を短くする部分はAppViewとクライアントを待たずに先に出せる。
- AppView（別リポジトリ）：preferencesに `replyLength`（`short`・`normal`・`long`、省略時は `normal`）を追加し、取得・保存・botへの受け渡しを行う。
- クライアント：`src/lib/api/appview.ts`・`types.ts` の設定の型、設定画面の行と設定ページ、i18n。
- 仕様書：`preferences-profile` のspec.mdとdesign.md。
- 非対象：機能ごとの返事の長さ。文字数や文の数を細かく指定すること。他人の投稿に付いたbotたんの返事の表示（折りたたみはFEEDの既存要件のまま）。
