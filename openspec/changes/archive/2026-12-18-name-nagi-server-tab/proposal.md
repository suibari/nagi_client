# Proposal

## Why

Nagiのサーバーのログイン画面を開くと、ブラウザのタブに「Tranquil PDS」と表示される。Nagiの画面なのに別のサービスの名前が出ていて、初めての人が戸惑う。オーナーが2026-12-18に、 [Issue #430](https://github.com/suibari/nagi_client/issues/430) の範囲に含めると決めた。

画面のHTMLの題名はすでに「Nagi」にしてある。しかし上流の画面は、起動したあとにサーバーに設定された名前で題名を上書きする。名前を設定していなければ、上流の既定の「Tranquil PDS」になる。サーバーにロゴが無いときは、Nagiのアイコンの指定も消してしまう。

## What Changes

- Nagiのサーバーが配る画面は、タブの名前を常に「Nagi」、アイコンをNagiのアイコンにする。サーバーに設定された名前とロゴには左右されない。
- 管理画面でサーバーの名前を「Nagi」にする手順は、タブの名前のためには不要になる。上流のアカウント管理画面の見出しには引き続き使うので、手順の説明を直す。

サーバー本体は変えない。パスキーの作成画面に出るサービス名（D11）と、Webアプリのmanifestは対象外とする（上流の画面はmanifestを持たない）。

## Capabilities

### New Capabilities

なし。

### Modified Capabilities

- `auth-session`：AUTH-14に、タブの名前とアイコンを加える。

## Impact

- サーバーの画面：`pds-ui/patches/0001-nagi.patch`（上流の `serverConfig.svelte.ts`）と `pds-ui/README.md`。クライアント（`src/`）は変えない。
