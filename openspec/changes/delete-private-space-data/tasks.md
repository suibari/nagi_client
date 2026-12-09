# Tasks

## 1. 仕様

- [x] 1.1 差分仕様（PROFILE-09・PROFILE-10・MOD-09）を書き、`openspec validate delete-private-space-data --strict` を通す。

## 2. 削除対象の一覧と回帰テスト

- [x] 2.1 保存先ごとの削除対象の一覧 `openspec/specs/preferences-profile/data-deletion.md` を作る。
- [x] 2.2 一覧と、公開repo・spaceのコレクション、ソースに現れるNagiのレコードの種類、削除画面の端末の片付けを突き合わせる単体テストを足す。

## 3. クライアント

- [x] 3.1 spaceにデータがありうるかと権限を確かめる処理と、spaceの本人のレコードをすべて消す処理を `private-space` に足し、単体テストで確かめる（権限不足・spaceが無い・削除後の残り）。
- [x] 3.2 削除画面の処理順を、AppViewの準備→space→公開repo→AppViewにする。権限が無いときは何も消さずに、spaceの権限を含む再認可を画面に示す。
- [x] 3.3 削除画面の警告文言（日英）を揃える。

## 4. プライバシーポリシー

- [x] 4.1 第2条・第8条・第9条（日英）を実態に合わせる。要点欄は変えない。
- [x] 4.2 `LEGAL_LAST_UPDATED` を2026-12-09にする。
- [x] 4.3 第6条・第9条（日英）と削除画面の警告で、Blueskyのクロスポストなどは全データ削除で消さないことを明記する。

## 5. 仕上げ

- [x] 5.1 主仕様（preferences-profile・moderation-privacy）・`design.md`・`known-gaps.md` を実装に合わせる。
- [x] 5.2 型チェック・単体テスト・e2e（`tests/e2e/delete-data.spec.ts`）・`openspec validate --all --strict`・`comment-catalog.mjs --check` を通す。
- [x] 5.3 /privacy（日英）と削除画面をPC幅とスマホ幅で確認する。
