# Proposal

## Why

ミュート・ホームリスト・ブックマーク・下書き・同期する設定は、今はNagiのAppViewだけが持っている。本人のデータなのに、本人のPDSには無く、ほかのアプリへ持っていけない。AppViewのDBを作り直すと失われる。

2026-12-01、AT ProtocolのSpaces（`@atproto/pds` 0.6.0のβ）で、本人と本人が認めたアプリだけが読めるデータをPDSに置けるようになった。AppView側は、本人のPDSのspaceから取り込む仕組みを別リポジトリ（bsky-affirmative-bot、計画は `docs/atproto-spaces-migration.md`）で用意済み。クライアントに、移行する入口と、移行した人の保存先をPDSへ切り替える経路を加える。

## What Changes

- 設定の「アカウント」に「データの保存先」ページを加える。今の保存先（Nagi／自分のPDS／移行中）、移るもの・Nagiに残るもの、PDSの運営者には中身が読めること（暗号化されない）を示し、移行の操作を置く。
- PDSがSpacesに対応していない、またはAppViewが移行を受け付けていないときは、理由を添えて移行の操作を押せないようにする。対応すれば押せるようになる。
- 移行を選ぶと、spaceの権限（`space:com.suibari.nagi.private?manage=create`）を追加で認可してもらう。permission setには入れず、移行を選んだ人にだけ求める。
- 移行はクライアントが行う。AppViewの行を書き出し、本人のPDSのspaceへ書き、AppViewに読み戻して照合させ、一致すれば保存先を切り替える。食い違えば1回だけ自動でやり直し、それでもだめならNagi保存へ戻して知らせる。データは失われない。
- 移行した人は、対象のデータを本人のPDSのspaceへ書き、その直後にAppViewへ取り込みを依頼する。読み取りは今までどおりAppViewから行うので、表示や絞り込み（ミュートの除外など）は変わらない。
- 「Nagiに戻す」を用意する。PDSのspaceは本人の持ち物なので消さない。
- spaceの権限を持たない端末（移行前からログインしている別の端末など）で移ったデータを変えようとしたら、再認可へ案内する。閲覧は止めない。

## Capabilities

### New Capabilities

### Modified Capabilities

- `preferences-profile`：データの保存先の表示と移行の可否（PREF-04）、移行の手順と失敗時（PREF-05）、Nagi保存へ戻す（PREF-06）、移行後の保存と取り込み（PREF-07）の要件を加える。
- `auth-session`：spaceの権限の追加認可（AUTH-09）の要件を加える。

## Impact

- Nagiクライアント：設定ページ（`/settings/data-storage`）、OAuthのscope組み立てとオプトイン、PDSのspaceへの書き込みと取り込み依頼、ミュート・ホームリスト・ブックマーク・下書き・設定同期の保存経路、i18n。
- AppView（別リポジトリ）：`getPrivateSpaceStatus`・`beginPrivateSpaceMigration`・`exportPrivateData`・`completePrivateSpaceMigration`・`syncPrivateSpace`・`abortPrivateSpaceMigration` を使う。移行した人からの従来の書き込みAPIは409（移行中は423）になる。
- PDS：移行した人のPDSに、spaceと非公開のレコードを書く。公開repoには書かない。
- lexicon：space typeの宣言 `com.suibari.nagi.private` が公開・解決できないと、spaceの権限付きのトークン発行が失敗する。入口を開く前に公開しておく。
- 既読位置・botたんの呼び名・カード・通知・Push・年齢確認は移さない。こっそり投稿と画像付きの下書きは、この変更の後の段で扱う。
