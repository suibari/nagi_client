# Tasks

## 0. 前提

- [x] 0.1 design.mdの「未決定」を利用者に確認し、差分仕様へ反映する（2026-12-08）。
- [ ] 0.2 `@atproto/pds` と、Blueskyのホスト・tranquilの `memberspace`（`putMembers` / `removeMembers`・他人のspaceへの書き込み）の対応を確かめる。botたんのPDS（tranquil）の対応を待つ。

## 1. 仕様

- [x] 1.1 差分仕様を `openspec validate add-list-limited-posts --strict` で検証する。

## 2. lexiconとAppView（別リポジトリ）

- [ ] 2.1 リスト限定のspace型を宣言し、`collections` に投稿とリアクションを加えて公開する。
- [ ] 2.2 AppViewがリスト限定のspaceを取り込み、メンバーのrepoの返信・リアクションと画像を写す（API-27）。
- [ ] 2.3 すべてのタブ・検索・スレッド・プロフィール・通知・Push・画像配信で閲覧者を絞って出し、ふりかえり・OGPからは外す（API-28・FEED-21）。
- [ ] 2.4 botたんがリスト限定投稿にspaceで返信する。PDSが対応するまでは返信しない（POST-15）。

## 3. クライアント

- [ ] 3.1 投稿範囲を4段階にし、PDSが未対応なら「リスト」を押せなくする（POST-01・POST-14）。
- [ ] 3.2 spaceの作成、メンバーの初期設定、listの投稿の書き込みと取り込み依頼、初回の案内（POST-14）。
- [ ] 3.3 リスト限定スレッドへの返信とリアクションをspaceへ書く。未対応のPDSでは押せなくする（POST-15・FEED-22）。
- [ ] 3.4 ホームリストの編集をspaceのメンバーへ反映し、失敗時は次に開いたときに照合する（PROFILE-13）。
- [ ] 3.5 権限の追加認可（AUTH-14）。クロスポスト・引用から外す（BSKY-04・FEED-21）。
- [ ] 3.6 リスト限定の目印を、こっそりの目印と同じ位置に、投稿者とメンバーの両方へ出す（FEED-23）。
- [ ] 3.7 i18n（日本語・英語）。公開repoへ書かないことを単体テストで確かめる。

## 4. 仕上げ

- [ ] 4.1 主仕様・各 `design.md`・`known-gaps.md`・プライバシーポリシーを実装に合わせる。
- [ ] 4.2 `pnpm check`・単体テスト・`openspec validate --all --strict` を通す。
- [ ] 4.3 AppViewを先に出す。このブランチはPDSの対応状況を見るまでマージしない。
