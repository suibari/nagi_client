# Spec Delta

## MODIFIED Requirements

### Requirement: AUTH-03 最小権限と既存スコープ維持

Nagi namespaceは公開permission setを基準とし、別namespace・blob・新機能の互換用権限は明示する必要がある（MUST）。standard.siteは基本権限、Blueskyの閲覧と操作は同じオプトインとする。再認可では既存の有効化状態を落とさない。Bluesky投稿の要求権限は作成と削除とし、更新は要求しない。いいね・リポスト・返信と引用の許可設定は、付け外しに必要な範囲だけを要求する。ブロック・フォローの権限は要求してはならない（MUST NOT）。

#### Scenario: 追加機能の認可

- **WHEN** Bluesky連携を有効化して再認可する
- **THEN** 既存オプトインを含むscopeを要求し、戻った後に実際の付与を確認する

#### Scenario: 旧PDS

- **WHEN** rpcのaudを旧方式で照合するPDSを使う
- **THEN** 互換用のaud=*を使い、includeに重複したaudを付けない

#### Scenario: 要求しない権限

- **WHEN** Bluesky連携のscopeを組み立てる
- **THEN** Bluesky投稿のupdate、ブロック、フォローの権限を含めない

#### Scenario: えもじずかんのコメントの権限

- **WHEN** 基本のscopeを組み立てる
- **THEN** permission set に加えて、コメントの collection（`repo:com.suibari.nagi.emojiExplanationComment`）と一覧の rpc（`rpc:com.suibari.nagi.getEmojiComments?aud=*`）を互換用に明示する。コメントを書く前の権限の確認は、permission set が展開された `repo?collection=...` の形でも、明示した `repo:...` の形でも、作成と削除が許されていれば足りるとみなす
