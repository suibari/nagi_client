# Spec Delta

## ADDED Requirements

### Requirement: API-41 えもじずかんのコメント一覧の取得

クライアントはコメント欄（EMOJI-18）を、AppView の `com.suibari.nagi.getEmojiComments`（絵文字の URI・`limit`・`cursor`）で読まなければならない（MUST）。応答の `items` は古い順で、コメント（`#commentView`）と区切り（`#explanationUpdate`。置き換わった版ごとに `cid`・期間・`withdrawn`・`previousImage`）が混ざる。続きがあるときだけ `cursor` が付く。件数・順位は無い。今公開している解説が無い絵文字には何も返さない。

認証は任意で、ログイン中は認証付きで読み、AppView がミュートした人のコメントを除く。認証だけが断られたら公開の読み出しへ落とす（permission set の古いキャッシュ対策）。知らない `$type` の要素は無視する。

#### Scenario: コメントと区切りを読む

- **WHEN** コメント2件のあいだで解説が更新された絵文字の一覧を読む
- **THEN** コメント・区切り・コメントの順に受け取る

#### Scenario: 知らない要素

- **WHEN** 一覧に、クライアントの知らない `$type` の要素が含まれる
- **THEN** その要素を出さず、ほかの要素はそのまま出す

#### Scenario: 認証が断られる

- **WHEN** ログイン中に、認証付きの一覧の読み出しが権限不足で断られる
- **THEN** 認証なしで読み直し、一覧を出す

### Requirement: API-42 以前の解説の取得

クライアントは区切りから開いた以前の解説（EMOJI-19）を、`com.suibari.nagi.getEmojiExplanationHistory`（絵文字の URI と区切りの `cid`、認証不要）で読まなければならない（MUST）。応答は `withdrawn`・`previousImage` と、取り下げでなければ短い版 `short` と長い版 `long`（それぞれ日英）を持つ。取り下げの版・今の版の `cid`・解説が無くなった絵文字は本文を返さない（`NotFound` か `withdrawn`）。

#### Scenario: 取り下げた版

- **WHEN** 以前の解説の応答が `withdrawn: true` である
- **THEN** 本文を出さず「運営が取り下げた解説です」とだけ出す

#### Scenario: 見つからない

- **WHEN** 以前の解説の問い合わせが `NotFound` になる
- **THEN** 本文を出さず、読めなかったことを示す

### Requirement: API-43 えもじずかんのコメントの書き込みと翻訳

コメント（EMOJI-20）は本人の PDS への `createRecord`（`com.suibari.nagi.emojiExplanationComment`）で書き、直後に `ensureRecord` で AppView へ取り込みを促さなければならない（MUST）。削除は `deleteRecord` の後に `ensureRecord` を送る。AppView は自動判定が済むまで本人にもコメントを返さない。コメントの訳は既存の `translatePosts` にコメントの URI を渡して取る。

#### Scenario: 書いた直後に取り込みを促す

- **WHEN** コメントの `createRecord` が成功する
- **THEN** 作ったレコードの URI と cid で `ensureRecord` を送る。`ensureRecord` が失敗しても、書き込みは成功として扱う

#### Scenario: コメントを訳す

- **WHEN** 訳すコメントがある
- **THEN** 投稿と同じく `translatePosts` にコメントの URI を渡す
