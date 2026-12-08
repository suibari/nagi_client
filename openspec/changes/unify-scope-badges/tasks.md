# Tasks

## 1. 仕様

- [ ] 1.1 差分仕様を `openspec validate unify-scope-badges --strict` で検証する。

## 2. AppView（別リポジトリ）

- [ ] 2.1 PostViewにクロスポストしたかどうかの真偽値を加え、全員に返す。参照は本人にだけ返す（API-24）。

## 3. クライアント

- [ ] 3.1 `PostView` の型に真偽値を加える。
- [ ] 3.2 クロスポストのバッジを、真偽値で全員に出す。ブログ・こっそりには出さない。本人の端末でコピーが消えたと分かったときは外す（BSKY-17）。
- [ ] 3.3 説明を本人用と他の人用に分け、i18n（日本語・英語）を足す。
- [ ] 3.4 こっそりのバッジの表示を単体テストで確かめる（FEED-18、振る舞いは変えない）。

## 4. 仕上げ

- [ ] 4.1 主仕様（feed-thread・bluesky-integration・appview-protocol）と各 `design.md` を実装に合わせる。
- [ ] 4.2 `pnpm check`・単体テスト・`openspec validate --all --strict` を通す。
- [ ] 4.3 NagiからBlueskyのコピーを消したとき（BSKY-10）に、Nagi投稿の参照が外れるかを確かめ、外れなければknown-gapsに記録する。
