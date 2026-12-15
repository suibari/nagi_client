# Proposal

## Why

あっとシリーズのアプリは「Nagiにシェア」を主ボタンにする（2026-12-15、オーナー決定）。しかしNagiには文面をURLで受け取る入口がなく、アプリ側は文面をコピーしてNagiを開き、利用者に貼り付けてもらっている。この貼り付けで離脱しやすい（[#390](https://github.com/suibari/nagi_client/issues/390)）。

## What Changes

- `https://nagi.suibari.com/compose?text=...` を開くと、文面が入った投稿画面が開く。`url` も任意で受け取る。自動投稿はしない。
- 未ログインならログイン画面へ案内し、ログイン後に同じ文面で投稿画面を開く。
- `/compose` のクエリをアクセス解析へ送らない。
- 画像の添付は対象外。シェアURLのリンクカードで賄う。新しい権限（scope）は要らない。
- `/share-target` は変えない。役割の違いを設計に記す。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `post-composer`: 投稿インテントをPOST-14として追加する。
- `seo-deployment`: `/compose` のクエリを解析へ送らないことをSEO-13として追加する。

## Impact

- 新しいルート `src/routes/compose`、文面の組み立て `src/lib/compose-intent`、ログイン画面の案内文（日英）、`vercel.json` のrewriteとnoindex。
- AppView・bot・lexiconの変更はない。
