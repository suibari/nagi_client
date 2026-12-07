# Spec Delta

## MODIFIED Requirements

### Requirement: CARD-08 名刺DOM・保存PNG・OGP

名刺は同じ入力と固定デザインを共有し、DOMとCanvasを変更時に並べて確認しなければならない（MUST）。DOMはテーマ追従・QR無し、共有画像はライト固定・QRとブランドロゴ有りとする。保存PNGは91:55の1274×770、OGP寸法は別管理とする。タグは最大3つ、紹介が無ければ旧commentを最大120文字へ詰める。名刺のダイアログでは、プロフィールURLをUI-13の4つの操作でシェアでき、それとは別に「画像を保存」で保存PNGを保存できなければならない（MUST）。

#### Scenario: 分析未生成

- **WHEN** taglineもcommentも無い
- **THEN** 空の名刺を出さない

#### Scenario: Canvas生成

- **WHEN** 別originのアバターを読み込む
- **THEN** CORS付きで取得し、失敗はイニシャルへ戻す。保存失敗を無言で握り潰さない

#### Scenario: 名刺をシェアする

- **WHEN** 名刺のダイアログでシェアの操作を見る
- **THEN** 「Nagiでシェア」「Blueskyでシェア」「Xでシェア」「リンクをコピー」でプロフィールURLをシェアでき、「画像を保存」も表示される。画像ファイルを端末の共有シートへ渡さない
