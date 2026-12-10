# Spec Delta

## MODIFIED Requirements

### Requirement: SEO-12 シェア操作の計測

SEO-08の送信条件の範囲で、UI-13のシェアの操作が押されたことをUmamiに `share_click` として送らなければならない（MUST）。宛先は `destination`（許可値 `nagi`・`bluesky`・`x`・`copy_link`）、シェアの種類は `share_kind`（許可値 `advent`・`wrapped`・`omikuji`・`name_card`・`thread`・`blog`・`news`）で記録する。ポストのメニューのURLのコピー（FEED-16・BSKY-17）は計測しない。

#### Scenario: シェアの操作を押す

- **WHEN** 本番で、Do Not Trackを送らないブラウザからシェアの操作を押す
- **THEN** `share_click` を、押した画面の固定ルートID、`destination`、`share_kind` つきで1回送る。リンクのコピーに失敗しても押したことは計上する

#### Scenario: 読み物のページでシェアの操作を押す

- **WHEN** スレッド詳細・ブログ個別・ニュース個別でシェアの操作を押す
- **THEN** `share_kind` をそれぞれ `thread`・`blog`・`news` として送る

#### Scenario: シェア計測の送信項目

- **WHEN** `share_click` を送る
- **THEN** 共有するURL、シェアの文、DID、ハンドル、動的パスの値は送らない

#### Scenario: Umamiが読み込まれていない

- **WHEN** サイトIDが未設定、本番以外のホスト、またはDo Not Trackが有効な環境でシェアの操作を押す
- **THEN** 計測を送らず、シェアの操作は通常どおり動く
