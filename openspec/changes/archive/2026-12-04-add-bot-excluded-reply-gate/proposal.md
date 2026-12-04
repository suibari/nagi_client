# Proposal

## Why

2026-11-25の `add-nagi-reply-gate` で、送信ボタン横のbotたんサイレントを「返信できる人」（誰でも・botたんのみ・返信不可）に統合した。その結果、新規投稿で `botSilent: true` を付けられるのは「返信不可」だけになった。**人からの返信は受けたいが、botたんの返事だけは要らない**という、以前はbotたんサイレントでできた使い方ができなくなっている。

## What Changes

- 「返信できる人」に **botたん以外** を加え、**誰でも**・**botたん以外**・**botたんのみ**・**返信不可** の4択にする。
- 「botたん以外」は `botSilent: true` だけを保存し、`replyGate` は付けない。人からの返信は「誰でも」と同じく受け付け、botたんは返事をしない。
- 選んだ値は今の3択と同じくブラウザに保存して、次の投稿の初期値にする。公開範囲ボタンには、制限中の目印として出す。
- 3行日記ではこの選択肢を出さない。日記レコードは TriLinesAt と共有するlexiconなので `botSilent` を持てないためである。保存されている値が「botたん以外」のとき、3行日記では「誰でも」として扱う（利用者確認、2026-12-04、design D3）。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `post-composer`: POST-10「返信できる人」に4つ目の選択肢と3行日記での扱いを加える。

## Impact

- クライアント：`src/lib/post/reply-gate.ts`（選択肢と保存値）、`src/lib/post/silent-flags.ts`、`PostScopeDialog.svelte`（日記では選択肢を絞る）、`Composer.svelte`・`TrilinesComposer.svelte`（公開範囲ボタンの目印）、i18n。
- lexicon・AppView・bot（別リポジトリ）：変更しない見込み。`botSilent` は既存のフィールドで、botの判定も既存のまま使える。「botたん以外」の投稿には `replyGate` がないため、AppViewの返信制限（API-12）と表示の出し分け（FEED-11）にも影響しない。
- 仕様書：`post-composer` のspec.mdとdesign.md（D10を更新）。
- 非対象：投稿後に変えること（POST-10のまま、変更できない）。3行日記でbotたんの返事だけを止めること（lexiconの変更が要るため、必要になってから別changeで扱う）。
