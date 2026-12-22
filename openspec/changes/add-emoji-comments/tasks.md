# Tasks

## 1. 仕様

- [x] 1.1 EMOJI-18〜20・API-41〜43・MOD-11 と AUTH-03 のシナリオを差分仕様に書き、厳格検証する。
- [x] 1.2 オーナー決定（2026-12-22：書いた直後は自分にだけ仮表示、コメントの通報では「自分には表示しない」を出さない）を差分仕様に反映する。
- [x] 1.3 #504（EMOJI-16・EMOJI-17・API-40）と重ならないよう、要件IDを EMOJI-18〜20・API-41〜43 に振り直す。

## 2. AppView（bot-tan-core #386、別リポジトリ）

- [x] 2.1 レコード・取り込み・一覧・前の解説・翻訳・通報・permission set（PR #391・#395、main にマージ済み）。

## 3. クライアント

- [x] 3.1 文字数の関数と共通ケースを nagi-lexicon から写し、全件を vitest で通す。
- [x] 3.2 型と AppView の呼び出し（一覧・前の解説・通報の対象）を加える。
- [x] 3.3 コメントの作成・削除（`ensureRecord` 付き）、スコープ、翻訳の対象、全データ削除の対象を加える。
- [x] 3.4 区切りの組み立て（ページの連結・仮表示の重複除去・ミュートの除外・続いた区切りのまとめ・先頭の区切りの除去）を作り、単体テストで固定する。
- [x] 3.5 部品（一覧・入力・以前の解説・削除・通報）と日本語・英語の文言を作る。
- [x] 3.6 E2E（モック、専用ポート）で、並び・区切りの開閉・取り下げ・書く・仮表示・削除・通報・未ログイン・権限不足・翻訳・ホバー名刺とタップの遷移を確かめる。
- [x] 3.7 PC幅とスマホ幅、ライトとダークのスクリーンショットを撮る。

## 4. 主仕様の同期

- [ ] 4.1 #494 の組み込みが済んだら、主仕様（emoji-tags・appview-protocol・moderation-privacy・auth-session）・design.md・known-gaps を実装と一致させ、change を archive する。要件IDが他の change と重なったら振り直す。

## 5. #494 の詳細ダイアログへの組み込み

- [ ] 5.1 #504 のマージ後、`EmojiGuide.svelte` の `EmojiCardDialog` に `comments` の snippet を渡し、`<EmojiComments emojiUri={emoji.uri} hasExplanation={…} loginReturnTo="/emoji?tab=guide" />` を置く。この PR では、#504 が develop に無いため本番の画面に差し込んでいない（確認は `/dev/e2e/emoji-comments` で行った）。
- [ ] 5.2 #504 の snippet は表示中の `EmojiView` だけを渡すので、今公開している解説があるか（`hasExplanation`）が分からない。snippet の引数を `EmojiGuideItem`（または `{ emoji, hasExplanation }`）にするか、呼び出し側で表示中の解説の有無を受け取れるようにする。どちらにするかは組み込みのときに #504 側と合わせる。

## 6. オーナーの確認待ち

- [ ] 6.1 プライバシーポリシーへの追記（AppView の設計 7.2節・決定15）。文案は PR の本文に載せ、オーナーの確認を経てから `PrivacyJa.svelte`・`PrivacyEn.svelte` と改定日（MOD-05）に入れる。

## 7. リリース（オーナー）

- [ ] 7.1 bot-tan-core #386 のデプロイ（済みであることを確かめる）。
- [ ] 7.2 #494 と合わせてクライアントをマージする。
