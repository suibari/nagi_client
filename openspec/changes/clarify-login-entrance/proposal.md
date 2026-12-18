# Proposal

## Why

本番のログイン画面は、ハンドルの入力欄と「アカウント作成」の2つの入口で、既存アカウントの節の見出しが「Blueskyアカウントでログイン」になっている。Nagiのサーバー（`xxx.nagi.nexus`）のアカウントでもログインできることが画面から伝わらない（issue #430、2026-12-18にオーナー承認）。Nagiのサーバーの登録画面とログイン画面の行き来はdraft PR #431で扱い、この変更はNagiの入口だけを対象にする。

## What Changes

- 既存アカウントの節の見出しを「アカウントをお持ちの方」（英語は「Already have an account?」）にし、新規登録の節「アカウントを持っていない方」と対にする。
- 見出しの下の説明を「Bluesky（name.bsky.social）でもNagi（name.nagi.nexus）でもログインできます。」にし、ハンドルの入力欄の説明（`aria-describedby`）にも結び付ける。英語も同じ内容にする。
- Bluesky固有の例だった入力欄のプレースホルダー（`yourname.bsky.social`）は外す。例は説明文に両方並べる。
- 「AT Protocol」の語は初見向けの画面から外す。Bluesky・Nagi以外のAT Protocolアカウントでも、従来どおりハンドルでログインできる。
- 登録先の選択（Nagiを「おすすめ」付きで先頭、Nagiのサーバーが招待制などのときはBlueskyだけ）と、それぞれの登録画面へ進む動きは変えない。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session` — AUTH-07（既存アカウントの節の見出しと説明）。

## Impact

- `src/routes/login/+page.svelte`、`src/lib/components/HandleInput.svelte`（説明の結び付け）、i18n（日本語・英語）。
- 認可の開始、保存するデータ、外部サービスへの書き込み、計測のイベントは変わらない。
- お知らせは同梱しない。
