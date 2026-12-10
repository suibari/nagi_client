# Spec Delta

## MODIFIED Requirements

### Requirement: SEO-12 シェア操作の計測

SEO-08の送信条件の範囲で、UI-13のシェアの操作と、UI-18の「画像を共有」「画像を保存」が押されたことをUmamiに `share_click` として送らなければならない（MUST）。宛先は `destination`（許可値 `nagi`・`bluesky`・`x`・`copy_link`・`share_sheet`・`save_image`）、シェアの種類は `share_kind`（許可値 `advent`・`wrapped`・`omikuji`・`name_card`・`bot_now`）で記録する。

#### Scenario: シェアの操作を押す

- **WHEN** 本番で、Do Not Trackを送らないブラウザからシェアの操作を押す
- **THEN** `share_click` を、押した画面の固定ルートID、`destination`、`share_kind` つきで1回送る。リンクのコピーに失敗しても押したことは計上する

#### Scenario: いまのbotたんの画像を共有・保存する

- **WHEN** 本番で、Do Not Trackを送らないブラウザから、いまのbotたんの「画像を共有」または「画像を保存」を押す
- **THEN** `share_click` を `share_kind` が `bot_now`、`destination` が `share_sheet` または `save_image` で1回送る。共有シートを閉じても押したことは計上する

#### Scenario: シェア計測の送信項目

- **WHEN** `share_click` を送る
- **THEN** 共有するURL、シェアの文、画像、状態のラベル、時刻、DID、ハンドル、動的パスの値は送らない

#### Scenario: Umamiが読み込まれていない

- **WHEN** サイトIDが未設定、本番以外のホスト、またはDo Not Trackが有効な環境でシェアの操作を押す
- **THEN** 計測を送らず、シェアの操作は通常どおり動く
