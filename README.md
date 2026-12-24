<div align="center">
  <img src="./static/nagi_icon.png" alt="Nagi" width="112" height="112">

# Nagi

全肯定botたんが言葉を受け止める、AT Protocol上の全肯定SNS

[Nagiを開く](https://nagi.suibari.com/) · [Nagiについて](https://nagi.suibari.com/about) · [利用規約](https://nagi.suibari.com/terms) · [プライバシーポリシー](https://nagi.suibari.com/privacy)
</div>

![Nagiの紹介画像](./static/nagi_ogp.jpg)

Nagi（ナギ）は、いいねやフォローの数を気にせず、自由に気持ちを投稿できるSNSです。投稿には全肯定botたんが必ず返信します。アカウントと投稿データには[AT Protocol](https://atproto.com/)を採用しています。

## 主な機能

- 全肯定botたんからの返信
- 最大3,000文字のMarkdown投稿と投稿後の編集
- 公開範囲を選べる「こっそり投稿」
- ハッシュタグによる話題の整理と投稿の検索
- 絵文字リアクションとカスタム絵文字
- 投稿の自動翻訳、日記、自動下書き保存
- Blueskyへのクロスポストと、対応アプリ向けのブログ公開
- Blueskyとは独立したNagiプロフィール
- Web Push通知とPWA対応
- 日本語・英語表示、複数のカラーテーマ

公開投稿は原則としてユーザー自身のPDSに保存されます（こっそり投稿を除く）。機能やAT Protocolを採用する理由は「[Nagiについて](https://nagi.suibari.com/about)」をご覧ください。

## 技術スタック

| 分類             | 採用技術                                   |
| ---------------- | ------------------------------------------ |
| UI               | Svelte 5, SvelteKit, TypeScript            |
| ビルド・スタイル | Vite, Tailwind CSS                         |
| プロトコル・認証 | AT Protocol, OAuth                         |
| テスト・整形     | Vitest, Playwright, svelte-check, Prettier |
| ホスティング     | Vercel（静的アプリ + Functions）           |

このリポジトリはWebクライアントです。タイムラインの集約やbotたんの返信など、AppView側の処理は含みません。

## ローカル開発

### 必要なもの

- Node.js 22以上
- npm 10以上
- Nagi AppView（データ取得を伴う機能を確認する場合）

### セットアップ

```sh
git clone https://github.com/suibari/nagi_client.git
cd nagi_client
npm install
npx playwright install chromium
cp .env.example .env.local
npm run dev
```

ターミナルに表示されたURLをブラウザで開きます。ブラウザも同時に開く場合は次を実行します。

```sh
npm run dev -- --open
```

AppViewを起動せずに投稿の基本表示や翻訳・本文省略、インタラクション演出を確認する場合は、
開発サーバーの `/dev/interactions` を開きます。このページのモックデータはブラウザ内だけで
描画され、API・PDS・AppViewへは送信されません。
同じように、ゼンカツ！のレコードタブは `/dev/record`、botたんラジオのプレイリストは `/dev/radio` で
モックデータのまま確認できます。

依存関係をlockfileどおりに再現したい場合は、`npm install` の代わりに `npm ci` を使ってください。Playwrightのブラウザはnpmパッケージと別管理なので、初回とPlaywright更新後に `npx playwright install chromium` を実行します。

### 環境変数

`.env.example` を `.env.local` にコピーして使用します。`PUBLIC_APPVIEW_URL` と `PUBLIC_VAPID_KEY` はSvelteKitの静的環境変数として読み込むため、値が空でもキー自体が必要です。

```dotenv
PUBLIC_APPVIEW_URL=http://localhost:3002
PUBLIC_APPVIEW_DIRECT=true
PUBLIC_VAPID_KEY=
```

| 変数                    | 用途                                                          | 既定値                  |
| ----------------------- | ------------------------------------------------------------- | ----------------------- |
| `PUBLIC_APPVIEW_URL`    | Nagi AppViewのベースURL                                       | `http://localhost:3002` |
| `PUBLIC_APPVIEW_DIRECT` | 開発時、ログイン中の通信もVite経由でローカルAppViewへ直接送る | `false`                 |
| `PUBLIC_VAPID_KEY`      | Web Push購読に使う公開VAPID鍵。空の場合はPush通知を無効化する | 空                      |

`PUBLIC_APPVIEW_DIRECT=true` を使う場合、AppView側でも開発用のviewer引き渡しを許可する設定が必要です。このモードはローカル開発専用です。

## コマンド

| コマンド               | 内容                                               |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | 開発サーバーを起動                                 |
| `npm run build`        | 本番用ビルドを生成                                 |
| `npm run preview`      | 生成した本番ビルドを確認                           |
| `npm test`             | Vitestのテストを1回実行                            |
| `npm run test:watch`   | Vitestをwatchモードで実行                          |
| `npm run test:e2e`     | PlaywrightのブラウザUIテストを実行                 |
| `npm run test:e2e:ui`  | PlaywrightのUIモードを起動                         |
| `npm run check`        | APIの型チェック、SvelteKit同期、Svelteの診断を実行 |
| `npm run format`       | Prettierでファイルを整形                           |
| `npm run format:check` | 整形差分がないか確認                               |

変更を提出する前の基本チェックは次のとおりです。

```sh
npm test
npm run test:e2e
npm run check
npm run format:check
npm run build
```

## ディレクトリ構成

```text
.
├── api/                  # Vercel Functions（SPAレスポンス、共有画像の中継）
├── og/                   # 共有画像の描画サービス（Zorinで動かす。og/README.md）
├── worker/               # Cloudflare Workersでの配信（移行中。worker/README.md）
├── src/
│   ├── lib/              # API、AT Protocol、状態管理、共通コンポーネント
│   ├── routes/           # SvelteKitのページとエンドポイント
│   └── service-worker.ts # Web Push受信
├── static/               # アイコン、画像、manifestなどの静的ファイル
├── vite.config.ts        # SvelteKit、CSP、開発用proxyの設定
└── vercel.json           # Header、redirect、rewriteの設定
```

Svelteコンポーネントではrunesモードを使用しています。ユニットテストは `src/**/*.test.ts`・`api/**/*.test.ts`・`og/**/*.test.ts`・`worker/**/*.test.ts` が対象です。

## Vercelへのデプロイ

Cloudflare Workers Freeへ移行中です（#532）。Workersでの配信と切り替えの手順は [worker/README.md](./worker/README.md) にあります。移行の間、rewrite・redirect・headersの表は `vercel.json` の1つだけで、Workerも同じ表を使います。

OAuthの `client_id` とcallbackは、デプロイ先ごとに次のoriginから組み立てます。

| デプロイ先                  | 正規origin                                                                 |
| --------------------------- | -------------------------------------------------------------------------- |
| 本番                        | `https://nagi.suibari.com`（コード内の定数。環境変数は不要で、読みません） |
| `develop` ブランチのPreview | `https://nagi-dev.suibari.com`（環境変数 `NAGI_CLIENT_ORIGIN` で指定）     |
| その他のPreview             | Vercelの固定ブランチURL（`VERCEL_BRANCH_URL`）                             |

固定ブランチURLは `<project>-git-<branch>-<scope>.vercel.app` という形式で、VercelのDeployment画面、GitHubのPreviewリンク、またはビルドログの `VERCEL_BRANCH_URL` で確認できます。コミット固有URLや固定ブランチURLから開いた場合は、OAuth stateとcallbackのoriginを一致させるため、パス・クエリ・ハッシュを保って正規originへ自動的に移動します。

VercelのProject Settingsでは次を設定してください。

- Environment Variablesで **Automatically expose System Environment Variables** を有効化する。Previewビルドには `VERCEL_ENV` と `VERCEL_BRANCH_URL` が必要です。
- `NAGI_CLIENT_ORIGIN=https://nagi-dev.suibari.com` を、Preview環境の `develop` ブランチにだけ設定する。本番と他のブランチには設定しません。値はhttpsのoriginだけで、パス付きや本番のoriginを入れるとビルドが失敗します。
- Domainsで `nagi-dev.suibari.com` を `develop` ブランチへ割り当てる。
- Preview環境の `PUBLIC_APPVIEW_URL` を `https://nagi-api.suibari.com` にする。
- Preview環境の `PUBLIC_VAPID_KEY` を空にする（キーは残す）。PreviewではPush通知を無効にし、本番の通知との重複を防ぎます。
- `NAGI_OG_ORIGIN=https://nagi-og.suibari.com` と `NAGI_OG_KEY`（OGサービスと同じ鍵）を、ProductionとPreviewに設定する。無いと共有画像はすべて既定の画像になります（[og/README.md](./og/README.md)）。
- Project Settings > Deployment Protection > Vercel AuthenticationでPreviewの保護を無効化する。OAuthの認可サーバーはVercelへログインできないため、`/client-metadata.json` が未認証で `200 application/json` を返す必要があります。

`develop` のPreviewは本番のAppView・PDS・データに接続します。投稿やリアクションは本番のデータに書き込まれ、OAuthのセッションは本番とは別になります（初回は同意し直しになります）。Previewは公開で到達できますが、`nagi-dev.suibari.com` には `vercel.json` で `X-Robots-Tag: noindex` を付けて検索結果から外しています。Previewでシェアしたリンクは `nagi-dev.suibari.com` になりますが、canonicalとOGPは本番のURLのままです。

AppView API・lexicon・DBの変更は後方互換を原則とし、AppViewを先にデプロイしてからクライアントが追います。常設のPreview AppViewは置きません。原則と手順は [AppView通信の仕様（API-37・API-38）](./openspec/specs/appview-protocol/spec.md#api-37) と [設計判断D15](./openspec/specs/appview-protocol/design.md) にまとめています。

## UI変更時の確認

スマートフォンで長いURLや空白のない文字列がカードを押し広げないよう、次のルールを守ります。

- `flex` / `grid` 内の可変幅の子要素と、その内側にある可変幅コンテナには `min-inline-size: 0` を指定する。
- 可変幅のgrid列には `1fr` ではなく `minmax(0, 1fr)` を使う。
- 本文やタイトルなど、内容を読める必要がある文字列には `overflow-wrap: anywhere` を使う。
- URL、ホスト名、ハンドルなど、一行で表示するメタ情報には `overflow: hidden`、`text-overflow: ellipsis`、`white-space: nowrap` を組み合わせる。
- `body` の `overflow-x` は画面全体の横スクロールを抑える最後の安全策であり、子要素のはみ出しを隠すための修正には使わない。
- 変更時は320px、375px、600pxの表示幅で長いURLと空白のない文字列を入れ、カードとページの `scrollWidth` が `clientWidth` を超えないことを確認する。
- 操作を伴うUI変更では `npm run test:e2e` を実行し、対応するシナリオを `tests/e2e` に追加する。

## 仕様書

実装仕様・設計判断・コメントに残されていた経緯は [OpenSpec仕様書](./openspec/README.md) に集約しています。分野別の要件とシナリオ、コメントの出典台帳、既知の不整合を確認できます。現在は文書化の段階で、コード側のコメントは残しています。

## コントリビューション

不具合報告や提案は[GitHub Issues](https://github.com/suibari/nagi_client/issues)へお願いします。変更を提案する場合は、関連するIssueを作成または確認してからPull Requestを送ってください。

## ライセンス

本ソフトウェアは[MIT License](./LICENSE)の下で公開されています。
